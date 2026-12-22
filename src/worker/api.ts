import {
  type Env, type Event, DAY, now, genCode, norm, fmtAdmin, randId, photoId, hmacHex, sha256, safeEqual,
  stateOf, validDate, expiryFor, fileType, MAX_AUDIO, MAX_IMAGE, MAX_VIDEO, MAX_THUMB, QUOTA,
  cleanName, cleanPoses, presign, r2, mediaUrl, json, fail, ipKey, hourly, readText, bearer, sendEmail, operator, turnstileOk, ALPHA, HttpError, hourlyFull,
} from './lib';
import { revokeStmt, checkAuthorize, getClient, back, parseScope, grantAndCode } from './oauth';
import { registerDay, tzOk, coords, moodUpload, block, isCouple } from './dayapi';
import { venueNow, wall } from './dayplan';
import { rev } from './seating';
import { judgePhoto, jevReady } from './jev';
import { cleanHub, guestHub, hubHasContent } from './hub';
import { resolveTaken, assign, inOrder, kindOf, outsideDay, PINS, type RItem, type RMoment } from './replay';
import { isCast, type Cast } from '../shared/cast';
import { registerBudget, receiptUpload } from './budgetapi';
import { registerDraft } from './draft';
import { createCheckout, retrieveSession, unlock, webhook } from './stripe';
import { registerInvites, resendWebhook, stopEmails } from './invites';
import { registerOrg, logoUpload, memberAuth, memberLookup, orgOpen, brandOf, brandFrom, type Org } from './org';

// ev: the event already authenticated by an internal caller (mcp.ts); never derived from the request
// member: set by adminOrMember when a business member opened a wedding of theirs (never by admin)
export type Ctx = { req: Request; env: Env; body: any; params: string[]; ev?: Event; member?: { id: string; org_id: string; role: string }; waitUntil?: (p: Promise<unknown>) => void };
type Handler = (c: Ctx) => Promise<Response>;
const routes: [string, RegExp, Handler][] = [];
const on = (method: string, path: string, h: Handler) =>
  routes.push([method, new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'), h]);

export async function handleApi(req: Request, env: Env, ev?: Event, waitUntil?: (p: Promise<unknown>) => void): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === '/api/stripe/webhook' && req.method === 'POST') return webhook(req, env);
  if (url.pathname === '/api/resend/webhook' && req.method === 'POST') return resendWebhook(req, env);
  // one-click unsubscribe posts a form, not JSON
  const stop = req.method === 'POST' && /^\/api\/i\/([^/]+)\/stop$/.exec(url.pathname);
  if (stop) return stopEmails({ req, env, body: {}, params: [decodeURIComponent(stop[1])] });
  // raw file body: routed before the JSON loop (its 300k text limit)
  const rc = req.method === 'POST' && /^\/api\/event\/budget\/lines\/([^/]+)\/receipts$/.exec(url.pathname);
  if (rc) return receiptUpload(req, env, decodeURIComponent(rc[1]));
  if (req.method === 'POST' && url.pathname === '/api/event/day/mood') return moodUpload(req, env);
  if (req.method === 'PUT' && url.pathname === '/api/org/logo') return logoUpload(req, env);
  for (const [m, re, h] of routes) {
    const match = re.exec(url.pathname);
    if (!match || m !== req.method) continue;
    let body: any = {};
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const text = await readText(req); // 413 past 300 KB, without reading the rest
      try { body = text ? JSON.parse(text) : {}; if (!body || typeof body !== 'object') body = {}; } catch { fail(400, 'bad_json', 'Something went wrong. Reload and try again.'); }
    }
    return h({ req, env, body, params: match.slice(1).map(decodeURIComponent), ev, waitUntil });
  }
  return json({ error: 'not_found', message: 'Not found.' }, 404);
}

// ---- auth ----
export async function failedCode(c: Ctx) {
  const { success } = await c.env.RL_FAIL.limit({ key: ipKey(c.req) });
  if (!success) fail(429, 'too_many', 'Too many attempts. Wait a minute and try again.');
}
export async function admin(c: Ctx): Promise<Event> {
  if (c.ev) return c.ev; // pre-resolved by mcp.ts, which has checked the link and that the event is not deleted (this skips that check)
  const code = bearer(c.req);
  const ev = code.length === 12
    ? await c.env.DB.prepare('SELECT * FROM events WHERE admin_code_hash=?').bind(await hmacHex(c.env.PEPPER, code)).first<Event>()
    : null;
  if (!ev || stateOf(ev) === 'deleted') {
    // a business member's code on a couple-only route: refused, but not 401 (that would sign them out)
    if (c.req.headers.get('x-event') && await memberLookup(c)) fail(403, 'members_cannot', "Business members can't do that. Ask the couple.");
    await failedCode(c); fail(401, 'code_not_recognized', 'Code not recognized.');
  }
  // business weddings only: remember the couple's first sign-in (resend stops being allowed)
  if (ev!.org_id && !ev!.admin_seen_at) await c.env.DB.prepare('UPDATE events SET admin_seen_at=? WHERE id=? AND admin_seen_at IS NULL').bind(now(), ev!.id).run();
  return ev!;
}
// Opt-in member access: a couple code as admin() does, or a business member's code + X-Event for one of its weddings.
// Used only on the handlers the spec lists. A wrong or foreign X-Event is 404, never 401 (that would sign the member out).
export async function adminOrMember(c: Ctx, scope: 'event' | 'day' | 'album'): Promise<Event> {
  const x = c.req.headers.get('x-event');
  if (c.ev || !x) return admin(c);
  const { m, org } = await memberAuth(c);
  const ev = await c.env.DB.prepare('SELECT * FROM events WHERE id=? AND org_id=?').bind(x, org.id).first<Event>();
  if (!ev || stateOf(ev) === 'deleted') fail(404, 'not_found', 'That wedding is not available.');
  if (!orgOpen(org, ev!)) fail(403, 'org_canceled', 'Your plan has ended, so this wedding is closed to you. Resubscribe in Billing.');
  if (scope === 'album' && !ev!.org_album) fail(403, 'not_shared', 'The couple has not shared their album with you.');
  c.member = { id: m.id, org_id: m.org_id, role: m.role };
  return ev!;
}
async function guest(c: Ctx): Promise<Event> {
  const code = norm(c.params[0]);
  const ev = code.length === 8 ? await c.env.DB.prepare('SELECT * FROM events WHERE guest_code=?').bind(code).first<Event>() : null;
  const s = ev && stateOf(ev);
  if (!ev || ev.is_template || s === 'deleted' || s === 'delete_requested') { // a house plan is never reachable by guests
    await failedCode(c);
    // daily miss counter; cron alerts above 10,000 (backend M6)
    await c.env.DB.prepare("INSERT INTO rl (key, window_start, count) VALUES (?, 0, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1").bind('guest-miss:' + new Date().toISOString().slice(0, 10)).run();
    fail(404, 'code_not_recognized', 'Code not recognized. Check the 8 characters on your invitation or table card.');
  }
  return ev!;
}

