// Planner and venue plans
import {
  type Env, type Event, DAY, now, bearer, genCode, norm, fmtAdmin, randId, hmacHex, sha256, stateOf, validDate, dateEpoch, expiryFor,
  cleanName, json, fail, ipKey, hourly, sendEmail, operator, turnstileOk, r2, r2Put, imageSize,
} from './lib';
import { type Ctx, admin, failedCode, validEmail, unlockSql } from './api';
import { sniff } from './budgetapi';
import { createOrgCheckout, orgPortal } from './stripe';

export type Org = {
  id: string; name: string; kind: 'planner' | 'venue'; email: string; word: string; color: string | null; logo_key: string | null; white_label: number;
  stripe_customer: string | null; stripe_sub: string | null; sub_status: 'trial' | 'active' | 'past_due' | 'canceled'; past_due_at: number | null; stripe_at: number; created_at: number;
};
type Member = { id: string; org_id: string; name: string; email: string; role: 'owner' | 'staff'; code_hash: string; created_at: number; removed_at: number | null };

export const ORG_WORDS = ['Hosted at', 'Planned by', 'Welcome to'];
// six fixed brand colours, each at least 4.5:1 against white (white text sits on the brand bar and the photo button)
export const ORG_COLORS = ['#2c2c26', '#9f1239', '#9a3412', '#166534', '#1e40af', '#6b21a8'];
const STAFF_MAX = { planner: 2, venue: 5 }, PLANNER_CAP = 15, VENUE_CAP = 50, LOGO_MAX = 500_000, LOGO_PX = 1024;
const today = () => new Date(now() * 1000).toISOString().slice(0, 10);
const logoV = (key: string) => key.slice(key.lastIndexOf('-') + 1, key.lastIndexOf('.'));
const logoUrl = (o: { id: string; logo_key: string | null }) => o.logo_key ? `/api/org/${o.id}/logo?v=${logoV(o.logo_key)}` : null; // ?v changes with each upload, so the file can be cached for good
const view = (o: Org) => ({ id: o.id, name: o.name, kind: o.kind, email: o.email, word: o.word, color: o.color, logo_url: logoUrl(o), white_label: !!o.white_label, sub_status: o.sub_status, past_due_at: o.past_due_at });
const meView = (m: Member) => ({ id: m.id, name: m.name, email: m.email, role: m.role });

// ---- sign-in ----
// the member behind the Bearer code, or null (never throws, never counts a failure)
export async function memberLookup(c: Ctx) {
  const code = bearer(c.req);
  if (code.length !== 12) return null;
  const m = await c.env.DB.prepare('SELECT * FROM org_members WHERE code_hash=? AND removed_at IS NULL').bind(await hmacHex(c.env.PEPPER, code)).first<Member>();
  const org = m && await c.env.DB.prepare('SELECT * FROM orgs WHERE id=?').bind(m.org_id).first<Org>();
  return m && org ? { m, org } : null;
}
export async function memberAuth(c: Ctx) {
  const r = await memberLookup(c);
  if (!r) { await failedCode(c); fail(401, 'code_not_recognized', 'Code not recognized.'); }
  return r!;
}
const ownerOnly = (m: Member) => { if (m.role !== 'owner') fail(403, 'owner_only', 'Only the owner can do that.'); };

// a canceled business keeps full access only to weddings dated from yesterday to 7 days ahead
export function orgOpen(org: Org, ev: { date: string }) {
  if (org.sub_status !== 'canceled') return true;
  const day = (d: number) => new Date((now() + d * DAY) * 1000).toISOString().slice(0, 10);
  return ev.date >= day(-1) && ev.date <= day(7);
}
// the preview of a guest or supplier page: a member of the wedding's business, with X-Event naming the wedding
export async function memberFor(c: Ctx, ev: Event) {
  if (!ev.org_id || c.req.headers.get('x-event') !== ev.id) return false;
  const r = await memberLookup(c);
  return !!r && r.org.id === ev.org_id && orgOpen(r.org, ev);
}

// ---- brand ----
const brandOn = (o: Org) => o.sub_status === 'trial' || o.sub_status === 'active' || (o.sub_status === 'past_due' && now() - (o.past_due_at ?? now()) < 14 * DAY);
export const brandFrom = (o: Org | null) => o && brandOn(o) ? { brand: { name: o.name, word: o.word, color: o.color, logo_url: logoUrl(o), white_label: !!o.white_label } } : {};
export async function brandOf(env: Env, ev: Event) {
  return ev.org_id ? brandFrom(await env.DB.prepare('SELECT * FROM orgs WHERE id=?').bind(ev.org_id).first<Org>()) : {};
}

