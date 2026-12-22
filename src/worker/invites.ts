// RSVP invitations (docs/rsvp.md): one link per party, a reply per person, a yes goes into the seating plan.
import { type Env, type Event, HttpError, now, randId, hmacHex, safeEqual, cleanName, cleanNote, json, fail, stateOf, hourly, ipKey, sendEmail, operator, DAY, dateEpoch } from './lib';
import { admin, failedCode, validEmail, type Ctx } from './api';
import { isCouple } from './dayapi';
import { venueNow } from './dayplan';

export const PAPERS = ['dusk', 'olive', 'plum', 'ivory'];
export type Settings = { line: string; msg: string; by: string; time: string; paper: string; ask: { diet: boolean; song: boolean } };
export type Person = { name: string; yes: boolean; diet: string };
export type Reply = { people: Person[]; plus: Person | null; song: string; note: string };
type Link = { id: string; name: string; note: string };
type Seats = { map: Record<string, Link>; full?: boolean; kept?: string[] };
type Plan = { guests: { id: string; name: string; note: string; table: string | null }[]; tables: unknown[] };
type Row = { id: string; event_id: string; token: string; names_json: string; plus_allowed: number; email: string | null; sent_at: number | null; sent_via: string | null;
  opened_at: number | null; replied_at: number | null; reopened_at: number | null; reply_json: string | null; rev: number; seat_json: string | null;
  reminders: number; last_reminded_at: number | null; emailed_at: number | null; email_status: string | null; created_at: number };

const MAX_PARTIES = 300, MAX_NAMES = 8, DAY_CAP = 100, TOTAL_CAP = 300, GLOBAL_CAP = 2000;
const TOKEN = /^[0-9a-v]{22}$/;
const GONE = "This invitation isn't active. Ask the couple for a new link.";
const txt = (v: unknown, max: number) => cleanName(v, max);

// ---- settings ----
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
export function settingsOf(ev: Event): Settings {
  const s = JSON.parse(ev.invite_json || '{}');
  const by = s.by || iso(Math.max(now(), dateEpoch(ev.date) - 56 * DAY)); // 8 weeks before, never in the past
  return { line: s.line ?? 'and we’d love you there', msg: s.msg ?? '', by: by > ev.date ? ev.date : by, time: s.time ?? '', paper: PAPERS.includes(s.paper) ? s.paper : 'dusk',
    ask: { diet: s.ask?.diet ?? true, song: s.ask?.song ?? true } };
}
// plain text only: links are taken out, so an invitation can't carry someone else's link (docs/rsvp.md, review 14)
const plain = (v: unknown, max: number) => cleanNote(v, max).replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/[ \t]{2,}/g, ' ').trim();
function cleanSettings(ev: Event, b: any): Settings {
  const s = settingsOf(ev);
  if (b.by !== undefined && (typeof b.by !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.by) || b.by > ev.date)) fail(400, 'by', 'Pick a reply-by date on or before the wedding.');
  if (b.time !== undefined && b.time !== '' && (typeof b.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time))) fail(400, 'time', 'Pick a start time.');
  if (b.paper !== undefined && !PAPERS.includes(b.paper)) fail(400, 'paper', 'Pick an envelope colour.');
  return {
    line: b.line !== undefined ? plain(b.line, 80) : s.line, msg: b.msg !== undefined ? plain(b.msg, 300) : s.msg, by: b.by ?? s.by, time: b.time ?? s.time, paper: b.paper ?? s.paper,
    ask: b.ask ? { diet: !!b.ask.diet, song: !!b.ask.song } : s.ask,
  };
}