// hand unlock of a pro's free first wedding; expiry matches expiryFor (computed when the operator runs it)
export const unlockSql = (id: string) => `UPDATE events SET plan='full', paid_at=unixepoch(), expires_at=MAX(unixepoch(), unixepoch(date))+365*86400 WHERE id='${id}' AND paid_at IS NULL`;

function summary(ev: Event, env?: Env) {
  return {
    names: ev.names, date: ev.date, email: ev.email, state: stateOf(ev), guest_code: ev.guest_code,
    paid_at: ev.paid_at, expires_at: ev.expires_at, guests_can_view: !!ev.guests_can_view,
    refundable: !!ev.stripe_payment_intent && !ev.first_photo_at, delete_requested_at: ev.delete_requested_at,
    poses: JSON.parse(ev.poses_json || '[]') as string[], poses_on: !!ev.poses_on,
    plan: ev.plan, venue: ev.venue, tz: ev.tz, lang: ev.lang, coord_name: ev.coord_name, coord_phone: ev.coord_phone, who: ev.who, show_token: ev.show_token,
    mcp_on: !!ev.mcp_hash, mcp_used_at: ev.mcp_used_at, mcp_calls: ev.mcp_calls, mcp_first_at: ev.mcp_first_at,
    jev_on: !!ev.jev_on, jev_available: !!env?.TYPESAFE_API_KEY,
    hub: JSON.parse(ev.hub_json || '{}') as { wear?: string; stay?: string; rsvp?: string; fund?: string }, hub_published: !!ev.hub_published_at,
    cast: ev.cast_json ? JSON.parse(ev.cast_json) as Cast : null,
  };
}
// what the couple sees about their business, and what a member sees of the couple (no email, show link, AI connector or refund state)
async function evView(c: Ctx, ev: Event) {
  const s = summary(ev, c.env);
  const org = ev.org_id ? await c.env.DB.prepare('SELECT * FROM orgs WHERE id=?').bind(ev.org_id).first<Org>() : null;
  const extra = org ? { org: { name: org.name }, org_album: !!ev.org_album, ...brandFrom(org) } : {}; // brand: for the QR table cards
  if (!c.member) return { ...s, ...extra };
  const { email, show_token, mcp_on, mcp_used_at, mcp_calls, mcp_first_at, refundable, ...rest } = s;
  return { ...rest, ...extra, is_template: !!ev.is_template, member: true };
}
export const validEmail = (e: unknown): e is string => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---- public ----
on('POST', '/api/events', async c => {
  const { names, date, email, turnstile, src, venue, tz, who } = c.body, ll = coords(c.body);
  const n = cleanName(names, 80);
  if (!n) fail(400, 'names', 'Enter the couple’s names.');
  if (!validDate(date)) fail(400, 'date', 'Pick a wedding date within the next 2 years.');
  if (!validEmail(email)) fail(400, 'email', 'Enter an email we can send your code to.');
  if (!await turnstileOk(c.env, turnstile, c.req.headers.get('cf-connecting-ip') || '')) fail(400, 'turnstile', "Confirm you're human first.");
  await hourly(c.env, 'create:' + ipKey(c.req), 5);
  // same couple, same day: send them back into the wedding they already have instead of making a second one
  const dup = await c.env.DB.prepare(`SELECT id, names FROM events WHERE email = ?1 COLLATE NOCASE AND names = ?2 COLLATE NOCASE AND date = ?3
    AND deleted_at IS NULL AND deleting_at IS NULL AND blocked_at IS NULL`).bind(email.trim(), n, date).first<{ id: string; names: string }>();
  if (dup) {
    await hourly(c.env, 'recover:' + email.trim().toLowerCase(), 3);
    await signInLink(c.env, email.trim(), dup);
    fail(409, 'exists', "You already have this wedding. We've emailed you a sign-in link.");
  }
  const adminCode = genCode(12), id = randId(16);
  for (let i = 0; ; i++) {
    const guestCode = genCode(8);
    try {
      await c.env.DB.prepare('INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, src, venue, tz, who, lat, lon) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id, n, date, email.trim(), await hmacHex(c.env.PEPPER, adminCode), guestCode, now(), typeof src === 'string' && /^\/[a-z0-9/-]{0,80} ← [a-z0-9.-]{1,60}$/.test(src) ? src : null,
          cleanName(venue, 80) || null, typeof tz === 'string' && tzOk(tz) ? tz : null, who === 'planner' || who === 'venue' ? who : 'couple', ll?.lat ?? null, ll?.lon ?? null).run();
      if (who === 'planner' || who === 'venue') // a pro lead: emailed to the operator
        try { await operator(c.env, `New ${who} signup`, `${n} · wedding ${date}${venue ? ' · ' + cleanName(venue, 80) : ''}\n${email.trim()}\nEvent ${id}\n\n`
          + `Unlock (first wedding free; only after checking they're a real pro, then email them):\nnpx wrangler d1 execute toastroll --remote --command "${unlockSql(id)}"\n`
          + `Check it says changes: 1. 0 means they already paid: no refund (Stripe keeps its fee), that paid wedding is their first one.\n\n`
          + `Decline, or a second wedding (removes the free-offer banner):\nnpx wrangler d1 execute toastroll --remote --command "UPDATE events SET who='couple' WHERE id='${id}'"`); }
        catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
      const sent = await sendEmail(c.env, email, 'Your Toast Roll admin code', `Your admin code for ${n} is:\n\n${fmtAdmin(adminCode)}\n\nKeep it safe: it's the only key to your event.`);
      return json({ admin_code: adminCode, guest_code: guestCode, email_sent: sent }, 201);
    } catch (e) { if (i >= 4 || !String(e).includes('UNIQUE')) throw e; }
  }
});

async function signInLink(env: Env, email: string, ev: { id: string; names: string }) {
  const token = randId(32);
  await env.DB.prepare('INSERT INTO recovery_tokens (token_hash, event_id, expires_at) VALUES (?,?,?)').bind(await sha256(token), ev.id, now() + 3600).run();
  await sendEmail(env, email, 'Your Toast Roll sign-in link', `Open this link within 1 hour to get a new admin code for ${ev.names}:\n\n${env.APP_URL}/admin/recover?token=${token}\n\nIf you didn't ask for this, ignore this email. Nothing changes until the link is used.`);
}

// one SELECT per email column, so each uses its own case-insensitive index (migrations/0029); with OR the planner scanned the table
const LIVE_EV = 'deleted_at IS NULL AND deleting_at IS NULL AND blocked_at IS NULL';
export const RECOVER_SQL = `SELECT id, names FROM events INDEXED BY events_email_nc WHERE email = ?1 COLLATE NOCASE AND ${LIVE_EV}
  UNION SELECT id, names FROM events INDEXED BY events_prev_email_nc WHERE prev_email = ?1 COLLATE NOCASE AND prev_email IS NOT NULL AND email_changed_at > ?2 AND ${LIVE_EV}`;
on('POST', '/api/recover', async c => {
  const email = String(c.body.email || '').trim();
  if (validEmail(email)) {
    await hourly(c.env, 'recover:' + email.toLowerCase(), 3);
    const { results } = await c.env.DB.prepare(RECOVER_SQL).bind(email, now() - 30 * DAY).all<{ id: string; names: string }>();
    for (const ev of results) await signInLink(c.env, email, ev);
  }
  return json({ ok: true }, 202);
});