// ---- limits ----
const LIVE = 'org_id=?1 AND is_template=0 AND deleted_at IS NULL AND deleting_at IS NULL AND blocked_at IS NULL';
async function usage(env: Env, org: Org) {
  const n = async (extra = '', ...a: unknown[]) => (await env.DB.prepare(`SELECT COUNT(*) n FROM events WHERE ${LIVE} ${extra}`).bind(org.id, ...a).first<{ n: number }>())!.n;
  if (org.sub_status === 'trial') return { n: await n(), limit: 1, per: 'trial' as const };
  if (org.kind === 'venue') return { n: await n('AND date LIKE ?2', today().slice(0, 4) + '%'), limit: VENUE_CAP, per: 'year' as const };
  return { n: await n('AND date >= ?2', today()), limit: PLANNER_CAP, per: 'upcoming' as const };
}
// invites and joins: the same refusals, each a sentence saying why. refuseAdd answers first; capGuard closes the race behind it.
async function refuseAdd(env: Env, org: Org) {
  if (org.sub_status === 'canceled') fail(409, 'org_canceled', 'Your plan has ended. Resubscribe in Billing to add couples.');
  const u = await usage(env, org);
  if (org.sub_status === 'trial' && u.n >= u.limit) fail(409, 'trial_limit', 'Your free trial covers one wedding. Subscribe in Billing to add more.');
  if (org.sub_status !== 'trial' && org.kind === 'planner' && u.n >= PLANNER_CAP) fail(409, 'plan_limit', 'Your Planner plan covers 15 upcoming weddings. Wait for one to pass, or switch to Venue in Billing.');
}

// the count again, as the last statement of the add's own batch: a batch is one transaction and D1 runs one write at a time, so of two adds
// in the same instant the second sees the first and its whole batch rolls back. json() of a non-JSON string is the error that does it.
function capGuard(env: Env, org: Org) {
  const over = (extra: string, cap: number, ...a: unknown[]) => env.DB.prepare(`SELECT json(CASE WHEN (SELECT COUNT(*) FROM events WHERE ${LIVE} ${extra}) > ${cap} THEN 'over_cap' ELSE '0' END)`).bind(org.id, ...a);
  if (org.sub_status === 'trial') return [over('', 1)];
  if (org.kind === 'planner') return [over('AND date >= ?2', PLANNER_CAP, today())];
  return []; // a venue is never refused, only flagged
}
const overCap = (e: unknown) => /malformed JSON/i.test(String(e));

// a code nobody holds: member codes must not equal any couple's admin code
async function freshCode(env: Env) {
  for (let i = 0; i < 5; i++) {
    const code = genCode(12), hash = await hmacHex(env.PEPPER, code);
    if (!await env.DB.prepare('SELECT 1 FROM events WHERE admin_code_hash=?').bind(hash).first()) return { code, hash };
  }
  throw new Error('no free code');
}
const sendCode = (env: Env, to: string, org: string, code: string, first: boolean) =>
  sendEmail(env, to, first ? 'Your Toast Roll business code' : 'Your new Toast Roll business code',
    `Your sign-in code for ${org} is:\n\n${fmtAdmin(code)}\n\nKeep it safe: it's the only key to your business dashboard.`, { url: env.APP_URL + '/pro', label: 'Open your dashboard' });

// ---- logo (raw body) ----
export async function logoUpload(req: Request, env: Env): Promise<Response> {
  const { m, org } = await memberAuth({ req, env, body: {}, params: [] });
  ownerOnly(m);
  const big = () => fail(413, 'too_big', 'The logo can be up to 500 KB.');
  if (Number(req.headers.get('content-length')) > LOGO_MAX) big();
  await hourly(env, 'logo:' + org.id, 20);
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length > LOGO_MAX) big();
  const t = sniff(body.subarray(0, 16));
  if (!t || (t.ext !== 'png' && t.ext !== 'jpg')) fail(415, 'type', 'Use a PNG or JPEG logo.');
  const d = imageSize(body);
  if (!d || !d[0] || !d[1]) fail(415, 'type', 'Use a PNG or JPEG logo.');
  if (d![0] > LOGO_PX || d![1] > LOGO_PX) fail(413, 'logo_px', 'The logo can be up to 1024 by 1024 pixels.');
  const key = `org/${org.id}/logo-${randId(10)}.${t!.ext}`;
  let ok = false;
  try { ok = (await r2Put(env, key, body.buffer as ArrayBuffer, { 'content-type': t!.mime })).ok; } catch { /* network: same as a failed PUT */ }
  if (!ok) fail(502, 'r2_put', "Couldn't save that logo. Try again.");
  await env.DB.batch([
    env.DB.prepare('UPDATE orgs SET logo_key=? WHERE id=?').bind(key, org.id),
    ...(org.logo_key ? [env.DB.prepare('INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) VALUES (?,?)').bind(org.logo_key, now() + 31 * DAY)] : []), // bucket lock: no delete before 30 days
  ]);
  return json({ logo_url: logoUrl({ id: org.id, logo_key: key }) });
}