// ---- replies ----
// the reply-by date ends at midnight at the venue (UTC if no time zone yet); the wedding's own date likewise
export const today = (ev: Event, t = now()) => new Date(venueNow(ev.tz || 'UTC', t * 1000) * 60000).toISOString().slice(0, 10);
export const closed = (ev: Event, s: Settings, t = now()) => today(ev, t) > s.by;
export function cleanReply(b: any, names: string[], plusAllowed: boolean, s: Settings): Reply {
  if (!Array.isArray(b?.people) || b.people.length !== names.length) fail(400, 'reply', 'Answer for everyone on the invitation.');
  const person = (p: any, name: string): Person => {
    if (typeof p?.yes !== 'boolean') fail(400, 'reply', `Choose an answer for ${name}.`);
    return { name, yes: p.yes, diet: p.yes && s.ask.diet ? txt(p.diet, 80) : '' };
  };
  const people = b.people.map((p: any, i: number) => person(p, names[i]));
  let plus: Person | null = null;
  if (b.plus && plusAllowed && people.some((p: Person) => p.yes)) {
    const name = txt(b.plus.name, 40);
    if (!name) fail(400, 'plus', 'Add their name, so there’s a card on their chair.');
    plus = person({ ...b.plus, yes: true }, name);
  }
  const any = people.some((p: Person) => p.yes);
  return { people, plus, song: any && s.ask.song ? txt(b.song, 80) : '', note: cleanNote(b.note, 500) };
}
// food needs become the seating note ("Vegetarian, no nuts"), within its 80 characters
export const noteOf = (p: Person) => { const n = p.diet; return [...n].length > 80 ? [...n].slice(0, 79).join('') + '…' : n; };

// A reply's effect on the seating plan. Keys are 'n0'.. for the invited names and 'plus' for the plus-one.
// Yes: add the guest without a chair, or update name and note where the couple hasn't changed them. No: remove them if they have no chair,
// else keep them and report it (force: take them off anyway). A linked guest the couple deleted is added again only while still a yes.
export function syncSeats(plan: Plan | null, seats: Seats, people: { key: string; name: string; yes: boolean; note: string }[], force = false) {
  const p: Plan = plan ? { ...plan, guests: plan.guests.map(g => ({ ...g })) } : { guests: [], tables: [] };
  const map = { ...seats.map }, kept: string[] = [];
  const keys = new Set([...Object.keys(map), ...people.map(q => q.key)]);
  for (const key of keys) {
    const q = people.find(x => x.key === key), link = map[key], i = link ? p.guests.findIndex(g => g.id === link.id) : -1, g = p.guests[i];
    if (q?.yes) {
      if (g) {
        if (g.name === link.name) g.name = q.name;
        if (g.note === link.note) g.note = q.note;
        map[key] = { id: g.id, name: q.name, note: q.note };
      } else {
        let id: string; do id = randId(8); while (p.guests.some(x => x.id === id));
        p.guests.push({ id, name: q.name, note: q.note, table: null });
        map[key] = { id, name: q.name, note: q.note };
      }
    } else if (g && g.table && !force) kept.push(g.name);
    else { if (g) p.guests.splice(i, 1); delete map[key]; }
  }
  return { plan: p, seats: { map, kept } as Seats };
}
const peopleOf = (r: Reply | null, names: string[]) => [
  ...names.map((name, i) => ({ key: 'n' + i, name: r?.people[i]?.name ?? name, yes: !!r?.people[i]?.yes, note: r?.people[i] ? noteOf(r.people[i]) : '' })),
  { key: 'plus', name: r?.plus?.name ?? '', yes: !!r?.plus, note: r?.plus ? noteOf(r.plus) : '' },
];

// Write a reply's seating change: compare-and-swap on seating_json, leaving seating_prev (the assistant's undo point) alone
async function writeSeats(env: Env, evId: string, inv: Row, reply: Reply | null, force = false) {
  for (let n = 0; n < 3; n++) {
    const cur = (await env.DB.prepare('SELECT seating_json FROM events WHERE id=?').bind(evId).first<{ seating_json: string | null }>())?.seating_json ?? null;
    const was: Seats = JSON.parse(inv.seat_json || '{"map":{}}');
    const { plan, seats } = syncSeats(cur ? JSON.parse(cur) : null, was, peopleOf(reply, JSON.parse(inv.names_json)), force);
    if (!cur && !plan.guests.length) { await env.DB.prepare('UPDATE invites SET seat_json=? WHERE id=?').bind(JSON.stringify(seats), inv.id).run(); return; }
    const s = JSON.stringify(plan);
    if (s.length > 256 * 1024) { await env.DB.prepare('UPDATE invites SET seat_json=? WHERE id=?').bind(JSON.stringify({ ...was, full: true }), inv.id).run(); return; }
    const [r] = await env.DB.batch([
      env.DB.prepare('UPDATE events SET seating_json=? WHERE id=? AND seating_json IS ?').bind(s, evId, cur),
      // only if the plan write above went through (a batch is one transaction)
      env.DB.prepare('UPDATE invites SET seat_json=? WHERE id=? AND (SELECT seating_json FROM events WHERE id=?) IS ?').bind(JSON.stringify(seats), inv.id, evId, s),
    ]);
    if (r.meta.changes) return;
  }
  // three races in a row: the reply is saved, seating catches up on the next change
  console.log(JSON.stringify({ seat_sync: 'gave_up', invite: inv.id }));
}