on('POST', '/api/recover/confirm', async c => {
  const hash = await sha256(String(c.body.token || ''));
  const t = await c.env.DB.prepare("UPDATE recovery_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>? AND event_id NOT LIKE 'member:%' RETURNING event_id") // member links: /api/org/recover/confirm
    .bind(now(), hash, now()).first<{ event_id: string }>();
  if (!t) fail(410, 'link_expired', 'This link has expired. Request a new one.');
  const code = genCode(12);
  await c.env.DB.batch([ // one write: a new code never leaves the old assistants connected. The private link (mcp_hash) stays.
    c.env.DB.prepare('UPDATE events SET admin_code_hash=? WHERE id=?').bind(await hmacHex(c.env.PEPPER, code), t!.event_id),
    revokeStmt(c.env, { eventId: t!.event_id })!,
  ]);
  return json({ admin_code: code });
});

// ---- admin ----
// Uptime monitor target: proves the Worker runs and D1 answers (the home page is static and stays up without either).
const health = async (c: Ctx) => { await c.env.DB.prepare('SELECT 1').first(); return json({ ok: true }); };
on('GET', '/api/health', health);
on('HEAD', '/api/health', health);
on('GET', '/api/event', async c => json(await evView(c, await adminOrMember(c, 'event'))));

on('PATCH', '/api/event', async c => {
  const ev = await adminOrMember(c, 'event'), b = c.body, sets: string[] = [], vals: unknown[] = [];
  if (c.member && Object.keys(b).some(k => k !== 'hub' && k !== 'hub_published')) fail(403, 'members_cannot', 'You can only change the guest page here. Ask the couple for the rest.');
  if ('names' in b) { const n = cleanName(b.names, 80); if (!n) fail(400, 'names', 'Enter the couple’s names.'); sets.push('names=?'); vals.push(n); }
  if ('guests_can_view' in b) { sets.push('guests_can_view=?'); vals.push(b.guests_can_view ? 1 : 0); }
  if ('org_album' in b) { if (!ev.org_id) fail(409, 'no_org', "This wedding isn't planned by a business."); sets.push('org_album=?'); vals.push(b.org_album ? 1 : 0); }
  if ('poses_on' in b) { sets.push('poses_on=?'); vals.push(b.poses_on ? 1 : 0); }
  if ('jev_on' in b) { if (b.jev_on && (ev.plan !== 'full' || !c.env.TYPESAFE_API_KEY)) fail(402, 'needs_full', 'Sorting by picture needs the Full wedding plan.'); sets.push('jev_on=?'); vals.push(b.jev_on ? 1 : 0); if (b.jev_on && !ev.jev_on) { sets.push('jev_on_at=?'); vals.push(now()); } }
  if ('cast' in b) { if (!isCast(b.cast)) fail(400, 'cast', 'Pick your characters from the choices shown.'); sets.push('cast_json=?'); vals.push(JSON.stringify(b.cast)); }
  if ('poses' in b) { sets.push('poses_json=?'); vals.push(cleanPoses(b.poses)); }
  // merged over what is stored: an editor sends only the fields it changed, so a planner's edit in another tab survives ('' clears one)
  if ('hub' in b) { const was = (() => { try { return JSON.parse(ev.hub_json || '{}'); } catch { return {}; } })(); const h = cleanHub(b.hub && typeof b.hub === 'object' && !Array.isArray(b.hub) ? { ...was, ...b.hub } : b.hub); sets.push('hub_json=?'); vals.push(h); ev.hub_json = h; }
  if ('hub_published' in b) {
    if (b.hub_published && !await hubHasContent(c.env.DB, ev)) fail(400, 'hub_empty', 'Add something for guests first: tick a plan item, add your venue or fill in a section.');
    sets.push('hub_published_at=?'); vals.push(b.hub_published ? ev.hub_published_at ?? now() : null);
  }
  if ('date' in b) {
    if (!validDate(b.date)) fail(400, 'date', 'Pick a wedding date within the next 2 years.');
    sets.push('date=?'); vals.push(b.date);
    if (ev.paid_at) {
      // only while open, only later, capped
      if (stateOf(ev) === 'expired') fail(409, 'expired', "The album has closed, so the date can't change now.");
      const next = Math.min(expiryFor(ev.paid_at, b.date), ev.paid_at + 3 * 365 * DAY);
      if (next > (ev.expires_at ?? 0)) { sets.push('expires_at=?'); vals.push(next); }
    }
  }
  // a new date carries the timeline along, keeping each moment's day offset (a welcome dinner stays the night before)
  const days = 'date' in b && ev.date ? Math.round((Date.parse(b.date) - Date.parse(ev.date)) / 86_400_000) : 0;
  if (sets.length) await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE events SET ${sets.join(',')} WHERE id=?`).bind(...vals, ev.id),
    ...(days ? [c.env.DB.prepare("UPDATE moments SET day = date(day, ?) WHERE event_id=?").bind(`${days > 0 ? '+' : ''}${days} days`, ev.id)] : []),
  ]);
  return json(await evView(c, (await c.env.DB.prepare('SELECT * FROM events WHERE id=?').bind(ev.id).first<Event>())!));
});

on('PATCH', '/api/event/email', async c => {
  const ev = await admin(c), email = String(c.body.email || '').trim();
  if (!validEmail(email)) fail(400, 'email', 'Enter an email we can send your code to.');
  await hourly(c.env, 'email-change:' + ev.id, 3);
  const code = bearer(c.req);
  await c.env.DB.prepare('UPDATE events SET prev_email=email, email=?1, email_changed_at=?2, email_verified_at=CASE WHEN lower(email)=lower(?1) THEN email_verified_at END WHERE id=?3').bind(email, now(), ev.id).run();
  const sent = await sendEmail(c.env, email, 'Your Toast Roll admin code', `Your admin code for ${ev.names} is:\n\n${fmtAdmin(code)}`);
  if (ev.email.toLowerCase() !== email.toLowerCase())
    await sendEmail(c.env, ev.email, 'Your Toast Roll email was changed', `The email for ${ev.names} was changed to ${email.replace(/^(.).*@/, '$1•••@')}.\n\nNot you? Use "Forgot your code?" with this address within 30 days to take your event back.`);
  return json({ email, email_sent: sent });
});

on('GET', '/api/event/seating', async c => json(JSON.parse((await adminOrMember(c, 'day')).seating_json || 'null')));
on('PUT', '/api/event/seating', async c => {
  const ev = await adminOrMember(c, 'day'), s = JSON.stringify(c.body);
  if (s.length > 256 * 1024) fail(413, 'plan_too_large', 'Your seating plan is too large to save. Remove some notes and try again.');
  const ifMatch = c.req.headers.get('if-match');
  // the app: no version check, but the plan it replaces is kept, so an assistant's change it overwrites can be restored
  if (ifMatch === null) { await c.env.DB.prepare('UPDATE events SET seating_prev=seating_json, seating_json=? WHERE id=?').bind(s, ev.id).run(); return json({ ok: true }); }
  // AI connector: save only if nobody saved since the model read the plan, and keep the old plan to restore
  const prev = ev.seating_json ?? null, changed = () => fail(409, 'seating_changed', 'The seating plan changed since you read it. Call get_seating again and redo the change.');
  if (ifMatch !== await rev(prev)) changed();
  const r = await c.env.DB.prepare('UPDATE events SET seating_prev=seating_json, seating_json=? WHERE id=? AND seating_json IS ?').bind(s, ev.id, prev).run();
  if (!r.meta.changes) changed();
  return json({ ok: true });
});

on('POST', '/api/event/guest-code', async c => {
  const ev = await admin(c);
  for (let i = 0; ; i++) {
    const code = genCode(8);
    try { await c.env.DB.prepare('UPDATE events SET guest_code=? WHERE id=?').bind(code, ev.id).run(); return json({ guest_code: code }); }
    catch (e) { if (i >= 4) throw e; }
  }
});

on('POST', '/api/checkout', async c => {
  const ev = await admin(c);
  const plan = c.body.plan === 'full' ? 'full' : 'photos';
  return json({ url: await createCheckout(c.env, ev, plan) });
});
on('POST', '/api/checkout/confirm', async c => {
  const ev = await admin(c);
  if (ev.paid_at && ev.plan !== 'photos') return json(summary(ev)); // a paid 'photos' event may be confirming an upgrade; unlock is idempotent
  await unlock(c.env, ev, await retrieveSession(c.env, String(c.body.session_id || '')));
  return json(summary((await c.env.DB.prepare('SELECT * FROM events WHERE id=?').bind(ev.id).first<Event>())!));
});

on('DELETE', '/api/event', async c => {
  const ev = await admin(c);
  if (c.body.confirm !== 'DELETE') fail(400, 'confirm', 'Type DELETE to confirm.');
  await c.env.DB.batch([ // connected assistants stop at once; restoring the wedding does not reconnect them
    c.env.DB.prepare('UPDATE events SET delete_requested_at=? WHERE id=? AND delete_requested_at IS NULL').bind(now(), ev.id),
    revokeStmt(c.env, { eventId: ev.id })!,
  ]);
  const msg = `Your album for ${ev.names} will be deleted in 7 days. Until then you can restore it by signing in with your admin code.`;
  await sendEmail(c.env, ev.email, 'Your Toast Roll event will be deleted', msg);
  if (ev.prev_email && ev.email_changed_at && ev.email_changed_at > now() - 30 * DAY) await sendEmail(c.env, ev.prev_email, 'A Toast Roll event will be deleted', msg);
  return json({ ok: true });
});
on('POST', '/api/event/restore', async c => {
  const ev = await admin(c);
  await c.env.DB.prepare('UPDATE events SET delete_requested_at=NULL WHERE id=?').bind(ev.id).run();
  return json({ ok: true });
});

// ---- photos (admin + guest lists) ----
// by: null = everyone, '' = no name, else a name (case- and space-insensitive). Only the admin list filters.
// ponytail: filter + GROUP BY scan the event's rows (no index on the name); add photos(event_id, uploader_key, id) if events pass ~50k photos
const BY = "lower(trim(coalesce(uploader_name,'')))";
// kind narrows only the items (media: photos and videos, notes: voice notes); total, notes and people stay whole for Download all, Home and From
export async function listPhotos(env: Env, ev: Event, cursor: string | null, includeHidden: boolean, by: string | null = null, replay = false, kind: string | null = null) {
  const where = `event_id=?1 ${includeHidden ? '' : "AND hidden_at IS NULL AND content_type NOT LIKE 'audio/%'"}`; // voice notes are the couple's only
  const key = by === null ? null : by.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);
  const only = kind === 'media' ? "AND content_type NOT LIKE 'audio/%'" : kind === 'notes' ? "AND content_type LIKE 'audio/%'" : '';
  const { results } = await env.DB.prepare(`SELECT * FROM photos WHERE ${where} ${only} AND (?2 IS NULL OR id < ?2) AND (?3 IS NULL OR ${BY} = ?3) ORDER BY id DESC LIMIT 61`)
    .bind(ev.id, cursor, key).all<any>();
  const page = results.slice(0, 60);
  const rp0 = replay ? await replayOf(env, ev) : null, rp = rp0?.groups[0]?.key === 'day' ? null : rp0; // download: each item's moment folder (none without a plan)
  const items = await Promise.all(page.map(async p => {
    const ext = p.r2_key.split('.').pop();
    const name = `${p.uploader_name || 'guest'}-${p.id.slice(-6)}.${ext}`;
    return {
      id: p.id, by: p.uploader_name, type: p.content_type, size: p.size, created_at: p.created_at, hidden: !!p.hidden_at, name,
      url: await mediaUrl(env, p.r2_key, p.content_type, name),
      thumb: p.thumb_key ? await mediaUrl(env, p.thumb_key, 'image/jpeg', name.replace(/\.\w+$/, '.jpg')) : null,
      ...(rp && (() => { const g = rp.groups.find(x => x.key === rp.at.get(p.id)?.key); return { taken_at: p.taken_at, group_no: g?.no ?? null, group_title: g?.title ?? null }; })()),
    };
  }));
  const first = !cursor && key === null;
  const tot = first ? await env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(content_type LIKE 'audio/%'), 0) notes FROM photos WHERE ${where}`).bind(ev.id).first<{ n: number; notes: number }>() : null;
  const total = tot?.n, notes = tot ? tot.notes : undefined; // notes: the Home Voice notes card
  const people = !cursor && includeHidden ? (await env.DB.prepare(`SELECT MIN(uploader_name) name, ${BY} k, COUNT(*) n FROM photos WHERE ${where} GROUP BY k ORDER BY k = '', n DESC, k LIMIT 300`)
    .bind(ev.id).all<{ name: string | null; k: string; n: number }>()).results.map(r => ({ name: r.k ? r.name : null, key: r.k, n: r.n })) : undefined;
  return { items, next: results.length > 60 ? page[59].id : null, total, notes, people };
}
on('GET', '/api/photos', async c => {
  const q = new URL(c.req.url).searchParams, ev = await admin(c);
  return json(await listPhotos(c.env, ev, q.get('cursor'), true, q.get('by'), q.get('replay') === '1' && ev.plan === 'full', q.get('kind')));
});