// ---- the house plan copy ----
type Row = Record<string, any>;
async function copyPlan(DB: D1Database, tpl: Event, id: string, date: string) {
  const [pd, ms, tk, ct, cu, sh, ru, su] = (await DB.batch<Row>([
    DB.prepare('SELECT * FROM plan_days WHERE event_id=?').bind(tpl.id),
    DB.prepare('SELECT * FROM moments WHERE event_id=?').bind(tpl.id),
    DB.prepare('SELECT t.* FROM tasks t JOIN moments m ON m.id=t.moment_id WHERE m.event_id=?').bind(tpl.id),
    DB.prepare('SELECT * FROM call_times WHERE event_id=?').bind(tpl.id),
    DB.prepare('SELECT * FROM cues WHERE event_id=? ORDER BY rowid').bind(tpl.id),
    DB.prepare('SELECT * FROM shots WHERE event_id=? ORDER BY rowid').bind(tpl.id),
    DB.prepare('SELECT * FROM rules WHERE event_id=? ORDER BY rowid').bind(tpl.id),
    DB.prepare('SELECT * FROM suppliers WHERE event_id=? ORDER BY created_at, id').bind(tpl.id),
  ])).map(r => r.results);
  const shift = Math.round((dateEpoch(date) - dateEpoch(tpl.date)) / DAY), at = now();
  const mid = new Map(ms.map(m => [m.id, randId(16)])), sid = new Map(su.map(s => [s.id, randId(16)]));
  const day = (d: string) => new Date(Date.parse(d + 'T00:00:00Z') + shift * DAY * 1000).toISOString().slice(0, 10);
  const row = (t: string, o: Row) => { const k = Object.keys(o); return DB.prepare(`INSERT INTO ${t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).bind(...Object.values(o)); };
  return [
    ...pd.map(p => row('plan_days', { event_id: id, off: p.off, name: p.name, playlist: p.playlist })),
    ...su.map(s => row('suppliers', { id: sid.get(s.id), event_id: id, name: s.name, role: s.role, lang: s.lang, email: s.email, phone: s.phone, token: genCode(20), created_at: at, call_order: s.call_order })), // shared, opened, seen: left empty
    ...ms.map(m => row('moments', { id: mid.get(m.id), event_id: id, day: day(m.day), start_min: m.planned_min, planned_min: m.planned_min, len_min: m.len_min, title: m.title, place: m.place, outdoor: m.outdoor, fixed: m.fixed,
      planb: m.planb, planb_on: m.planb_on, buffer: m.buffer, handover_from: sid.get(m.handover_from) ?? null, guest: m.guest })),
    ...tk.filter(t => mid.has(t.moment_id) && sid.has(t.supplier_id)).map(t => row('tasks', { moment_id: mid.get(t.moment_id), supplier_id: sid.get(t.supplier_id), note: t.note })),
    ...ct.filter(t => sid.has(t.supplier_id)).map(t => row('call_times', { supplier_id: sid.get(t.supplier_id), event_id: id, off: t.off, arrive_min: t.arrive_min, ready_min: t.ready_min })),
    ...cu.filter(x => mid.has(x.moment_id)).map(x => row('cues', { id: randId(16), event_id: id, moment_id: mid.get(x.moment_id), song: x.song, artist: x.artist, trigger_key: x.trigger_key, trigger_text: x.trigger_text, signal_by: x.signal_by, link: x.link })),
    ...sh.map(x => row('shots', { id: randId(16), event_id: id, moment_id: mid.get(x.moment_id) ?? null, preset_key: x.preset_key, text: x.text, people: x.people, must: x.must })),
    ...ru.map(r => row('rules', { id: randId(16), event_id: id, text: r.text, roles: r.roles })),
  ];
}

const gone = () => fail(404, 'not_found', 'That wedding is not available.');

export function registerOrg(on: (m: string, p: string, h: (c: Ctx) => Promise<Response>) => void) {
  on('POST', '/api/orgs', async c => {
    const b = c.body, name = cleanName(b.name, 60);
    if (!name) fail(400, 'name', 'Enter your business name.');
    if (b.kind !== 'planner' && b.kind !== 'venue') fail(400, 'kind', 'Choose planner or venue.');
    if (!validEmail(b.email)) fail(400, 'email', 'Enter an email we can send your code to.');
    if (!await turnstileOk(c.env, b.turnstile, c.req.headers.get('cf-connecting-ip') || '')) fail(400, 'turnstile', "Confirm you're human first.");
    await hourly(c.env, 'org-create:' + ipKey(c.req), 3);
    const id = randId(16), email = b.email.trim(), t = now(), { code, hash } = await freshCode(c.env);
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO orgs (id, name, kind, email, created_at) VALUES (?,?,?,?,?)').bind(id, name, b.kind, email, t),
      c.env.DB.prepare("INSERT INTO org_members (id, org_id, name, email, role, code_hash, created_at) VALUES (?,?,?,?,'owner',?,?)").bind(randId(16), id, cleanName(b.owner, 60) || name, email, hash, t),
    ]);
    const sent = await sendCode(c.env, email, name, code, true);
    try { await operator(c.env, `New ${b.kind} business: ${name}`, `${name} (${b.kind})\n${email}\nOrg ${id}\n\nCheck they're a real business. Their first wedding stays locked until you unlock it by hand (the invite email carries the command).`); }
    catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
    return json({ email_sent: sent }, 201);
  });

  on('POST', '/api/org/session', async c => { const { m, org } = await memberAuth(c); return json({ org: view(org), me: meView(m) }); });

  on('POST', '/api/org/recover', async c => {
    const email = String(c.body.email || '').trim();
    if (validEmail(email)) {
      await hourly(c.env, 'org-recover:' + email.toLowerCase(), 3);
      await hourly(c.env, 'org-recover-ip:' + ipKey(c.req), 10);
      const { results } = await c.env.DB.prepare('SELECT m.id, m.email, o.name FROM org_members m JOIN orgs o ON o.id=m.org_id WHERE m.removed_at IS NULL AND m.email=? COLLATE NOCASE').bind(email).all<{ id: string; email: string; name: string }>();
      // a one-hour link, like the couple's: the live code changes only when the link's owner clicks it (a stranger typing the email changes nothing)
      for (const r of results) {
        const token = randId(32);
        await c.env.DB.prepare('INSERT INTO recovery_tokens (token_hash, event_id, expires_at) VALUES (?,?,?)').bind(await sha256(token), 'member:' + r.id, now() + 3600).run();
        await sendEmail(c.env, r.email, 'Your Toast Roll sign-in link', `Open this link within 1 hour to get a new business code for ${r.name}:\n\n${c.env.APP_URL}/pro/recover?token=${token}\n\nIf you didn't ask for this, ignore this email. Your current code keeps working until the link is used.`, { url: `${c.env.APP_URL}/pro/recover?token=${token}`, label: 'Get a new code' });
      }
    }
    return json({ ok: true }, 202);
  });
  on('POST', '/api/org/recover/confirm', async c => {
    const t = await c.env.DB.prepare("UPDATE recovery_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>? AND event_id LIKE 'member:%' RETURNING event_id")
      .bind(now(), await sha256(String(c.body.token || '')), now()).first<{ event_id: string }>();
    if (!t) fail(410, 'link_expired', 'This link has expired. Request a new one.');
    const { code, hash } = await freshCode(c.env);
    const r = await c.env.DB.prepare('UPDATE org_members SET code_hash=? WHERE id=? AND removed_at IS NULL').bind(hash, t!.event_id.slice('member:'.length)).run();
    if (!r.meta.changes) fail(410, 'link_expired', 'This link has expired. Request a new one.'); // removed from the team since
    return json({ code });
  });

  on('GET', '/api/org', async c => {
    const { m, org } = await memberAuth(c), DB = c.env.DB;
    const members = (await DB.prepare('SELECT id, name, email, role, created_at FROM org_members WHERE org_id=? AND removed_at IS NULL ORDER BY created_at, id').bind(org.id).all<any>()).results;
    const weddings = (await DB.prepare(`SELECT *, (SELECT COALESCE(MAX(start_min - planned_min), 0) FROM moments WHERE event_id=events.id AND buffer=0) AS shifted_min
      FROM events WHERE org_id=? AND is_template=0 ORDER BY date, id`).bind(org.id).all<Event & { shifted_min: number }>()).results
      .filter(e => stateOf(e) !== 'deleted')
      .map(e => ({ id: e.id, names: e.names, date: e.date, venue: e.venue, plan: e.plan, hub_published: !!e.hub_published_at, state: stateOf(e), shifted_min: e.shifted_min, signed_in: !!e.admin_seen_at, can_open: orgOpen(org, e) }));
    const templates = (await DB.prepare('SELECT id, names, date FROM events WHERE org_id=? AND is_template=1 ORDER BY created_at, id').bind(org.id).all<any>()).results;
    return json({ org: view(org), me: meView(m), members, staff_limit: STAFF_MAX[org.kind], weddings, templates, usage: await usage(c.env, org), colors: ORG_COLORS, words: ORG_WORDS });
  });

  on('PATCH', '/api/org', async c => {
    const { m, org } = await memberAuth(c), b = c.body, sets: string[] = [], vals: unknown[] = [];
    ownerOnly(m);
    if ('name' in b) { const n = cleanName(b.name, 60); if (!n) fail(400, 'name', 'Enter your business name.'); sets.push('name=?'); vals.push(n); }
    if ('word' in b) { if (!ORG_WORDS.includes(b.word)) fail(400, 'word', 'Pick one of the three wordings.'); sets.push('word=?'); vals.push(b.word); }
    if ('color' in b) { if (b.color !== null && !ORG_COLORS.includes(b.color)) fail(400, 'color', 'Pick one of the colours.'); sets.push('color=?'); vals.push(b.color); }
    if ('white_label' in b) { sets.push('white_label=?'); vals.push(b.white_label ? 1 : 0); }
    if (sets.length) await c.env.DB.prepare(`UPDATE orgs SET ${sets.join(',')} WHERE id=?`).bind(...vals, org.id).run();
    return json({ org: view((await c.env.DB.prepare('SELECT * FROM orgs WHERE id=?').bind(org.id).first<Org>())!) });
  });

  // public: the brand logo on guest pages and QR cards (same origin, so a canvas can draw it); the type is fixed, never taken from storage
  on('GET', '/api/org/:id/logo', async c => {
    const o = await c.env.DB.prepare('SELECT logo_key FROM orgs WHERE id=?').bind(c.params[0]).first<{ logo_key: string | null }>();
    const r = o?.logo_key ? await r2(c.env, 'GET', o.logo_key) : null;
    if (!o?.logo_key || !r?.ok) fail(404, 'not_found', 'Not found.');
    const current = new URL(c.req.url).searchParams.get('v') === logoV(o!.logo_key!);
    return new Response(r!.body, { headers: { 'content-type': o!.logo_key!.endsWith('.png') ? 'image/png' : 'image/jpeg', 'cache-control': current ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff' } });
  });

  on('POST', '/api/org/members', async c => {
    const { m, org } = await memberAuth(c), DB = c.env.DB, b = c.body;
    ownerOnly(m);
    const name = cleanName(b.name, 60);
    if (!name) fail(400, 'name', 'Enter their name.');
    if (!validEmail(b.email)) fail(400, 'email', 'Enter an email we can send their code to.');
    const email = b.email.trim();
    await hourly(c.env, 'org-member:' + org.id, 20);
    const staff = (await DB.prepare("SELECT COUNT(*) n FROM org_members WHERE org_id=? AND role='staff' AND removed_at IS NULL").bind(org.id).first<{ n: number }>())!.n;
    if (staff >= STAFF_MAX[org.kind]) fail(409, 'staff_limit', `Your plan includes ${STAFF_MAX[org.kind]} staff besides the owner. Remove someone first.`);
    if (await DB.prepare('SELECT 1 FROM org_members WHERE org_id=? AND removed_at IS NULL AND email=? COLLATE NOCASE').bind(org.id, email).first()) fail(409, 'exists', 'Someone with that email is already on your team.');
    const { code, hash } = await freshCode(c.env), id = randId(16), t = now();
    // the checks above give the right message; this insert re-checks both, so two invites at once can't pass the cap or add the same email twice
    const ins = await DB.prepare(`INSERT INTO org_members (id, org_id, name, email, role, code_hash, created_at) SELECT ?1, ?2, ?3, ?4, 'staff', ?5, ?6
      WHERE (SELECT COUNT(*) FROM org_members WHERE org_id=?2 AND role='staff' AND removed_at IS NULL) < ?7 AND NOT EXISTS (SELECT 1 FROM org_members WHERE org_id=?2 AND removed_at IS NULL AND email=?4 COLLATE NOCASE)`)
      .bind(id, org.id, name, email, hash, t, STAFF_MAX[org.kind]).run();
    if (!ins.meta.changes) fail(409, 'staff_limit', 'Someone was just added to your team. Reload and check before adding more.');
    return json({ member: { id, name, email, role: 'staff', created_at: t }, email_sent: await sendCode(c.env, email, org.name, code, true) }, 201);
  });
  on('DELETE', '/api/org/members/:id', async c => {
    const { m, org } = await memberAuth(c);
    ownerOnly(m);
    if (c.params[0] === m.id) fail(400, 'self', "You can't remove yourself.");
    const r = await c.env.DB.prepare('UPDATE org_members SET removed_at=? WHERE id=? AND org_id=? AND removed_at IS NULL').bind(now(), c.params[0], org.id).run();
    if (!r.meta.changes) fail(404, 'not_found', 'That person is not on your team.');
    return json({ ok: true });
  });

  // a house plan: a hidden wedding the business edits in the day plan editor. Never reachable by guests or suppliers, never touched by cron
  on('POST', '/api/org/templates', async c => {
    const { org } = await memberAuth(c), label = cleanName(c.body.label, 40);
    if (!label) fail(400, 'label', 'Give the house plan a name.');
    await hourly(c.env, 'org-template:' + org.id, 20);
    const id = randId(16), date = new Date((now() + 365 * DAY) * 1000).toISOString().slice(0, 10), names = `House plan: ${label}`;
    for (let i = 0; ; i++) {
      try {
        await c.env.DB.prepare(`INSERT INTO events (id, names, date, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, org_id, is_template)
          VALUES (?,?,?,?,?,?,?,4102444800,'full',?,1)`).bind(id, names, date, await hmacHex(c.env.PEPPER, genCode(12)), genCode(8), now(), now(), org.id).run(); // the codes are never shown
        return json({ id, names, date }, 201);
      } catch (e) { if (i >= 4 || !String(e).includes('UNIQUE')) throw e; }
    }
  });
  on('DELETE', '/api/org/templates/:id', async c => {
    const { org } = await memberAuth(c), DB = c.env.DB, id = c.params[0];
    if (!await DB.prepare('SELECT 1 FROM events WHERE id=? AND org_id=? AND is_template=1').bind(id, org.id).first()) fail(404, 'not_found', 'That house plan is not available.');
    const del = (sql: string) => DB.prepare(sql).bind(id);
    await DB.batch([
      DB.prepare('INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) SELECT r2_key, ?2 FROM mood WHERE event_id=?1').bind(id, now() + 31 * DAY),
      del('DELETE FROM tasks WHERE moment_id IN (SELECT id FROM moments WHERE event_id=?)'),
      ...['cues', 'shots', 'moments', 'plan_days', 'rules', 'call_times', 'mood', 'suppliers', 'budget_lines', 'weather'].map(t => del(`DELETE FROM ${t} WHERE event_id=?`)),
      del('DELETE FROM events WHERE id=? AND is_template=1'),
    ]);
    return json({ ok: true });
  });

  on('POST', '/api/org/invite', async c => {
    const { org } = await memberAuth(c), DB = c.env.DB, b = c.body, names = cleanName(b.names, 80);
    if (!names) fail(400, 'names', 'Enter the couple’s names.');
    if (!validDate(b.date)) fail(400, 'date', 'Pick a wedding date within the next 2 years.');
    if (!validEmail(b.email)) fail(400, 'email', 'Enter an email we can send the couple’s code to.');
    const tpl = typeof b.template_id === 'string' ? await DB.prepare('SELECT * FROM events WHERE id=? AND org_id=? AND is_template=1').bind(b.template_id, org.id).first<Event>() : null;
    if (!tpl) fail(400, 'template', 'Pick one of your house plans.');
    await hourly(c.env, 'invite:' + org.id, 20);
    await refuseAdd(c.env, org);
    const email = b.email.trim(), id = randId(16), t = now(), paid = org.sub_status !== 'trial', copy = await copyPlan(DB, tpl!, id, b.date);
    for (let i = 0; ; i++) {
      const code = genCode(12);
      try { // the event and its whole plan in one batch: a failure leaves nothing behind
        await DB.batch([
          DB.prepare(`INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, who, venue, tz, lat, lon, hub_json, org_id)
            VALUES (?,?,?,?,?,?,?,?,?,?,'couple',?,?,?,?,?,?)`)
            .bind(id, names, b.date, email, await hmacHex(c.env.PEPPER, code), genCode(8), t, paid ? t : null, paid ? expiryFor(t, b.date) : null, paid ? 'full' : null, tpl!.venue, tpl!.tz, tpl!.lat, tpl!.lon, tpl!.hub_json ?? null, org.id),
          ...copy, ...capGuard(c.env, org),
        ]);
      } catch (e) {
        if (overCap(e)) { await refuseAdd(c.env, org); fail(409, 'plan_limit', 'Another wedding was just added. Reload and check your count.'); }
        if (i >= 4 || !String(e).includes('UNIQUE')) throw e; continue;
      }
      // after the batch only: the couple never gets a code for a wedding that was not saved
      const sent = await sendEmail(c.env, email, 'Your Toast Roll admin code', `${org.name} set up your wedding plan for ${names} on Toast Roll. Your admin code is:\n\n${fmtAdmin(code)}\n\nKeep it safe: it's the key to your plan. ${org.name} can help edit your plan, and you can remove them any time from your dashboard.${paid ? '' : '\n\nYour plan is being checked and will be unlocked shortly.'}`);
      try {
        if (!paid) await operator(c.env, `New ${org.kind} trial wedding: ${names}`, `${org.name} invited ${names} · wedding ${b.date}\nOrg ${org.id} · event ${id}\n\nUnlock (their one free wedding; only after checking they're a real business, then tell them):\nnpx wrangler d1 execute toastroll --remote --command "${unlockSql(id)}"\nCheck it says changes: 1.`);
        else if (org.kind === 'venue') {
          const year = (await DB.prepare(`SELECT COUNT(*) n FROM events WHERE ${LIVE} AND date LIKE ?2`).bind(org.id, b.date.slice(0, 4) + '%').first<{ n: number }>())!.n;
          if (year === VENUE_CAP + 1) await operator(c.env, `Venue over ${VENUE_CAP} weddings: ${org.name}`, `${org.name} now has ${year} weddings dated ${b.date.slice(0, 4)}. Nothing is locked: reach out about their plan.\nOrg ${org.id}`);
        }
      } catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
      return json({ id, names, date: b.date, plan: paid ? 'full' : null, email_sent: sent }, 201);
    }
  });

  // a typo in the couple's email: a new code to the corrected address, only while the couple has never signed in
  on('POST', '/api/org/weddings/:id/resend', async c => {
    const { org } = await memberAuth(c), DB = c.env.DB, email = String(c.body.email || '').trim();
    if (!validEmail(email)) fail(400, 'email', 'Enter an email we can send the couple’s code to.');
    const ev = await DB.prepare('SELECT * FROM events WHERE id=? AND org_id=? AND is_template=0').bind(c.params[0], org.id).first<Event>();
    if (!ev || stateOf(ev) === 'deleted') gone();
    if (!orgOpen(org, ev!)) fail(403, 'org_canceled', 'Your plan has ended, so this wedding is closed to you. Resubscribe in Billing.');
    if (ev!.admin_seen_at) fail(409, 'signed_in', 'This couple has already signed in. They can use "Forgot your code?" on the sign-in page.');
    await hourly(c.env, 'resend:' + ev!.id, 3);
    for (let i = 0; ; i++) {
      const code = genCode(12);
      try {
        const r = await DB.prepare('UPDATE events SET admin_code_hash=?, email=? WHERE id=? AND admin_seen_at IS NULL').bind(await hmacHex(c.env.PEPPER, code), email, ev!.id).run();
        // the couple signed in meanwhile: nothing was stored, so no code goes out
        if (!r.meta.changes) fail(409, 'signed_in', 'This couple has already signed in. They can use "Forgot your code?" on the sign-in page.');
        return json({ ok: true, email_sent: await sendEmail(c.env, email, 'Your Toast Roll admin code', `${org.name} set up your wedding plan for ${ev!.names} on Toast Roll. Your admin code is:\n\n${fmtAdmin(code)}\n\nKeep it safe: it's the key to your plan.`) });
      } catch (e) { if (i >= 4 || !String(e).includes('UNIQUE')) throw e; }
    }
  });

  on('POST', '/api/org/joins', async c => {
    const { m, org } = await memberAuth(c);
    if (org.sub_status === 'canceled') fail(409, 'org_canceled', 'Your plan has ended. Resubscribe in Billing to add couples.');
    await hourly(c.env, 'org-join:' + org.id, 20);
    for (let i = 0; ; i++) {
      const code = genCode(8), exp = now() + 7 * DAY;
      try { await c.env.DB.prepare('INSERT INTO org_joins (code, org_id, made_by, expires_at) VALUES (?,?,?,?)').bind(code, org.id, m.id, exp).run(); return json({ code, expires_at: exp }, 201); }
      catch (e) { if (i >= 4 || !String(e).includes('UNIQUE')) throw e; }
    }
  });

  // ---- billing ----
  on('POST', '/api/org/checkout', async c => {
    const { m, org } = await memberAuth(c);
    ownerOnly(m);
    if (org.sub_status === 'active' || (org.stripe_sub && org.sub_status !== 'canceled')) fail(409, 'already_active', 'Your plan is already active. Use Manage billing to change it.');
    const kind = c.body.kind === 'venue' || c.body.kind === 'planner' ? c.body.kind as 'planner' | 'venue' : org.kind;
    const price = kind === 'venue' ? c.env.STRIPE_PRICE_VENUE : c.env.STRIPE_PRICE_PLANNER;
    if (!price) fail(503, 'billing_off', "Billing isn't set up yet. Email us and we'll sort it out.");
    await hourly(c.env, 'org-checkout:' + org.id, 10);
    return json({ url: await createOrgCheckout(c.env, org, price!, kind) });
  });
  on('POST', '/api/org/portal', async c => {
    const { m, org } = await memberAuth(c);
    ownerOnly(m);
    if (!org.stripe_customer) fail(409, 'no_subscription', 'There is no subscription to manage yet.');
    return json({ url: await orgPortal(c.env, org.stripe_customer!) });
  });

  // ---- the couple's side (admin() refuses member codes, so only the couple gets here) ----
  on('POST', '/api/event/org/join', async c => {
    const ev = await admin(c), DB = c.env.DB;
    if (ev.org_id) fail(409, 'has_org', 'This wedding already has a planner or venue. Remove them first to join another.');
    await hourly(c.env, 'join:' + ipKey(c.req), 10);
    const code = norm(String(c.body.code || '')), bad = () => fail(404, 'join_invalid', "That join code isn't valid or has expired. Ask for a new one.");
    const j = code.length === 8 ? await DB.prepare('SELECT * FROM org_joins WHERE code=? AND used_at IS NULL AND expires_at>?').bind(code, now()).first<{ org_id: string }>() : null;
    if (!j) { await failedCode(c); bad(); }
    const org = (await DB.prepare('SELECT * FROM orgs WHERE id=?').bind(j!.org_id).first<Org>())!;
    await refuseAdd(c.env, org); // before the code is spent: a refusal leaves it valid
    if (!(await DB.prepare('UPDATE org_joins SET used_at=? WHERE code=? AND used_at IS NULL').bind(now(), code).run()).meta.changes) bad();
    const t = now(), free = org.sub_status !== 'trial', paidVia = [ev.stripe_payment_intent, ev.upgrade_pi].filter(Boolean);
    // a paying business makes the plan free: the couple's own payments are detached first, so the operator's hand refund cannot relock the wedding
    // admin_seen_at: the couple already holds their code, so a member can never "resend" it away from them
    const link = free ? DB.prepare(`UPDATE events SET org_id=?1, admin_seen_at=COALESCE(admin_seen_at, ?2), plan='full', paid_at=COALESCE(paid_at, ?2), expires_at=COALESCE(expires_at, ?3),
      refunded_pi=NULLIF(TRIM(COALESCE(refunded_pi, '') || ' ' || COALESCE(stripe_payment_intent, '')), ''), stripe_payment_intent=NULL,
      refunded_upgrade_pi=NULLIF(TRIM(COALESCE(refunded_upgrade_pi, '') || ' ' || COALESCE(upgrade_pi, '')), ''), upgrade_pi=NULL WHERE id=?4 AND org_id IS NULL`)
      .bind(org.id, t, expiryFor(t, ev.date), ev.id)
      : DB.prepare('UPDATE events SET org_id=?, admin_seen_at=COALESCE(admin_seen_at, ?) WHERE id=? AND org_id IS NULL').bind(org.id, t, ev.id);
    try {
      // AND org_id IS NULL: two codes sent at once, only the first links the wedding; the other code stays good
      const [r] = await DB.batch([link, ...capGuard(c.env, org)]);
      if (!r.meta.changes) { await DB.prepare('UPDATE org_joins SET used_at=NULL WHERE code=?').bind(code).run(); fail(409, 'has_org', 'This wedding is already with a planner or venue.'); }
    }
    catch (e) {
      if (!overCap(e)) throw e;
      await DB.prepare('UPDATE org_joins SET used_at=NULL WHERE code=?').bind(code).run(); // the code stays good, as for a refusal above
      await refuseAdd(c.env, org); fail(409, 'plan_limit', 'Another wedding was just added. Ask them to check their count.');
    }
    try {
      if (free && paidVia.length) await operator(c.env, `Refund by hand: ${ev.names}`, `${ev.names} paid, then joined ${org.name}. Refund ${paidVia.join(' and ')} in Stripe. The wedding stays unlocked (those payments were detached, so the refund will not relock it).\nEvent ${ev.id}`);
      if (!free && !ev.paid_at) await operator(c.env, `Trial wedding joined: ${ev.names}`, `${ev.names} joined the trial business ${org.name}. Unlock (only after checking they're a real business):\nnpx wrangler d1 execute toastroll --remote --command "${unlockSql(ev.id)}"\nCheck it says changes: 1.`);
    } catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
    return json({ ok: true, org: { name: org.name } });
  });
  // Remove: member access ends on the next request, the plan stays as it is
  on('DELETE', '/api/event/org', async c => {
    const ev = await admin(c);
    await c.env.DB.prepare('UPDATE events SET org_id=NULL, org_album=0 WHERE id=?').bind(ev.id).run();
    return json({ ok: true });
  });
}