// ---- views ----
const namesOf = (r: Row) => JSON.parse(r.names_json) as string[];
const replyOf = (r: Row) => r.reply_json ? JSON.parse(r.reply_json) as Reply : null;
function coupleView(env: Env, r: Row) {
  const seats: Seats = JSON.parse(r.seat_json || '{"map":{}}');
  return { id: r.id, names: namesOf(r), plus_allowed: !!r.plus_allowed, email: r.email, link: env.APP_URL + '/i/' + r.token,
    sent_at: r.sent_at, sent_via: r.sent_via, opened_at: r.opened_at, replied_at: r.replied_at, reply: replyOf(r),
    reminders: r.reminders, last_reminded_at: r.last_reminded_at, emailed_at: r.emailed_at, email_status: r.email_status, kept: seats.kept ?? [], seating_full: !!seats.full };
}
const own = async (c: Ctx, ev: Event) => await c.env.DB.prepare('SELECT * FROM invites WHERE id=? AND event_id=?').bind(c.params[0], ev.id).first<Row>() ?? fail(404, 'not_found', 'That invitation was deleted.');

// ---- email ----
const optHash = (env: Env, evId: string, email: string) => hmacHex(env.PEPPER, 'optout:' + evId + ':' + email.trim().toLowerCase());
export const verifyToken = (env: Env, ev: Event) => hmacHex(env.PEPPER, 'verify:' + ev.id + ':' + ev.email.toLowerCase());
const fmtDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
async function emailInvite(c: Ctx, ev: Event, r: Row, remind: boolean) {
  if (!r.email) fail(400, 'no_email', 'Add their email first, or share the link.');
  if (!ev.email_verified_at) fail(403, 'email_unverified', 'Confirm your email first. We sent you a link.');
  if (ev.invite_paused_at) fail(403, 'email_paused', 'Email is paused for this wedding because guests reported or bounced it. Share the links instead, or write to us.');
  const st = stateOf(ev);
  if (st === 'frozen' || st === 'delete_requested' || st === 'deleted') fail(403, 'not_active', 'Email is off for this wedding right now.');
  if (await c.env.DB.prepare('SELECT 1 FROM invite_optouts WHERE event_id=? AND email_hash=?').bind(ev.id, await optHash(c.env, ev.id, r.email!)).first())
    fail(409, 'stopped', 'This guest asked for no more emails about your wedding. Share the link instead.');
  if (remind && (r.reminders >= 2 || (r.last_reminded_at ?? 0) > now() - 3 * DAY)) fail(429, 'remind_limit', 'You can email 2 reminders per invitation, 3 days apart. Share the link instead.');
  if (!remind && r.emailed_at) fail(409, 'already_emailed', 'This invitation was already emailed. Send a reminder instead.');
  const total = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM invites WHERE event_id=? AND emailed_at IS NOT NULL').bind(ev.id).first<{ n: number }>();
  if (!remind && (total?.n ?? 0) >= TOTAL_CAP) fail(429, 'total_cap', `You've emailed ${TOTAL_CAP} invitations, the most we send per wedding. Share the rest yourself.`);
  const cap = async (key: string, max: number, msg: string) => { try { await hourly(c.env, key, max, DAY); } catch (e) { if (e instanceof HttpError) fail(429, 'day_cap', msg); throw e; } };
  await cap('iemail:' + ev.id, DAY_CAP, `You've sent today's ${DAY_CAP} emails. The rest go tomorrow, or share the links yourself.`);
  await cap('iemail-all', GLOBAL_CAP, 'Email is busy today. Share the links, or try tomorrow.');
  const s = settingsOf(ev), url = c.env.APP_URL + '/i/' + r.token, stop = url + '?stop=1';
  const subject = remind ? `${ev.names} still need your reply` : `${ev.names}'s wedding: your invitation`;
  const text = [remind ? `${ev.names} still need your reply by ${fmtDay(s.by)}.` : `${ev.names} would love you at their wedding on ${fmtDay(ev.date)}.`,
    s.msg, `Your invitation: ${url}`, `You got this because ${ev.names} invited you with Toast Roll. No more emails about this wedding: ${stop}`].filter(Boolean).join('\n\n');
  // claim before sending: two taps at once (Email all and Email it) can't both pass the checks above and send twice
  const t = now(), DB = c.env.DB;
  const claimed = (await DB.prepare(remind
    ? 'UPDATE invites SET reminders=reminders+1, last_reminded_at=?1 WHERE id=?2 AND reminders < 2 AND COALESCE(last_reminded_at, 0) <= ?1 - 3 * 86400'
    : 'UPDATE invites SET emailed_at=?1 WHERE id=?2 AND emailed_at IS NULL').bind(t, r.id).run()).meta.changes;
  if (!claimed) fail(409, remind ? 'remind_limit' : 'already_emailed', remind ? 'A reminder just went out. You can email 2, 3 days apart.' : 'This invitation was just emailed.');
  const ok = await sendEmail(c.env, r.email!, subject, text, { url, label: 'Open your invitation' }, ev.email, {
    headers: { 'List-Unsubscribe': `<${c.env.APP_URL}/api/i/${r.token}/stop>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    tags: [{ name: 'invite', value: r.id }],
  });
  if (!ok) { // not sent: undo the claim, so it can be tried again
    await DB.prepare(remind
      ? "UPDATE invites SET reminders=reminders-1, last_reminded_at=?1, email_status='failed' WHERE id=?2"
      : "UPDATE invites SET emailed_at=NULL, email_status='failed' WHERE id=?2").bind(r.last_reminded_at, r.id).run();
    return false;
  }
  await DB.prepare(remind ? "UPDATE invites SET email_status='sent' WHERE id=?2"
    : "UPDATE invites SET sent_at=COALESCE(sent_at, ?1), sent_via=COALESCE(sent_via, 'email'), email_status='sent' WHERE id=?2").bind(t, r.id).run();
  return true;
}

// Resend's webhook (Svix): bounces and complaints mark the row; a complaint, or over 10% bounced after 20 sends, pauses the wedding's email
export async function resendWebhook(req: Request, env: Env) {
  const body = await req.text(), id = req.headers.get('svix-id') ?? '', ts = req.headers.get('svix-timestamp') ?? '', sig = req.headers.get('svix-signature') ?? '';
  if (!env.RESEND_WEBHOOK_SECRET || Math.abs(now() - Number(ts)) > 300) return json({ error: 'bad_signature' }, 400);
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(env.RESEND_WEBHOOK_SECRET.replace(/^whsec_/, '')), ch => ch.charCodeAt(0)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)))));
  if (!sig.split(' ').some(s => safeEqual(s.replace(/^v1,/, ''), want))) return json({ error: 'bad_signature' }, 400);
  const e = JSON.parse(body), kind = e.type === 'email.bounced' ? 'bounced' : e.type === 'email.complained' ? 'complained' : null;
  const tags = e.data?.tags, inviteId = Array.isArray(tags) ? tags.find((t: any) => t?.name === 'invite')?.value : tags?.invite;
  if (!kind || typeof inviteId !== 'string') return json({ ok: true });
  const inv = await env.DB.prepare('UPDATE invites SET email_status=? WHERE id=? RETURNING event_id').bind(kind, inviteId).first<{ event_id: string }>();
  if (!inv) return json({ ok: true });
  const n = await env.DB.prepare("SELECT COUNT(*) AS sent, SUM(email_status='bounced') AS bounced, SUM(email_status='complained') AS complained FROM invites WHERE event_id=? AND emailed_at IS NOT NULL")
    .bind(inv.event_id).first<{ sent: number; bounced: number; complained: number }>();
  if ((n?.complained ?? 0) > 0 || ((n?.sent ?? 0) >= 20 && (n?.bounced ?? 0) / n!.sent > 0.1)) {
    const r = await env.DB.prepare('UPDATE events SET invite_paused_at=? WHERE id=? AND invite_paused_at IS NULL').bind(now(), inv.event_id).run();
    if (r.meta.changes) await operator(env, 'Invite email paused', `Wedding ${inv.event_id}: ${n?.complained ?? 0} complaints, ${n?.bounced ?? 0} bounced of ${n?.sent ?? 0}.`);
  }
  return json({ ok: true });
}

// ---- the guest's link ----
async function party(c: Ctx) {
  const token = c.params[0];
  const r = TOKEN.test(token) ? await c.env.DB.prepare('SELECT * FROM invites WHERE token=?').bind(token).first<Row>() : null;
  const ev = r && await c.env.DB.prepare('SELECT * FROM events WHERE id=?').bind(r.event_id).first<Event>();
  const st = ev && stateOf(ev);
  if (!r || !ev || ev.is_template || st === 'deleted' || st === 'delete_requested') { await failedCode(c); fail(404, 'gone', GONE); }
  return { r: r!, ev: ev! };
}
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|telegram|discord|skype/i;

export function registerInvites(on: (m: string, p: string, h: (c: Ctx) => Promise<Response>) => void) {
  // couple only (admin(), so a business member's code gets 403)
  on('GET', '/api/event/invites', async c => {
    const ev = await admin(c);
    const rows = (await c.env.DB.prepare('SELECT * FROM invites WHERE event_id=? ORDER BY created_at, rowid').bind(ev.id).all<Row>()).results;
    const out = new Set((await c.env.DB.prepare('SELECT email_hash FROM invite_optouts WHERE event_id=?').bind(ev.id).all<{ email_hash: string }>()).results.map(o => o.email_hash));
    const invites = await Promise.all(rows.map(async r => ({ ...coupleView(c.env, r), stopped: !!r.email && out.has(await optHash(c.env, ev.id, r.email)) })));
    return json({ settings: settingsOf(ev), closed: closed(ev, settingsOf(ev)), verified: !!ev.email_verified_at, paused: !!ev.invite_paused_at, invites });
  });
  on('PUT', '/api/event/invite', async c => {
    const ev = await admin(c), s = cleanSettings(ev, c.body);
    await c.env.DB.prepare('UPDATE events SET invite_json=? WHERE id=?').bind(JSON.stringify(s), ev.id).run();
    return json(s);
  });
  // add parties: [{ names, plus, email, seat_ids }]; seat_ids link names to seating guests already in the plan ("Add from seating")
  on('POST', '/api/event/invites', async c => {
    const ev = await admin(c), list = c.body.parties;
    if (!Array.isArray(list) || !list.length) fail(400, 'parties', 'Add at least one guest.');
    const have = (await c.env.DB.prepare('SELECT COUNT(*) AS n FROM invites WHERE event_id=?').bind(ev.id).first<{ n: number }>())?.n ?? 0;
    if (have + list.length > MAX_PARTIES) fail(400, 'too_many', `Up to ${MAX_PARTIES} invitations per wedding.`);
    const plan: Plan | null = ev.seating_json ? JSON.parse(ev.seating_json) : null, t = now();
    const rows = list.map((p: any) => {
      const names = Array.isArray(p?.names) ? p.names.map((n: unknown) => txt(n, 40)).filter(Boolean) : [];
      if (!names.length || names.length > MAX_NAMES) fail(400, 'names', `Each invitation needs 1 to ${MAX_NAMES} names.`);
      const email = typeof p.email === 'string' && p.email.trim() ? p.email.trim() : null;
      if (email && !validEmail(email)) fail(400, 'email', `Check the email for ${names.join(' & ')}.`);
      const map: Record<string, Link> = {};
      (Array.isArray(p.seat_ids) ? p.seat_ids : []).forEach((id: unknown, i: number) => { const g = plan?.guests.find(x => x.id === id); if (g && i < names.length) map['n' + i] = { id: g.id, name: g.name, note: g.note }; });
      return c.env.DB.prepare('INSERT INTO invites (id, event_id, token, names_json, plus_allowed, email, seat_json, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(randId(), ev.id, randId(22), JSON.stringify(names), p.plus ? 1 : 0, email, Object.keys(map).length ? JSON.stringify({ map }) : null, t);
    });
    await c.env.DB.batch(rows);
    return json({ added: rows.length }, 201);
  });
  on('PATCH', '/api/event/invites/:id', async c => {
    const ev = await admin(c), r = await own(c, ev), b = c.body, sets: string[] = [], vals: unknown[] = [];
    if (b.names !== undefined) {
      const names = Array.isArray(b.names) ? b.names.map((n: unknown) => txt(n, 40)).filter(Boolean) : [];
      if (!names.length || names.length > MAX_NAMES) fail(400, 'names', `Each invitation needs 1 to ${MAX_NAMES} names.`);
      if (r.reply_json && names.length !== namesOf(r).length) fail(409, 'replied', 'They already replied. Reopen their reply before adding or removing names.');
      sets.push('names_json=?'); vals.push(JSON.stringify(names));
    }
    if (b.email !== undefined) {
      const e = typeof b.email === 'string' ? b.email.trim() : '';
      if (e && !validEmail(e)) fail(400, 'email', 'Check the email.');
      sets.push('email=?, email_status=NULL'); vals.push(e || null);
    }
    if (b.plus_allowed !== undefined) { sets.push('plus_allowed=?'); vals.push(b.plus_allowed ? 1 : 0); }
    if (b.sent === true) { sets.push('sent_at=COALESCE(sent_at, ?), sent_via=COALESCE(sent_via, ?)'); vals.push(now(), ['whatsapp', 'text', 'link'].includes(b.via) ? b.via : 'link'); }
    if (b.sent === false && !r.emailed_at) sets.push('sent_at=NULL, sent_via=NULL');
    if (b.reopen === true) { sets.push('reopened_at=?'); vals.push(now()); }
    if (sets.length) await c.env.DB.prepare(`UPDATE invites SET ${sets.join(', ')} WHERE id=?`).bind(...vals, r.id).run();
    return json(coupleView(c.env, (await own(c, ev))));
  });
  // seated guests from a reply stay in the plan; the couple was told so before deleting
  on('DELETE', '/api/event/invites/:id', async c => {
    const ev = await admin(c), r = await own(c, ev);
    await c.env.DB.prepare('DELETE FROM invites WHERE id=?').bind(r.id).run();
    return json({ ok: true });
  });
  // "take them off": the people who said no but still have a chair
  on('POST', '/api/event/invites/:id/unseat', async c => {
    const ev = await admin(c), r = await own(c, ev);
    await writeSeats(c.env, ev.id, r, replyOf(r), true);
    return json(coupleView(c.env, (await own(c, ev))));
  });
  on('POST', '/api/event/invites/:id/email', async c => {
    const ev = await admin(c), r = await own(c, ev);
    const ok = await emailInvite(c, ev, r, !!c.body.remind);
    return json({ ok, invite: coupleView(c.env, (await own(c, ev))) });
  });
  // everyone with an email and nothing sent yet; stops at the first cap and says how many went
  on('POST', '/api/event/invites/email-all', async c => {
    const ev = await admin(c);
    const rows = (await c.env.DB.prepare('SELECT * FROM invites WHERE event_id=? AND email IS NOT NULL AND sent_at IS NULL AND emailed_at IS NULL ORDER BY created_at, rowid').bind(ev.id).all<Row>()).results;
    let sent = 0, failed = 0, stop = '';
    for (const r of rows) {
      try { if (await emailInvite(c, ev, r, false)) sent++; else failed++; }
      catch (e) { if (!(e instanceof HttpError)) throw e; if (e.code === 'stopped') continue; stop = e.message; break; }
    }
    return json({ sent, failed, left: rows.length - sent - failed, stop });
  });

  // confirm the couple's email: a link by email opens a page with a Confirm button (a scanner fetching the link confirms nothing)
  on('POST', '/api/event/verify-email', async c => {
    const ev = await admin(c);
    if (ev.email_verified_at) return json({ verified: true });
    await hourly(c.env, 'verify:' + ev.id, 3);
    const url = `${c.env.APP_URL}/admin/confirm?e=${ev.id}&t=${await verifyToken(c.env, ev)}`;
    const sent = await sendEmail(c.env, ev.email, 'Confirm your email for Toast Roll', `Confirm this is your email, so Toast Roll can send your wedding invitations from it.\n\nDidn't ask for this? Ignore this email.`, { url, label: 'Confirm my email' });
    return json({ verified: false, email_sent: sent });
  });
  on('POST', '/api/event/confirm-email', async c => {
    const { e, t } = c.body;
    const ev = typeof e === 'string' && typeof t === 'string' ? await c.env.DB.prepare('SELECT * FROM events WHERE id=?').bind(e).first<Event>() : null;
    if (!ev || !ev.email || !safeEqual(t, await verifyToken(c.env, ev))) { await failedCode(c); fail(400, 'bad_link', 'This link is old or the email was changed. Send a new one from Invitations.'); }
    await c.env.DB.prepare('UPDATE events SET email_verified_at=COALESCE(email_verified_at, ?) WHERE id=?').bind(now(), ev!.id).run();
    return json({ ok: true, names: ev!.names });
  });

  // public: the guest's page
  on('GET', '/api/i/:token', async c => {
    const { r, ev } = await party(c);
    await hourly(c.env, 'i:' + ipKey(c.req) + ':' + c.params[0], 600);
    const s = settingsOf(ev), preview = await isCouple(c, ev);
    // opened: set by this call from the page's script, so link previews (which don't run it) don't count
    if (!preview && !c.req.headers.get('authorization') && !r.opened_at && !BOT.test(c.req.headers.get('user-agent') || ''))
      await c.env.DB.prepare('UPDATE invites SET opened_at=? WHERE id=? AND opened_at IS NULL').bind(now(), r.id).run();
    const st = stateOf(ev), shut = closed(ev, s) && !r.reopened_at;
    return json({ names: namesOf(r), plus_allowed: !!r.plus_allowed, couple: ev.names, date: ev.date, venue: ev.venue, tz: ev.tz, settings: s,
      reply: replyOf(r), rev: r.rev, preview, closed: shut || st === 'frozen' || ev.date < today(ev), frozen: st === 'frozen' });
  });
  on('POST', '/api/i/:token/reply', async c => {
    const { r, ev } = await party(c);
    await hourly(c.env, 'ireply:' + c.params[0], 30);
    if (await isCouple(c, ev)) fail(403, 'preview', 'This is a preview. Only your guests can reply.');
    const s = settingsOf(ev);
    if (stateOf(ev) === 'frozen' || (closed(ev, s) && !r.reopened_at) || ev.date < today(ev)) fail(409, 'closed', `Replies are closed. Message ${ev.names} if something changed.`);
    if (c.body.rev !== r.rev) fail(409, 'changed', 'Someone else in your party just replied. Here’s what they said.');
    const reply = cleanReply(c.body, namesOf(r), !!r.plus_allowed, s);
    const u = await c.env.DB.prepare('UPDATE invites SET reply_json=?, replied_at=?, rev=rev+1 WHERE id=? AND rev=?').bind(JSON.stringify(reply), now(), r.id, r.rev).run();
    if (!u.meta.changes) fail(409, 'changed', 'Someone else in your party just replied. Here’s what they said.');
    await writeSeats(c.env, ev.id, r, reply);
    return json({ ok: true, rev: r.rev + 1, reply });
  });
  // "Delete my reply": the answers go, and so do their unseated seating guests
  on('DELETE', '/api/i/:token/reply', async c => {
    const { r, ev } = await party(c);
    await hourly(c.env, 'ireply:' + c.params[0], 30);
    if (await isCouple(c, ev)) fail(403, 'preview', 'This is a preview.');
    await c.env.DB.prepare('UPDATE invites SET reply_json=NULL, replied_at=NULL, rev=rev+1 WHERE id=?').bind(r.id).run();
    await writeSeats(c.env, ev.id, r, null);
    return json({ ok: true, rev: r.rev + 1 });
  });
}
// stop emails: the page's button and the mail client's one-click unsubscribe (a form POST, routed before JSON parsing) both land here
export async function stopEmails(c: Ctx) {
  const { r, ev } = await party(c);
  await hourly(c.env, 'istop:' + c.params[0], 30);
  if (r.email) await c.env.DB.prepare('INSERT OR IGNORE INTO invite_optouts (event_id, email_hash) VALUES (?, ?)').bind(ev.id, await optHash(c.env, ev.id, r.email)).run();
  return json({ ok: true });
}

// cron: 90 days after the wedding, emails and the written parts of replies (food needs, song, note) go; yes/no stays for the counts
export async function purgeInvites(env: Env) {
  const rows = (await env.DB.prepare(`SELECT id, reply_json FROM invites WHERE COALESCE(email_status, '') <> 'purged'
    AND event_id IN (SELECT id FROM events WHERE date < date('now', '-90 days')) LIMIT 500`).all<{ id: string; reply_json: string | null }>()).results;
  const strip = (p: Person | null) => p && { ...p, diet: '' };
  if (rows.length) await env.DB.batch(rows.map(r => {
    const x = r.reply_json ? JSON.parse(r.reply_json) as Reply : null;
    return env.DB.prepare("UPDATE invites SET email=NULL, email_status='purged', reply_json=? WHERE id=?")
      .bind(x && JSON.stringify({ people: x.people.map(strip), plus: strip(x.plus), song: '', note: '' }), r.id);
  }));
  return rows.length;
}