// the business's read-only view, only while the couple shares it: what guests see (no hidden photos, no voice notes)
on('GET', '/api/event/album', async c => {
  const ev = await adminOrMember(c, 'album');
  return json(await listPhotos(c.env, ev, new URL(c.req.url).searchParams.get('cursor'), false));
});

// ---- Replay: the day's media under its moments ----
async function replayOf(env: Env, ev: Event) {
  const [m, p] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM moments WHERE event_id=?').bind(ev.id),
    env.DB.prepare('SELECT id, content_type, size, taken_at, taken_src, created_at, moment_id, jev_junk, jev_moment, uploader_name, r2_key, thumb_key FROM photos WHERE event_id=? AND hidden_at IS NULL').bind(ev.id),
  ]);
  const items = p.results as (RItem & { size: number; uploader_name: string | null; r2_key: string; thumb_key: string | null })[];
  return { ...assign(m.results as any, ev.tz, items), items };
}
const full = (ev: Event) => { if (ev.plan !== 'full') fail(402, 'needs_full', 'Replay needs the Full wedding plan.'); return ev; };
on('GET', '/api/event/replay', async c => {
  const ev = full(await admin(c)), r = await replayOf(c.env, ev);
  return json({ tz_missing: r.tz_missing, jev: !!ev.jev_on && !!c.env.TYPESAFE_API_KEY, groups: r.groups,
    backfill: r.items.filter(i => i.taken_src === null).slice(0, 5000).map(i => i.id) }); // never asked: uploaded before Replay
});
on('GET', '/api/event/replay/:key', async c => {
  const ev = full(await admin(c)), r = await replayOf(c.env, ev), key = c.params[0];
  const offset = Math.max(0, Number(new URL(c.req.url).searchParams.get('offset')) || 0);
  const all = r.items.filter(i => r.at.get(i.id)!.key === key).sort(inOrder), page = all.slice(offset, offset + 60);
  const items = await Promise.all(page.map(async p => {
    const name = `${p.uploader_name || 'guest'}-${p.id.slice(-6)}.${p.r2_key.split('.').pop()}`;
    return { id: p.id, kind: kindOf(p.content_type), uploader_name: p.uploader_name, taken_at: p.taken_at, src: r.at.get(p.id)!.src,
      by: p.uploader_name, type: p.content_type, size: p.size, created_at: p.created_at, hidden: false, name,
      // c.ev: the AI connector, which never gets media links, so none are signed for it
      url: c.ev ? null : await mediaUrl(c.env, p.r2_key, p.content_type, name), thumb: p.thumb_key && !c.ev ? await mediaUrl(c.env, p.thumb_key, 'image/jpeg', name.replace(/\.\w+$/, '.jpg')) : null };
  }));
  return json({ items, next: offset + 60 < all.length ? offset + 60 : null });
});
// pin to a moment (or before/after/unsorted); null hands it back to the clock. A manual move always wins.
on('PATCH', '/api/photos/:id/moment', async c => {
  const ev = full(await admin(c)), m = c.body.moment_id;
  if (m !== null && !(typeof m === 'string' && (PINS.includes(m) || await c.env.DB.prepare('SELECT 1 FROM moments WHERE id=? AND event_id=?').bind(m, ev.id).first())))
    fail(400, 'moment', 'That moment is gone. Reload and try again.');
  await c.env.DB.prepare('UPDATE photos SET moment_id=? WHERE id=? AND event_id=?').bind(m, c.params[0], ev.id).run();
  return json({ ok: true });
});
on('PATCH', '/api/photos/:id/keep', async c => {
  const ev = full(await admin(c));
  await c.env.DB.prepare('UPDATE photos SET jev_junk=-1 WHERE id=? AND event_id=?').bind(c.params[0], ev.id).run();
  return json({ ok: true });
});
on('PATCH', '/api/photos/:id', async c => {
  const ev = await admin(c);
  await c.env.DB.prepare('UPDATE photos SET hidden_at=? WHERE id=? AND event_id=?').bind(c.body.hidden ? now() : null, c.params[0], ev.id).run();
  return json({ ok: true });
});
async function removePhoto(env: Env, eventId: string, id: string) {
  // one batch (one transaction): the files are queued and the space given back together with the row going, or none of it happens
  // bucket lock: no delete before 30 days (backend §6.3)
  const ph = 'FROM photos WHERE id=?1 AND event_id=?2', D = env.DB;
  const r = await D.batch([
    D.prepare(`INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) SELECT r2_key, created_at + 31 * 86400 ${ph}`).bind(id, eventId),
    D.prepare(`INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) SELECT thumb_key, created_at + 31 * 86400 ${ph} AND thumb_key IS NOT NULL`).bind(id, eventId),
    D.prepare(`UPDATE events SET bytes_reserved = MAX(0, bytes_reserved - COALESCE((SELECT size ${ph}), 0)) WHERE id=?2`).bind(id, eventId),
    D.prepare(`DELETE ${ph}`).bind(id, eventId),
  ]);
  return r[3].meta.changes > 0;
}
// Replay backfill: the couple's browser read EXIF from photos uploaded before Replay; resolve and store, once per photo
on('POST', '/api/event/replay/taken', async c => {
  const ev = await admin(c);
  if (ev.plan !== 'full') fail(402, 'needs_full', 'Replay needs the Full wedding plan.');
  const list = Array.isArray(c.body) ? c.body : fail(400, 'taken', 'Send a list.');
  if (list.length > 50) fail(400, 'taken', 'At most 50 at a time.');
  const ids = list.map((x: any) => String(x?.id ?? '')).filter(Boolean);
  if (!ids.length) return json({ ok: true, updated: 0 });
  const { results } = await c.env.DB.prepare(`SELECT id, created_at FROM photos WHERE event_id=? AND taken_src IS NULL AND id IN (${ids.map(() => '?').join(',')})`)
    .bind(ev.id, ...ids).all<{ id: string; created_at: number }>();
  const at = new Map(results.map(r => [r.id, r.created_at]));
  const ms = (await c.env.DB.prepare('SELECT day, start_min, len_min, buffer FROM moments WHERE event_id=?').bind(ev.id).all<RMoment>()).results;
  // what was stored, so the couple is told where each photo went, not only that a time was read
  let placed = 0, outside = 0, none = 0;
  const ups = list.filter((x: any) => at.has(String(x?.id))).map((x: any) => {
    const r = resolveTaken(x.taken, at.get(String(x.id))!, ev.tz, ev.date);
    if (r.taken_at === null) none++; else if (outsideDay(ms, ev.tz, r.taken_at)) outside++; else placed++;
    return c.env.DB.prepare('UPDATE photos SET taken_at=?, taken_src=? WHERE id=? AND event_id=?').bind(r.taken_at, r.taken_src, String(x.id), ev.id);
  });
  if (ups.length) await c.env.DB.batch(ups);
  return json({ ok: true, updated: ups.length, placed, outside, none });
});
on('DELETE', '/api/photos/:id', async c => { const ev = await admin(c); await removePhoto(c.env, ev.id, c.params[0]); return json({ ok: true }); });

// ---- export: built in the couple's browser; the Worker only records it ----
on('POST', '/api/event/exported', async c => {
  const ev = await admin(c);
  await c.env.DB.prepare('UPDATE events SET exported_at=? WHERE id=?').bind(now(), ev.id).run();
  return json({ ok: true });
});

// ---- guest ----
on('GET', '/api/e/:code', async c => {
  const ev = await guest(c);
  const n = await c.env.DB.prepare("SELECT COUNT(*) n FROM photos WHERE event_id=? AND hidden_at IS NULL AND content_type NOT LIKE 'audio/%'").bind(ev.id).first<{ n: number }>();
  const ms = (await c.env.DB.prepare('SELECT day, start_min, len_min FROM moments WHERE event_id=? AND buffer=0').bind(ev.id).all<{ day: string; start_min: number; len_min: number }>()).results;
  const vn = venueNow(ev.tz ?? 'UTC'), day_on = ms.length > 0 && vn >= Math.min(...ms.map(m => wall(m.day, m.start_min))) && vn < Math.max(...ms.map(m => wall(m.day, m.start_min) + m.len_min));
  return json({ names: ev.names, date: ev.date, state: stateOf(ev), guests_can_view: !!ev.guests_can_view, photo_count: ev.guests_can_view ? n?.n : null,
    poses: ev.poses_on ? JSON.parse(ev.poses_json || '[]') : null, plan_full: ev.plan === 'full', day_on, jev: jevReady(c.env, ev), ...await brandOf(c.env, ev),
    // the couple can preview their guest page before publishing; no-store so Unpublish hides it at once
    ...(ev.hub_published_at || (new URL(c.req.url).searchParams.has('preview') && await isCouple(c, ev)) ? { hub: await guestHub(c.env.DB, ev) } : {}) }, 200, { 'cache-control': 'no-store' });
});
on('GET', '/api/e/:code/photos', async c => {
  const ev = await guest(c);
  if (!ev.guests_can_view || stateOf(ev) === 'unpaid') return json({ items: [], next: null });
  return json(await listPhotos(c.env, ev, new URL(c.req.url).searchParams.get('cursor'), false));
});

on('POST', '/api/e/:code/upload-url', async c => {
  const ev = await guest(c);
  if (stateOf(ev) !== 'open') fail(409, 'closed', 'This album is closed to new photos.');
  const { success } = await c.env.RL_UPLOAD.limit({ key: ipKey(c.req) });
  if (!success) fail(429, 'too_many', 'Too many uploads at once. Wait a minute and try again.');
  const { name = '', type = '', size, thumb_size, id: reuse, taken } = c.body;
  const takenJson = taken && typeof taken === 'object' ? JSON.stringify(taken) : null; // resolved (and distrusted) in adopt()
  const ft = fileType(String(name), String(type));
  if (!ft) fail(415, 'type', 'Not a photo or video');
  if (!Number.isInteger(size) || size <= 0) fail(400, 'size', 'Not a photo or video');
  if (ft!.audio && ev.plan !== 'full') fail(415, 'type', 'Not a photo or video');
  if (ft!.audio && size > MAX_AUDIO) fail(413, 'too_big', 'Voice note over 5 MB');
  if (!ft!.video && !ft!.audio && size > MAX_IMAGE) fail(413, 'too_big', 'Photo over 50 MB');
  if (ft!.video && size > MAX_VIDEO) fail(413, 'too_big', 'Video over 1 GB');
  const thumbSize = !ft!.video && !ft!.audio && Number.isInteger(thumb_size) && thumb_size > 0 && thumb_size <= MAX_THUMB ? thumb_size : 0;

  let p = reuse ? await c.env.DB.prepare('SELECT * FROM pending_uploads WHERE id=? AND event_id=?').bind(String(reuse), ev.id).first<any>() : null;
  let undo: string | undefined;
  if (!p) {
    // counted per address, not per wedding, so one phone can't lock the other guests out (shared venue wifi still gets 10,000 an hour);
    // what a crowd of addresses could store is bounded by the unconfirmed-bytes check below
    await hourly(c.env, 'uploads:' + ev.id + ':' + ipKey(c.req), 10_000);
    // bytes one address may claim per half hour, so one phone (or a script with the guest code) can't fill the wedding's waiting room below
    try { await hourly(c.env, 'ubytes:' + ev.id + ':' + ipKey(c.req), 10e9, 1800, size); }
    catch (e) { if (e instanceof HttpError) fail(429, 'too_many', 'Too many uploads at once. Wait a while and try again.'); throw e; }
    // only a check: the space is counted when the file arrives (adopt), so sizes a phone merely claims never fill the album
    if (!await c.env.DB.prepare('SELECT 1 FROM events WHERE id=?2 AND bytes_reserved + ?1 <= ?3').bind(size, ev.id, QUOTA).first()) fail(413, 'quota_reached', 'This album is full. Ask the couple.');
    // but claims never confirmed can't pile up past one album's worth in half an hour (files sent and never finished)
    const waiting = await c.env.DB.prepare('SELECT COALESCE(SUM(size), 0) n FROM pending_uploads WHERE created_at > ?1 AND event_id = ?2').bind(now() - 1800, ev.id).first<{ n: number }>();
    if (waiting!.n + size > QUOTA) fail(429, 'too_many', 'Too many uploads at once. Wait a while and try again.');
    const id = photoId(); undo = randId(26);
    p = { id, r2_key: `events/${ev.id}/${id}.${ft!.ext}`, thumb_key: thumbSize ? `events/${ev.id}/${id}.thumb.jpg` : null, content_type: ft!.mime, size, created_at: now() };
    await c.env.DB.prepare('INSERT INTO pending_uploads (id, event_id, r2_key, thumb_key, content_type, size, created_at, undo_hash, taken_json) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(p.id, ev.id, p.r2_key, p.thumb_key, p.content_type, p.size, p.created_at, await hmacHex(c.env.PEPPER, undo), takenJson && takenJson.length <= 200 ? takenJson : null).run();
  } else if (p.size !== size) fail(400, 'size', 'That file changed. Choose it again.');
  const meta = { 'x-amz-meta-event-id': ev.id, 'x-amz-meta-created-at': String(p.created_at) };
  const headers = { 'content-type': p.content_type, ...meta };
  return json({
    id: p.id, undo_secret: undo, headers,
    put_url: await presign(c.env, 'PUT', p.r2_key, { ttl: 3600, headers: { ...headers, 'content-length': String(p.size) } }),
    thumb_put_url: p.thumb_key && thumbSize ? await presign(c.env, 'PUT', p.thumb_key, { ttl: 3600, headers: { 'content-type': 'image/jpeg', ...meta, 'content-length': String(thumbSize) } }) : null,
  });
});

// shared by upload-complete and orphan adoption (backend §6.3): guarded insert in one batch
export async function adopt(env: Env, p: any, uploader: string | null) {
  const head = await r2(env, 'HEAD', p.r2_key);
  if (head.status === 404) return 'missing' as const;
  if (!head.ok) throw new Error('r2 head ' + head.status);
  const size = Number(head.headers.get('content-length')), type = head.headers.get('content-type');
  const thumb = p.thumb_key && (await r2(env, 'HEAD', p.thumb_key)).ok ? p.thumb_key : null;
  const nb = p.created_at + 31 * DAY;
  if (size !== p.size || type !== p.content_type) {
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO pending_deletes VALUES (?,?)').bind(p.r2_key, nb),
      env.DB.prepare('DELETE FROM pending_uploads WHERE id=?').bind(p.id),
    ]);
    return 'invalid' as const;
  }
  const id = photoId(), t = now();
  // no taken_json: an upload started before Replay shipped, left NULL so the couple's backfill can still read it
  let taken: { taken_at: number | null; taken_src: string | null } = { taken_at: null, taken_src: null };
  if (p.taken_json) {
    const ev = await env.DB.prepare('SELECT tz, date FROM events WHERE id=?').bind(p.event_id).first<{ tz: string | null; date: string }>();
    let raw: unknown = null; try { raw = JSON.parse(p.taken_json); } catch {}
    taken = ev ? resolveTaken(raw, t, ev.tz, ev.date) : { taken_at: null, taken_src: 'none' };
  }
  const [ins] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO photos (id, event_id, r2_key, thumb_key, uploader_name, content_type, size, etag, created_at, undo_hash, taken_at, taken_src)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12 WHERE EXISTS (SELECT 1 FROM events WHERE id=?2 AND paid_at IS NOT NULL AND bytes_reserved + ?7 <= ?13)
        AND EXISTS (SELECT 1 FROM pending_uploads WHERE id=?14)`) // a retry racing the first call finds the row gone and adds nothing
      .bind(id, p.event_id, p.r2_key, thumb, uploader || null, p.content_type, size, head.headers.get('etag'), t, p.undo_hash, taken.taken_at, taken.taken_src, QUOTA, p.id),
    // same guards as the insert: the space is checked where it is counted, so uploads finishing together can't pass the quota
    env.DB.prepare('UPDATE events SET first_photo_at = COALESCE(first_photo_at, ?1), bytes_reserved = bytes_reserved + ?3 WHERE id=?2 AND paid_at IS NOT NULL AND bytes_reserved + ?3 <= ?4 AND EXISTS (SELECT 1 FROM pending_uploads WHERE id=?5)').bind(t, p.event_id, size, QUOTA, p.id),
    env.DB.prepare('DELETE FROM pending_uploads WHERE id=?').bind(p.id),
  ]);
  if (!ins.meta.changes) {
    // the other call adopted it first: same answer, and its file must not be queued for deletion
    const done = await env.DB.prepare('SELECT id FROM photos WHERE event_id=? AND r2_key=?').bind(p.event_id, p.r2_key).first<{ id: string }>();
    if (done) return { photo_id: done.id };
    await env.DB.batch([...[p.r2_key, thumb].filter(Boolean).map(k => env.DB.prepare('INSERT OR IGNORE INTO pending_deletes VALUES (?,?)').bind(k, nb)),
      env.DB.prepare('DELETE FROM pending_uploads WHERE id=?').bind(p.id)]); // refused for good: the nightly job must not retry it
    const paid = await env.DB.prepare('SELECT 1 FROM events WHERE id=? AND paid_at IS NOT NULL').bind(p.event_id).first();
    return paid ? 'full' as const : 'closed' as const;
  }
  return { photo_id: id };
}

on('POST', '/api/e/:code/upload-complete', async c => {
  const ev = await guest(c);
  const p = await c.env.DB.prepare('SELECT * FROM pending_uploads WHERE id=? AND event_id=?').bind(String(c.body.id), ev.id).first<any>();
  if (!p) {
    const done = await c.env.DB.prepare("SELECT id FROM photos WHERE event_id=? AND r2_key LIKE ?").bind(ev.id, `events/${ev.id}/${String(c.body.id)}.%`).first<any>();
    if (done) return json({ photo_id: done.id, on_screen: onScreen(ev) }); // retried after a lost response
    fail(404, 'unknown_upload', "That upload wasn't found. Choose the photo again.");
  }
  if (p.created_at < now() - 3 * 3600) fail(410, 'upload_expired', 'This upload took too long. Choose the photo again.');
  const r = await adopt(c.env, p, cleanName(c.body.uploader_name) || null);
  if (r === 'missing') fail(409, 'not_uploaded', 'Upload not finished yet.');
  if (r === 'invalid') fail(422, 'invalid', "That file didn't upload correctly. Choose it again.");
  if (r === 'closed') fail(409, 'closed', 'This album is closed to new photos.');
  if (r === 'full') fail(413, 'quota_reached', 'This album is full. Ask the couple.');
  if (jevReady(c.env, ev)) c.waitUntil?.(judgePhoto(c.env, ev, (r as { photo_id: string }).photo_id)); // after the reply: never slows or fails the upload
  return json({ ...(r as { photo_id: string }), on_screen: onScreen(ev) });
});

on('DELETE', '/api/e/:code/photos/:id', async c => {
  const ev = await guest(c);
  const secret = c.req.headers.get('x-undo-secret') || '';
  const p = await c.env.DB.prepare('SELECT undo_hash, created_at FROM photos WHERE id=? AND event_id=?').bind(c.params[1], ev.id).first<any>();
  if (!p || !p.undo_hash || p.created_at < now() - 1800 || !safeEqual(p.undo_hash, await hmacHex(c.env.PEPPER, secret))) {
    await failedCode(c);
    fail(403, 'undo_expired', 'This photo can no longer be undone. Ask the couple to remove it.');
  }
  await removePhoto(c.env, ev.id, c.params[1]);
  return json({ ok: true });
});

on('POST', '/api/e/:code/reports', async c => {
  const ev = await guest(c);
  const reason = ['inappropriate', 'me_or_my_child', 'other'].includes(c.body.reason) ? c.body.reason : fail(400, 'reason', 'Choose a reason.');
  await hourly(c.env, 'report:' + ipKey(c.req), 10);
  const photoId_ = String(c.body.photo_id || '');
  if (!await c.env.DB.prepare('SELECT 1 FROM photos WHERE id=? AND event_id=?').bind(photoId_, ev.id).first()) fail(404, 'not_found', 'That photo is gone.');
  const first = !(await c.env.DB.prepare('SELECT 1 FROM reports WHERE photo_id=?').bind(photoId_).first());
  await c.env.DB.prepare('INSERT INTO reports (id, photo_id, event_id, reason, email, created_at) VALUES (?,?,?,?,?,?)')
    .bind(randId(16), photoId_, ev.id, reason, validEmail(c.body.email) ? c.body.email : null, now()).run();
  if (first) await operator(c.env, 'Photo reported', `Photo ${photoId_} in event ${ev.id}: ${reason}. Hide it now: npx wrangler d1 execute toastroll --remote --command "UPDATE photos SET hidden_at=unixepoch() WHERE id='${photoId_}'"`);
  return json({ ok: true });
});

// ---- live slideshow on a venue screen ----
const SHOW = new RegExp(`^[${ALPHA}]{20}$`), SHOW_VIDEO_MAX = 100e6;
// a screen polled in the last 2 minutes: the guest's thank-you says "look up"
const onScreen = (ev: Event) => !!ev.show_token && (ev.show_seen_at ?? 0) > now() - 120;
on('POST', '/api/event/show', async c => {
  const ev = await admin(c);
  if (stateOf(ev) !== 'open') fail(409, 'closed', 'The slideshow opens once your album is paid.');
  if (ev.show_token) return json({ show_token: ev.show_token });
  const token = genCode(20);
  await c.env.DB.prepare('UPDATE events SET show_token=? WHERE id=?').bind(token, ev.id).run();
  return json({ show_token: token });
});
on('DELETE', '/api/event/show', async c => {
  const ev = await admin(c);
  await c.env.DB.prepare('UPDATE events SET show_token=NULL, show_seen_at=NULL WHERE id=?').bind(ev.id).run();
  return json({ ok: true });
});
on('GET', '/api/show/:token', async c => {
  const token = c.params[0], DB = c.env.DB;
  const ev = SHOW.test(token) ? await DB.prepare('SELECT * FROM events WHERE show_token=?').bind(token).first<Event>() : null;
  const st = ev && stateOf(ev);
  if (!ev || ev.is_template || st === 'deleted' || st === 'delete_requested') { await failedCode(c); fail(404, 'show_off', 'This slideshow was turned off. Ask the couple for the new link.'); }
  await hourly(c.env, 'show:' + token, 1000); // about 4 screens polling every 15 s
  if (st !== 'open') fail(409, 'closed', 'This album is closed to new photos.');
  const t = now();
  if ((ev!.show_seen_at ?? 0) < t - 60) await DB.prepare('UPDATE events SET show_seen_at=? WHERE id=?').bind(t, ev!.id).run();
  // ponytail: newest 200 only; page through older ones if couples ask for the whole album on the loop
  const { results } = await DB.prepare(`SELECT id, uploader_name, content_type, size, r2_key, thumb_key FROM photos WHERE event_id=? AND hidden_at IS NULL AND content_type NOT LIKE 'audio/%'
    AND (content_type NOT LIKE 'video/%' OR size <= ?) ORDER BY id DESC LIMIT 200`).bind(ev!.id, SHOW_VIDEO_MAX).all<any>();
  const n = await DB.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT NULLIF(${BY}, '')) g FROM photos WHERE event_id=? AND hidden_at IS NULL AND content_type NOT LIKE 'audio/%'`).bind(ev!.id).first<{ n: number; g: number }>();
  // same URL for 6 hours (signed at the block start, valid 12 h) so the browser caches each photo once
  const at = block(), cache = 'private, max-age=21600', ttl = 12 * 3600;
  const items = await Promise.all(results.map(async p => {
    const name = `${p.id.slice(-6)}.${p.r2_key.split('.').pop()}`;
    return {
      id: p.id, by: p.uploader_name, type: p.content_type, size: p.size,
      url: await mediaUrl(c.env, p.r2_key, p.content_type, name, 'inline', ttl, at, cache),
      thumb: p.thumb_key ? await mediaUrl(c.env, p.thumb_key, 'image/jpeg', name.replace(/\.\w+$/, '.jpg'), 'inline', ttl, at, cache) : null,
    };
  }));
  return json({ names: ev!.names, date: ev!.date, guest_code: ev!.guest_code, total: n?.n ?? 0, guests: n?.g ?? 0, items });
});

// ---- AI assistant connector: create and rotate are the same call ----
on('POST', '/api/event/connector', async c => {
  const ev = await admin(c);
  if (ev.plan !== 'full') fail(402, 'needs_full', 'Connecting an AI assistant needs the Full wedding plan.');
  const token = genCode(24);
  await c.env.DB.prepare('UPDATE events SET mcp_hash=?, mcp_used_at=NULL WHERE id=?').bind(await hmacHex(c.env.PEPPER, token), ev.id).run();
  return json({ url: c.env.APP_URL + '/mcp/' + token }); // shown once; only the hash is kept
});
on('DELETE', '/api/event/connector', async c => {
  const ev = await admin(c);
  await c.env.DB.prepare('UPDATE events SET mcp_hash=NULL, mcp_used_at=NULL WHERE id=?').bind(ev.id).run();
  return json({ ok: true });
});

// ---- OAuth consent ----
const BAD_LINK = 'This connection link is not valid. Go back to your assistant and try connecting again.';
// The consent page posts the authorize parameters back; every authorize check runs again here. requested_scope is the scope the client asked for.
const authQuery = (b: any) => {
  const q = new URLSearchParams({ response_type: 'code' });
  for (const [k, from] of [['client_id', 'client_id'], ['redirect_uri', 'redirect_uri'], ['state', 'state'], ['code_challenge', 'code_challenge'],
    ['code_challenge_method', 'code_challenge_method'], ['resource', 'resource'], ['scope', 'requested_scope']] as const)
    if (typeof b[from] === 'string') q.set(k, b[from]);
  return q;
};
// Who is asking, for the consent page: a known client and one of its exact redirect URIs.
on('GET', '/api/oauth/client', async c => {
  const q = new URL(c.req.url).searchParams, id = q.get('client_id'), uri = q.get('redirect_uri');
  const client = id ? await getClient(c.env, id) : null;
  if (!client || !uri || !client.redirect_uris.includes(uri)) fail(400, 'bad_client', BAD_LINK);
  return json({ name: client!.name, redirect_host: new URL(uri!).host });
});
on('POST', '/api/oauth/approve', async c => {
  const b = c.body, r = await checkAuthorize(c.env, authQuery(b));
  if (!r.ok) fail(400, 'bad_request', BAD_LINK);
  const { p, scope: asked } = r as Extract<typeof r, { ok: true }>;
  if (b.deny === true) return json({ redirect: back(p.redirect_uri, { error: 'access_denied', error_description: 'The couple did not allow access.' }, p.state) });
  const chosen = typeof b.scope === 'string' ? parseScope(b.scope) : null;
  if (!chosen || (chosen === 'wedding:write' && asked !== 'wedding:write')) fail(400, 'bad_scope', 'Choose read only or read and change.');
  const failKey = 'oauthfail:' + ipKey(c.req);
  await hourlyFull(c.env, failKey, 10); // 10 wrong codes this hour: no more tries, even with the right code
  let ev: Event;
  try { ev = await admin(c); } // no X-Event, so a business member's code is a wrong code here
  catch (e) { if (e instanceof HttpError && e.status === 401) await hourly(c.env, failKey, 10); throw e; }
  if (ev.plan !== 'full') fail(402, 'needs_full', 'Connecting an AI assistant needs the Full wedding plan.');
  if (b.check === true) return json({ names: ev.names, date: ev.date });
  return json({ redirect: await grantAndCode(c.env, ev, p, chosen!) });
});
on('GET', '/api/event/oauth-grants', async c => {
  const ev = await admin(c);
  const { results } = await c.env.DB.prepare(`SELECT g.id, COALESCE(c.name, 'Assistant') client_name, g.scope, g.created_at, g.last_used_at FROM oauth_grants g
    LEFT JOIN oauth_clients c ON c.id=g.client_id WHERE g.event_id=? AND g.revoked_at IS NULL AND g.expires_at>? ORDER BY g.created_at DESC`).bind(ev.id, now()).all();
  return json({ grants: results });
});
on('DELETE', '/api/event/oauth-grants/:id', async c => {
  const ev = await admin(c);
  const r = await c.env.DB.prepare('UPDATE oauth_grants SET revoked_at=? WHERE id=? AND event_id=? AND revoked_at IS NULL').bind(now(), c.params[0], ev.id).run();
  if (!r.meta.changes) fail(404, 'not_found', 'That assistant is no longer connected.');
  return json({ ok: true });
});

registerDay(on);
registerDraft(on); // after registerDay: it reuses dayapi's helpers and must not be imported by it
registerBudget(on);
registerOrg(on);
registerInvites(on);
