import { type Event, type Env, HttpError, now, norm, bearer, hmacHex, safeEqual, genCode, randId, photoId, cleanName, cleanNote, json, fail, stateOf, hourly, ipKey, sendEmail, sha256, ALPHA, QUOTA, r2Put, mediaUrl } from './lib';
import { label, CUE_KEYS, SHOT_KEYS } from '../app/supplierText';
import { adminOrMember, failedCode, type Ctx } from './api';
import { memberFor, brandOf } from './org';
import { curChange, amount, sniff, realDate } from './budgetapi';
import { validCur, roleCategory } from '../app/money';
import { weatherRes } from './weather';
import { type Moment, type Moved, sortMoments, checklist, shiftPlan, venueNow, fmtTime } from './dayplan';

const MUSIC_ROLES = ['dj', 'band'], PHOTO_ROLES = ['photographer', 'videographer'];
const CUE_COLS = 'moment_id, song, artist, trigger_key, trigger_text, signal_by, link, done_at', SHOT_COLS = 'moment_id, preset_key, text, people, must, done_at';
export const ROLES = ['dj', 'band', 'photographer', 'videographer', 'caterer', 'fireworks', 'florist', 'venue', 'mc', 'coordinator', 'other'];
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const phoneOk = (p: unknown): p is string => typeof p === 'string' && /^\+?[0-9 ()-]{6,20}$/.test(p);
const TOKEN = new RegExp(`^[${ALPHA}]{20}$`); // genCode(20)
const LINK_GONE = 'This link was replaced or removed. Ask the coordinator for the new one.';
// named plans with their date; off = days from the wedding date
export const planDays = (DB: D1Database, ev: { id: string; date: string }) =>
  DB.prepare("SELECT off, date(?, off || ' days') AS day, name, playlist FROM plan_days WHERE event_id=? ORDER BY off").bind(ev.date, ev.id).all<{ off: number; day: string; name: string | null; playlist: string | null }>().then(r => r.results);
// the days a call time can be set on, sorted: the wedding day, named plans and days with items, within two weeks before to a week after
export async function liveDays(DB: D1Database, ev: { id: string; date: string }, pdays?: Awaited<ReturnType<typeof planDays>>) {
  const t0 = Date.parse(ev.date), days = new Set([ev.date, ...(pdays ?? await planDays(DB, ev)).map(d => d.day), ...(await DB.prepare('SELECT DISTINCT day FROM moments WHERE event_id=?').bind(ev.id).all<{ day: string }>()).results.map(r => r.day)]);
  return [...days].filter(d => { const off = (Date.parse(d) - t0) / 864e5; return off >= -14 && off <= 7; }).sort();
}
// call times per plan day; undefined = leave the saved ones. Returns the statements that replace them (shared with draft.ts Apply)
export const callTimes = (DB: D1Database, ev: Event, id: string, list: any) => {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 22) fail(400, 'call_times', 'Too many call times.');
  const seen = new Set<number>(), t0 = Date.parse(ev.date);
  const rows = list.map((r: any) => {
    const day = r?.day, off = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? (Date.parse(day) - t0) / 864e5 : NaN;
    if (!int(off, -14, 7) || seen.has(off)) fail(400, 'call_times', 'Pick a day from two weeks before to a week after the wedding.');
    seen.add(off);
    const a = r.arrive_min ?? null, b = r.ready_min ?? null;
    if ((a !== null && !int(a, 0, 1439)) || (b !== null && !int(b, 0, 1439)) || (a === null && b === null)) fail(400, 'call_times', 'Pick a valid time.');
    if (a !== null && b !== null && b < a) fail(400, 'call_times', "Ready by can't be before they arrive.");
    return DB.prepare('INSERT INTO call_times (supplier_id, event_id, off, arrive_min, ready_min) VALUES (?,?,?,?,?)').bind(id, ev.id, off, a, b);
  });
  return [DB.prepare('DELETE FROM call_times WHERE supplier_id=?').bind(id), ...rows];
};
const urlOk = (v: unknown) => typeof v === 'string' && v.length <= 300 && /^https?:\/\/[^\s<>"]+$/i.test(v);
// mood board photos with short-lived links (the page reloads them on every poll)
// signed from the start of the current 6-hour block for 12 hours: the same URL on every poll, so phones don't re-download
export const block = () => new Date(Math.floor(Date.now() / 216e5) * 216e5).toISOString().replace(/[-:]|\.\d{3}/g, '');
const moodList = async (env: Env, eventId: string) => Promise.all((await env.DB.prepare('SELECT id, r2_key, content_type, caption FROM mood WHERE event_id=? ORDER BY rowid').bind(eventId).all<{ id: string; r2_key: string; content_type: string; caption: string | null }>()).results
  .map(async m => ({ id: m.id, caption: m.caption, url: await mediaUrl(env, m.r2_key, m.content_type, 'mood-' + m.id.slice(-6) + '.' + m.r2_key.split('.').pop(), 'inline', 12 * 3600, block()) })));
const MOOD_MAX = 10_000_000;

// POST /api/event/day/mood, raw image body (routed before the JSON loop, like receipts)
export async function moodUpload(req: Request, env: Env): Promise<Response> {
  const ev = await adminOrMember({ req, env, body: {}, params: [] }, 'day'), DB = env.DB;
  if (ev.plan !== 'full') fail(402, 'needs_full', 'The mood board needs the Full wedding plan.');
  const tooBig = () => fail(413, 'too_big', 'Photos can be up to 10 MB.');
  if (Number(req.headers.get('content-length')) > MOOD_MAX) tooBig();
  await hourly(env, 'mood:' + ev.id, 100);
  if ((await DB.prepare('SELECT COUNT(*) n FROM mood WHERE event_id=?').bind(ev.id).first<{ n: number }>())!.n >= 30) fail(409, 'too_many_mood', 'That is 30 photos already. Remove one first.');
  const body = await req.arrayBuffer(), size = body.byteLength;
  if (size > MOOD_MAX) tooBig();
  const t = sniff(new Uint8Array(body, 0, Math.min(size, 16)));
  if (!t || t.ext === 'pdf') return fail(415, 'type', 'Add a photo: JPEG, PNG, WebP or HEIC.');
  const q = await DB.prepare('UPDATE events SET bytes_reserved = bytes_reserved + ?1 WHERE id=?2 AND bytes_reserved + ?1 <= ?3').bind(size, ev.id, QUOTA).run();
  if (!q.meta.changes) fail(413, 'quota_reached', 'Your storage is full.');
  const id = photoId(), key = `events/${ev.id}/${id}.mood.${t.ext}`, at = now();
  let ok = false;
  try { ok = (await r2Put(env, key, body, { 'content-type': t.mime, 'x-amz-meta-event-id': ev.id, 'x-amz-meta-created-at': String(at) })).ok; } catch { /* network: same as a failed PUT */ }
  if (!ok) { await DB.prepare('UPDATE events SET bytes_reserved = MAX(0, bytes_reserved - ?) WHERE id=?').bind(size, ev.id).run(); fail(502, 'r2_put', "Couldn't save that photo. Try again."); }
  try { await DB.prepare('INSERT INTO mood (id, event_id, r2_key, content_type, size, created_at) VALUES (?,?,?,?,?,?)').bind(id, ev.id, key, t.mime, size, at).run(); }
  catch (e) { // the file is stored but not recorded: give the space back and queue the file for the nightly delete
    await DB.batch([DB.prepare('UPDATE events SET bytes_reserved = MAX(0, bytes_reserved - ?) WHERE id=?').bind(size, ev.id),
      DB.prepare('INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) VALUES (?,?)').bind(key, at + 31 * 86400)]).catch(() => {});
    throw e;
  }
  return json({ id });
}

const CT_DAY = "date(?, off || ' days')"; // call_times.off as a calendar day; binds the wedding date
const notFound = () => fail(404, 'not_found', 'Not found.');
const link = (c: Ctx, token: string) => c.env.APP_URL + '/s/' + token;
const clearUndo = (c: Ctx, ev: Event) => c.env.DB.prepare('UPDATE events SET undo_json=NULL WHERE id=?').bind(ev.id).run();
export const tzOk = (tz: string) => { try { new Intl.DateTimeFormat(undefined, { timeZone: tz }); return true; } catch { return false; } };

// plan B swap needs Full, an outdoor moment and a plan B place; cur = stored row (PATCH) or defaults (POST)
function planbRule(ev: Event, o: Record<string, any>, cur: { outdoor: number; planb: string | null; planb_on: number }) {
  if (o.planb_on === 1 && ev.plan !== 'full') fail(402, 'needs_full', 'Switching to plan B needs the Full wedding plan.');
  const m = { ...cur, ...o };
  if (!m.outdoor || !m.planb) o.planb_on = 0;
}

// validate the moment fields present in b; full = all required fields must be there
function momentFields(b: any, full: boolean) {
  const o: Record<string, string | number | null> = {};
  if (full || b.day !== undefined) {
    if (!realDate(b.day)) fail(400, 'day', 'Pick a valid day.'); // Date.parse reads 2026-02-31 as 3 March; the stored text would never match that day
    o.day = b.day;
  }
  if (full || b.start_min !== undefined) {
    if (!int(b.start_min, 0, 2879)) fail(400, 'start_min', 'Pick a valid start time.');
    o.start_min = b.start_min; o.planned_min = b.start_min;
  }
  if (full && b.planned_min !== undefined) { // undo of a delete: the original plan time, so "moved by" survives
    if (!int(b.planned_min, 0, 2879)) fail(400, 'planned_min', 'Pick a valid start time.');
    o.planned_min = b.planned_min;
  }
  if (b.buffer !== undefined) { o.buffer = b.buffer ? 1 : 0; if (o.buffer) o.fixed = 0; } // a buffer is spare time, never pinned
  if (full || b.len_min !== undefined) {
    // a used-up buffer is 0. A PATCH that doesn't say whether it's a buffer is checked against the stored row in the route
    if (!int(b.len_min, b.buffer || (!full && b.buffer === undefined) ? 0 : 1, 720)) fail(400, 'len_min', 'Pick a length between 1 minute and 12 hours.');
    o.len_min = b.len_min;
  }
  if (full || b.title !== undefined) {
    const t = cleanName(b.title, 80);
    if (!t) fail(400, 'title', 'Give this item a title.');
    o.title = t;
  }
  if (b.place !== undefined) o.place = cleanName(b.place, 80) || null;
  if (b.outdoor !== undefined) o.outdoor = b.outdoor ? 1 : 0;
  if (b.planb !== undefined) {
    const t = cleanName(b.planb, 81);
    if (t.length > 80) fail(400, 'planb', 'Keep plan B to 80 characters.');
    o.planb = t || null;
  }
  if (b.planb_on !== undefined) o.planb_on = b.planb_on ? 1 : 0;
  if (b.guest !== undefined) o.guest = b.guest ? 1 : 0;
  if (b.fixed !== undefined && !o.buffer) o.fixed = b.fixed ? 1 : 0;
  if (b.handover_from !== undefined) {
    if (b.handover_from !== null && typeof b.handover_from !== 'string') fail(400, 'handover_from', 'Pick a supplier.');
    o.handover_from = b.handover_from || null;
  }
  if (o.buffer) o.handover_from = null;
  return o;
}

// a handover comes from one of this event's suppliers
async function handoverOk(c: Ctx, ev: Event, sid: unknown) {
  if (sid && !(await c.env.DB.prepare('SELECT id FROM suppliers WHERE id=? AND event_id=?').bind(sid, ev.id).first())) fail(400, 'handover_from', 'Pick a supplier.');
}

async function own(c: Ctx, ev: Event, table: 'moments' | 'suppliers' | 'cues' | 'shots' | 'rules') {
  const row = await c.env.DB.prepare(`SELECT id FROM ${table} WHERE id=? AND event_id=?`).bind(c.params[0], ev.id).first();
  return row ? c.params[0] : notFound();
}

// Tell one supplier (WhatsApp text + optional email) about a share or a schedule change.
// ctx.moments are the moved/restored moments with their new start_min; ctx.mins is the signed shift.
export async function notifySupplier(env: Env, ev: Event, s: { name: string; lang: string; email: string | null; phone: string | null; token: string }, kind: 'share' | 'shift', ctx: { moments?: (Moment & { delta: number })[] } = {}) {
  const L = label(s.lang), url = env.APP_URL + '/s/' + s.token, fill = (t: string) => t.replace('{names}', () => ev.names).replace('{link}', () => url);
  const text = kind === 'share' ? fill(L.shareMsg)
    : [fill(L.shiftMsg), ...(ctx.moments ?? []).map(m => `${fmtTime(m.start_min)} ${m.title} (${(m.delta > 0 ? '+' : '-')}${L.inMin.replace('{n}', String(Math.abs(m.delta)))})`), url].join('\n');
  const digits = (s.phone ?? '').replace(/\D/g, '');
  const wa = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : '';
  let emailed = false;
  if (s.email) {
    try { await hourly(env, 'semail:' + ev.id, 150, 86400); emailed = await sendEmail(env, s.email, fill(kind === 'share' ? L.shareSubject : L.shiftSubject), text, { url, label: L.open }, ev.email); }
    catch (e) { if (!(e instanceof HttpError)) throw e; } // daily cap hit: skip the email, WhatsApp still goes
  }
  return { wa, emailed };
}

// the shared suppliers on these moments (doing a task, or handing over), and which of the moments are theirs
async function toTell(DB: D1Database, ev: Event, ids: string[]) {
  // whole-wedding reads filtered here: an IN list of ids passes D1's 100-parameter cap once 50 items move
  const mine = new Map<string, Set<string>>(), moved = new Set(ids);
  if (!moved.size) return { sups: [] as any[], mine };
  const [links, all] = await DB.batch<any>([
    DB.prepare('SELECT t.moment_id, t.supplier_id FROM tasks t JOIN moments m ON m.id=t.moment_id WHERE m.event_id=?1 UNION SELECT id, handover_from FROM moments WHERE event_id=?1 AND handover_from IS NOT NULL').bind(ev.id), // involved, or handing over
    DB.prepare('SELECT id, name, lang, email, phone, token FROM suppliers WHERE event_id=? AND shared_at IS NOT NULL ORDER BY created_at, id').bind(ev.id),
  ]);
  for (const t of links.results) if (moved.has(t.moment_id)) (mine.get(t.supplier_id) ?? mine.set(t.supplier_id, new Set()).get(t.supplier_id)!).add(t.moment_id);
  return { sups: all.results.filter(s => mine.has(s.id)), mine };
}

export const STALE = 'The plan changed since the preview, or this confirm was already used or expired. Preview again.';
const MOMENT_COLS = 'SELECT id, day, start_min, planned_min, len_min, title, place, outdoor, fixed, planb, planb_on, buffer, handover_from FROM moments WHERE event_id=?';

// Shift and undo compute here, for the dry run (an AI preview) and the real run alike, so what was previewed is what runs.
// fp covers every input: each moment's id, start, length, fixed and handover, the stored undo, the moves and who would be emailed.
async function planned(DB: D1Database, ev: Event, all: Moment[], moved: Moved[]) {
  const before = new Map(all.map(m => [m.id, m]));
  const emails = (await toTell(DB, ev, moved.map(m => m.id))).sups.filter(s => s.email).map(s => ({ supplier_id: s.id as string, name: s.name as string }));
  const fp = await sha256([
    all.map(m => `${m.id}:${m.start_min}:${m.len_min}:${m.fixed ? 1 : 0}:${m.handover_from ?? ''}`).sort().join(','),
    ev.undo_json ?? '', moved.map(m => `${m.id}:${m.start_min}:${m.len_min}`).sort().join(','), emails.map(e => e.supplier_id).sort().join(','),
  ].join('|'));
  return { preview: { moves: sortMoments(moved).map(m => ({ id: m.id, title: m.title, from_min: before.get(m.id)!.start_min, to_min: m.start_min })), emails }, fp };
}
async function planShift(c: Ctx, ev: Event, moment_id: string, mins: number, req?: string) {
  const all = (await c.env.DB.prepare(MOMENT_COLS).bind(ev.id).all<Moment>()).results;
  if (!all.some(m => m.id === moment_id)) notFound();
  // "already happened" is venue time: guessing UTC would move a finished lunch in Bali, or freeze a future one in Mexico
  if (!ev.tz) fail(400, 'needs_tz', 'Set the venue time zone in Basics first, so we know which items have already happened.');
  const { moved, clashes, absorbed, left } = shiftPlan(all, moment_id, mins, venueNow(ev.tz!));
  if (!moved.length) fail(409, 'nothing_moved', 'Nothing to move. Fixed-time items, and days that are over, stay put.'); // keeps the previous undo
  if (moved.some(m => m.start_min < 0)) fail(400, 'too_early', 'That would move an item before midnight.');
  if (moved.some(m => m.start_min > 2879)) fail(400, 'too_late', 'That would move an item too far into the next day.');
  const before = new Map(all.map(m => [m.id, m]));
  const undo = JSON.stringify({ starts: Object.fromEntries(moved.map(m => [m.id, before.get(m.id)!.start_min])), lens: Object.fromEntries(moved.map(m => [m.id, before.get(m.id)!.len_min])), deltas: Object.fromEntries(moved.map(m => [m.id, m.delta])), req });
  return { moved, clashes, absorbed, left, undo, all, ...(await planned(c.env.DB, ev, all, moved)) };
}
async function planUndo(c: Ctx, ev: Event) {
  if (!ev.undo_json) fail(409, 'nothing_to_undo', 'There is nothing to undo.');
  // { starts, lens, deltas } since buffers; { starts, mins } from before, still in some events
  const u = JSON.parse(ev.undo_json!) as { starts: Record<string, number>; lens?: Record<string, number>; deltas?: Record<string, number>; mins?: number };
  const all = (await c.env.DB.prepare(MOMENT_COLS).bind(ev.id).all<Moment>()).results;
  const restored = all.filter(m => m.id in u.starts).map(m => ({ ...m, start_min: u.starts[m.id], len_min: u.lens?.[m.id] ?? m.len_min, delta: -(u.deltas?.[m.id] ?? u.mins ?? 0) }));
  return { restored, all, ...(await planned(c.env.DB, ev, all, restored)) };
}
// a real run sent with the previewed fp (the AI confirm) refuses when the plan it would run differs
const sameFp = (body: any, fp: string) => { if (body.fp !== undefined && body.fp !== fp) fail(409, 'plan_changed', STALE); };

// shared by shift and undo: save the new starts, then notify shared suppliers on the changed moments
async function applyStarts(c: Ctx, ev: Event, moved: Moved[], undo: string | null, all: Moment[]) {
  const DB = c.env.DB, was = new Map(all.map(m => [m.id, m]));
  // One batch (one transaction). The first statement is the version check: undo_json unchanged, and every moved item still at the start
  // and length this run was computed from, so an edit made meanwhile is never overwritten. Each move then runs only if the statement
  // before it changed a row (changes()), so a failed check moves nothing.
  const old = JSON.stringify(moved.map(m => [m.id, was.get(m.id)!.start_min, was.get(m.id)!.len_min]));
  const r = await DB.batch([
    DB.prepare(`UPDATE events SET undo_json=?1 WHERE id=?2 AND undo_json IS ?3 AND (SELECT COUNT(*) FROM moments m, json_each(?4) j
      WHERE m.event_id=?2 AND m.id=json_extract(j.value, '$[0]') AND m.start_min=json_extract(j.value, '$[1]') AND m.len_min=json_extract(j.value, '$[2]'))=?5`)
      .bind(undo, ev.id, ev.undo_json, old, moved.length),
    ...moved.map(m => DB.prepare('UPDATE moments SET start_min=?, len_min=? WHERE id=? AND event_id=? AND changes() > 0').bind(m.start_min, m.len_min, m.id, ev.id))]);
  if (!r[0].meta.changes) fail(409, 'plan_changed', 'Someone else changed the plan at the same moment. Look at the new times, then try again.');
  const ids = moved.map(m => m.id), { sups, mine } = await toTell(DB, ev, ids);
  const notify = [];
  for (const s of sups) {
    const n = await notifySupplier(c.env, ev, s, 'shift', { moments: sortMoments(moved.filter(m => mine.get(s.id)?.has(m.id))) as Moved[] });
    notify.push({ supplier_id: s.id, name: s.name, phone: s.phone, ...n });
  }
  return { moved: ids, notify };
}

// venue coordinates: both numbers in range, or both null (clears); undefined when the body has neither
export function coords(b: any): { lat: number | null; lon: number | null } | undefined {
  if (b.lat === undefined && b.lon === undefined) return;
  const { lat, lon } = b;
  if (lat === null && lon === null) return { lat: null, lon: null };
  if (typeof lat !== 'number' || typeof lon !== 'number' || !isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) fail(400, 'lat', 'Pick a place on the map.');
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 };
}

// the couple's own admin code on a supplier request: a preview, not the supplier
export async function isCouple(c: Ctx, ev: Event) {
  const code = bearer(c.req);
  return (code.length === 12 && safeEqual(ev.admin_code_hash, await hmacHex(c.env.PEPPER, code))) || await memberFor(c, ev); // or a member of the wedding's business
}

export function registerDay(on: (m: string, p: string, h: (c: Ctx) => Promise<Response>) => void) {
  // public: what a supplier's phone page polls
  on('GET', '/api/s/:token', async c => {
    const DB = c.env.DB;
    if (!TOKEN.test(c.params[0])) fail(404, 'link_replaced', LINK_GONE);
    const sup = await DB.prepare('SELECT id, event_id, name, role, lang FROM suppliers WHERE token=?').bind(c.params[0]).first<any>();
    const ev = sup && await DB.prepare('SELECT * FROM events WHERE id=?').bind(sup.event_id).first<Event>();
    const st = ev && stateOf(ev);
    if (!sup || !ev || ev.is_template || st === 'deleted' || st === 'delete_requested') {
      await failedCode(c);
      fail(404, 'link_replaced', LINK_GONE);
    }
    // counted only for a real link: made-up tokens never write a row (D1 has one writer for every wedding)
    await hourly(c.env, 's:' + ipKey(c.req) + ':' + c.params[0], 600);
    const brand = await brandOf(c.env, ev!);
    if (ev!.plan !== 'full') return json({ locked: true, names: ev!.names, ...brand });
    const preview = await isCouple(c, ev!), t = now();
    // a visit counts once per 5 min, so the 30s poll isn't a write each time. Suppliers never send a code: a code for another wedding is
    // someone previewing the wrong page, not the supplier's visit
    if (!preview && !c.req.headers.get('authorization')) await DB.prepare('UPDATE suppliers SET opened_at=COALESCE(opened_at, ?), seen_at=? WHERE id=? AND (seen_at IS NULL OR seen_at < ?)').bind(t, t, sup.id, t - 300).run();
    const moments = (await DB.prepare('SELECT m.id, m.day, m.start_min, m.planned_min, m.len_min, m.fixed, m.title, CASE WHEN m.planb_on=1 AND m.outdoor=1 AND m.planb IS NOT NULL THEN m.planb ELSE m.place END AS place, m.planb_on, t.note, t.done_at, 1 AS task FROM moments m JOIN tasks t ON t.moment_id=m.id WHERE t.supplier_id=? AND m.buffer=0').bind(sup.id).all<Moment & { note: string }>()).results;
    const table = MUSIC_ROLES.includes(sup.role) ? 'cues' : PHOTO_ROLES.includes(sup.role) ? 'shots' : null;
    // songs and shots go to every music (or photo) supplier, unless the item is assigned to some of them: then only those
    const group = table === 'cues' ? MUSIC_ROLES : PHOTO_ROLES, inGroup = group.map(() => '?').join(',');
    if (table) moments.push(...(await DB.prepare(`SELECT id, day, start_min, planned_min, len_min, fixed, title, CASE WHEN planb_on=1 AND outdoor=1 AND planb IS NOT NULL THEN planb ELSE place END AS place, planb_on, NULL AS note, NULL AS done_at, 0 AS task FROM moments WHERE event_id=? AND buffer=0 AND id IN (SELECT moment_id FROM ${table} WHERE event_id=? AND moment_id IS NOT NULL) AND id NOT IN (SELECT moment_id FROM tasks WHERE supplier_id=?)
      AND id NOT IN (SELECT t.moment_id FROM tasks t JOIN suppliers s ON s.id=t.supplier_id WHERE s.event_id=? AND s.role IN (${inGroup}))`).bind(ev!.id, ev!.id, sup.id, ev!.id, ...group).all<Moment & { note: string }>()).results);
    const coord = sup.role === 'coordinator';
    // the coordinator runs the day: every item, everyone's notes, every rule, everyone's phone. Never tokens, emails or prices
    if (coord) moments.push(...(await DB.prepare("SELECT id, day, start_min, planned_min, len_min, fixed, buffer, title, CASE WHEN planb_on=1 AND outdoor=1 AND planb IS NOT NULL THEN planb ELSE place END AS place, planb_on, NULL AS note, NULL AS done_at, 0 AS task FROM moments WHERE event_id=? AND id NOT IN (SELECT moment_id FROM tasks WHERE supplier_id=?)").bind(ev!.id, sup.id).all<Moment & { note: string }>()).results);
    const team = coord ? {
      notes: (await DB.prepare("SELECT t.moment_id, s.name, t.note FROM tasks t JOIN suppliers s ON s.id=t.supplier_id WHERE s.event_id=? AND s.id<>? AND t.note<>'' ORDER BY s.rowid").bind(ev!.id, sup.id).all<any>()).results,
      contacts: (await DB.prepare('SELECT name, role, phone FROM suppliers WHERE event_id=? AND id<>? ORDER BY COALESCE(call_order, 99), rowid').bind(ev!.id, sup.id).all<any>()).results,
    } : {};
    const calls = (await DB.prepare("SELECT name, phone FROM suppliers WHERE event_id=? AND role='coordinator' AND COALESCE(phone,'')<>'' ORDER BY COALESCE(call_order, 99), rowid LIMIT 5").bind(ev!.id).all<{ name: string; phone: string }>()).results;
    const mine = new Set(moments.map(m => m.id));
    const extra = table ? (await DB.prepare(`SELECT id, ${table === 'cues' ? CUE_COLS : SHOT_COLS} FROM ${table} WHERE event_id=? ORDER BY rowid`).bind(ev!.id).all<any>()).results.filter(x => !x.moment_id || mine.has(x.moment_id)) : [];
    // handovers, after `extra`: an item this supplier only hands over on never brings its songs or shots
    const hand = new Map<string, { from: string; from_name: string; to: string[] }>();
    for (const r of (await DB.prepare('SELECT m.id, m.handover_from, f.name AS from_name, s.name FROM moments m JOIN suppliers f ON f.id=m.handover_from JOIN tasks t ON t.moment_id=m.id JOIN suppliers s ON s.id=t.supplier_id WHERE m.event_id=? AND m.buffer=0 AND t.supplier_id<>m.handover_from ORDER BY s.rowid').bind(ev!.id).all<any>()).results)
      (hand.get(r.id) ?? hand.set(r.id, { from: r.handover_from, from_name: r.from_name, to: [] }).get(r.id)!).to.push(r.name);
    const out = [...hand].filter(([id, h]) => h.from === sup.id && !mine.has(id)).map(([id]) => id);
    if (out.length) moments.push(...(await DB.prepare(`SELECT id, day, start_min, planned_min, len_min, fixed, title, CASE WHEN planb_on=1 AND outdoor=1 AND planb IS NOT NULL THEN planb ELSE place END AS place, planb_on, NULL AS note, NULL AS done_at, 0 AS task FROM moments WHERE id IN (${out.map(() => '?').join(',')})`).bind(...out).all<Moment & { note: string }>()).results);
    const handed = (m: Moment & { task?: unknown }) => {
      const h = hand.get(m.id);
      return !h ? {} : coord ? { from_name: h.from_name, to_names: h.to } : m.task ? { from_name: h.from_name } : h.from === sup.id ? { to_names: h.to } : {};
    };
    // call times only for days that exist now: the wedding day, a named plan, a day with items
    const pdays = await planDays(DB, ev!), live = new Set(await liveDays(DB, ev!, pdays));
    const ct = (await DB.prepare(`SELECT c.supplier_id, s.name, s.role, ${CT_DAY} AS day, c.arrive_min, c.ready_min FROM call_times c JOIN suppliers s ON s.id=c.supplier_id WHERE c.event_id=? ORDER BY c.off, COALESCE(c.arrive_min, c.ready_min), s.rowid`).bind(ev!.date, ev!.id).all<any>()).results.filter(r => live.has(r.day));
    return json({
      locked: false, preview, server_now: t, ...brand, names: ev!.names, date: ev!.date, venue: ev!.venue, tz: ev!.tz, coord_name: ev!.coord_name, coord_phone: ev!.coord_phone,
      lang: sup.lang, text_lang: ev!.lang, supplier: { name: sup.name, role: sup.role },
      calls, ...team,
      call_times: ct.filter(r => r.supplier_id === sup.id).map(({ day, arrive_min, ready_min }) => ({ day, arrive_min, ready_min })),
      ...(coord && { arrivals: ct.filter(r => r.supplier_id !== sup.id).map(({ supplier_id, ...r }) => r) }),
      rules: (await DB.prepare("SELECT text FROM rules WHERE event_id=? AND (roles='*' OR ?=1 OR ','||roles||',' LIKE '%,'||?||',%') ORDER BY rowid").bind(ev!.id, coord ? 1 : 0, sup.role).all<{ text: string }>()).results.map(r => r.text),
      moments: sortMoments(moments).map(m => ({ ...m, task: !!(m as any).task, ...handed(m as any) })),
      cues: table === 'cues' ? extra : [], shots: table === 'shots' ? extra : [],
      days: pdays.map(d => ({ day: d.day, name: d.name, playlist: table === 'cues' ? d.playlist : null })),
      ...(table === 'shots' && { mood: await moodList(c.env, ev!.id), mood_link: ev!.mood_link ?? null }),
    });
  });

  // public: a supplier ticks one of their tasks, cues or shots
  on('POST', '/api/s/:token/done', async c => {
    const DB = c.env.DB, token = c.params[0];
    if (!TOKEN.test(token)) fail(404, 'link_replaced', LINK_GONE);
    const sup = await DB.prepare('SELECT id, event_id, role FROM suppliers WHERE token=?').bind(token).first<any>();
    if (!sup) { await failedCode(c); fail(404, 'link_replaced', LINK_GONE); }
    await hourly(c.env, 'sdone:' + ipKey(c.req) + ':' + token, 600);
    const ev = sup && await DB.prepare('SELECT * FROM events WHERE id=?').bind(sup.event_id).first<Event>();
    const st = ev && stateOf(ev);
    if (!sup || !ev || ev.is_template || st === 'deleted' || st === 'delete_requested') {
      await failedCode(c);
      fail(404, 'link_replaced', LINK_GONE);
    }
    if (ev!.plan !== 'full') fail(402, 'needs_full', 'This needs the Full plan.');
    if (await isCouple(c, ev!)) fail(403, 'preview', 'This is a preview. Only the supplier can tick items.');
    const { kind, id, done } = c.body;
    const table = kind === 'cue' ? 'cues' : kind === 'shot' ? 'shots' : null;
    if (typeof id !== 'string' || typeof done !== 'boolean') return notFound();
    let where: string, key: unknown[], set: string, setv: unknown[];
    if (kind === 'task') {
      where = 'moment_id=? AND supplier_id=? AND moment_id IN (SELECT id FROM moments WHERE event_id=?)'; key = [id, sup.id, ev!.id];
      set = 'done_at=?'; setv = [done ? now() : null];
    } else if (table && (table === 'cues' ? MUSIC_ROLES : PHOTO_ROLES).includes(sup.role)) {
      where = 'id=? AND event_id=?'; key = [id, ev!.id];
      set = 'done_at=?, done_by=?'; setv = done ? [now(), sup.id] : [null, null];
    } else return notFound();
    const t = table || 'tasks';
    await DB.prepare(`UPDATE ${t} SET ${set} WHERE ${where}${done ? ' AND done_at IS NULL' : ''}`).bind(...setv, ...key).run();
    const r = await DB.prepare(`SELECT done_at FROM ${t} WHERE ${where}`).bind(...key).first<{ done_at: number | null }>();
    return r ? json({ done_at: r.done_at }) : notFound();
  });

  on('GET', '/api/event/weather', async c => weatherRes(c, await adminOrMember(c, 'day')));

  on('GET', '/api/event/day', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB;
    const moments = (await DB.prepare('SELECT id, day, start_min, planned_min, len_min, title, place, outdoor, fixed, planb, planb_on, buffer, handover_from, guest FROM moments WHERE event_id=?').bind(ev.id).all<Moment>()).results;
    const sup = (await DB.prepare('SELECT s.id, s.name, s.role, s.lang, s.email, s.phone, s.token, s.shared_at, s.opened_at, s.seen_at, s.call_order, l.actual_c AS price_c, COALESCE(l.cur, ?) AS price_cur FROM suppliers s LEFT JOIN budget_lines l ON l.supplier_id=s.id WHERE s.event_id=? ORDER BY s.created_at, s.id').bind(ev.home_cur ?? null, ev.id).all<any>()).results;
    const cues = (await DB.prepare('SELECT id, moment_id, song, artist, trigger_key, trigger_text, signal_by, link, done_at, done_by FROM cues WHERE event_id=? ORDER BY rowid').bind(ev.id).all<any>()).results;
    const shots = (await DB.prepare('SELECT id, moment_id, preset_key, text, people, must, done_at, done_by FROM shots WHERE event_id=? ORDER BY rowid').bind(ev.id).all<any>()).results;
    const tasks = (await DB.prepare('SELECT t.moment_id, t.supplier_id, t.note, t.done_at FROM tasks t JOIN moments m ON m.id=t.moment_id WHERE m.event_id=?').bind(ev.id).all<any>()).results;
    const calls = (await DB.prepare(`SELECT supplier_id, ${CT_DAY} AS day, arrive_min, ready_min FROM call_times WHERE event_id=? ORDER BY off`).bind(ev.date, ev.id).all<any>()).results;
    return json({
      basics: { venue: ev.venue, tz: ev.tz, lang: ev.lang, coord_name: ev.coord_name, coord_phone: ev.coord_phone, lat: ev.lat, lon: ev.lon },
      moments: sortMoments(moments),
      suppliers: sup.map(s => ({ ...s, ...(c.member && { price_c: undefined, price_cur: undefined }), link: link(c, s.token), call_times: calls.filter(t => t.supplier_id === s.id).map(({ supplier_id, ...t }) => t) })),
      rules: (await DB.prepare('SELECT id, text, roles FROM rules WHERE event_id=? ORDER BY rowid').bind(ev.id).all<any>()).results,
      cues, shots, tasks, can_undo: !!ev.undo_json, plan: ev.plan, days: await planDays(DB, ev), mood: await moodList(c.env, ev.id), mood_link: ev.mood_link ?? null,
      // call-times agent (draft.ts): whether the server can draft, and the draft waiting for the couple's approval
      ai: !c.member && !!c.env.ANTHROPIC_API_KEY, call_draft: ev.call_draft_json && !c.member ? { ...JSON.parse(ev.call_draft_json), made_at: ev.call_draft_at } : null,
      checklist: checklist({
        venue: ev.venue, tz: ev.tz, moments: moments.length,
        suppliers: sup.map(s => ({ role: s.role, shared_at: s.shared_at, assigned: tasks.filter(t => t.supplier_id === s.id).length })),
      }),
    });
  });

  on('PATCH', '/api/event/day', async c => {
    const ev = await adminOrMember(c, 'day'), b = c.body, set: Record<string, string | null> = {};
    if (b.tz !== undefined) {
      if (b.tz !== null && (typeof b.tz !== 'string' || !tzOk(b.tz))) fail(400, 'tz', 'Pick a valid time zone.');
      set.tz = b.tz;
    }
    if (b.lang !== undefined) {
      if (typeof b.lang !== 'string' || !/^[a-z]{2,3}$/.test(b.lang)) fail(400, 'lang', 'Pick a valid language.');
      set.lang = b.lang;
    }
    for (const k of ['venue', 'coord_name'] as const) if (b[k] !== undefined) set[k] = b[k] === null ? null : cleanName(b[k], 80) || null;
    if (b.coord_phone !== undefined) {
      if (b.coord_phone !== null && b.coord_phone !== '' && !phoneOk(b.coord_phone)) fail(400, 'coord_phone', 'Enter a valid phone number.');
      set.coord_phone = b.coord_phone || null;
    }
    const ll = coords(b), set2: Record<string, string | number | null> = { ...set };
    if (ll) Object.assign(set2, ll);
    const keys = Object.keys(set2), DB = c.env.DB;
    if (keys.length) await DB.batch([
      DB.prepare(`UPDATE events SET ${keys.map(k => k + '=?').join(',')}, undo_json=NULL WHERE id=?`).bind(...keys.map(k => set2[k]), ev.id),
      ...(ll && (ll.lat !== ev.lat || ll.lon !== ev.lon) ? [DB.prepare('DELETE FROM weather WHERE event_id=?').bind(ev.id)] : []),
    ]);
    return json({ ok: true });
  });

  on('POST', '/api/event/day/moments', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB;
    const list: any[] = Array.isArray(c.body.moments) ? c.body.moments : [c.body];
    if (!list.length || list.length > 200) fail(400, 'moments', 'Add between 1 and 200 timeline items.');
    const rows = list.map(b => { const o = momentFields(b, true); planbRule(ev, o, { outdoor: 0, planb: null, planb_on: 0 }); return o; });
    for (const o of rows) await handoverOk(c, ev, o.handover_from);
    const n = (await DB.prepare('SELECT COUNT(*) n FROM moments WHERE event_id=?').bind(ev.id).first<{ n: number }>())!.n;
    if (n + rows.length > 200) fail(409, 'too_many_moments', 'That is too many timeline items for one day plan.');
    const ids = rows.map(() => randId(16));
    await DB.batch(rows.map((o, i) => DB.prepare('INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title, place, outdoor, fixed, planb, planb_on, buffer, handover_from, guest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(ids[i], ev.id, o.day, o.start_min, o.planned_min, o.len_min, o.title, o.place ?? null, o.outdoor ?? 0, o.fixed ?? 0, o.planb ?? null, o.planb_on ?? 0, o.buffer ?? 0, o.handover_from ?? null, o.guest ?? 0)));
    await clearUndo(c, ev);
    return json({ ids });
  });

  // clear timeline: every moment and its tasks; suppliers and wedding details stay
  on('DELETE', '/api/event/day/moments', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB;
    const res = await DB.batch([
      DB.prepare('DELETE FROM tasks WHERE moment_id IN (SELECT id FROM moments WHERE event_id=?)').bind(ev.id),
      DB.prepare('DELETE FROM cues WHERE event_id=?').bind(ev.id),
      DB.prepare('UPDATE shots SET moment_id=NULL WHERE event_id=?').bind(ev.id),
      DB.prepare('DELETE FROM moments WHERE event_id=?').bind(ev.id),
    ]);
    await clearUndo(c, ev);
    return json({ ok: true, deleted: res[3].meta.changes });
  });

  on('PATCH', '/api/event/day/moments/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'moments'), o = momentFields(c.body, false);
    if ('buffer' in o || 'len_min' in o) { // the merged row must hold: only a buffer may be 0 minutes long
      const cur = (await c.env.DB.prepare('SELECT buffer, len_min FROM moments WHERE id=?').bind(id).first<{ buffer: number; len_min: number }>())!;
      if (((o.len_min ?? cur.len_min) as number) < ((o.buffer ?? cur.buffer) ? 0 : 1)) fail(400, 'len_min', 'Pick a length between 1 minute and 12 hours.');
    }
    await handoverOk(c, ev, o.handover_from);
    if ('outdoor' in o || 'planb' in o || 'planb_on' in o) planbRule(ev, o, (await c.env.DB.prepare('SELECT outdoor, planb, planb_on FROM moments WHERE id=?').bind(id).first<any>())!);
    const keys = Object.keys(o), DB = c.env.DB;
    if (keys.length) await DB.batch([DB.prepare(`UPDATE moments SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).bind(...keys.map(k => o[k]), id),
      // a buffer belongs to no supplier: its notes, songs and shots go (the editor says how many first)
      ...(o.buffer ? ['tasks', 'cues', 'shots'].map(t => DB.prepare(`DELETE FROM ${t} WHERE moment_id=?`).bind(id)) : [])]);
    if (keys.some(k => k !== 'guest')) await clearUndo(c, ev); // ticking what guests see doesn't touch the timeline, so Undo stays
    return json({ ok: true });
  });

  on('DELETE', '/api/event/day/moments/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'moments');
    const DB = c.env.DB;
    await DB.batch([
      DB.prepare('DELETE FROM tasks WHERE moment_id=?').bind(id),
      DB.prepare('DELETE FROM cues WHERE moment_id=? AND event_id=?').bind(id, ev.id),
      DB.prepare('UPDATE shots SET moment_id=NULL WHERE moment_id=? AND event_id=?').bind(id, ev.id),
      DB.prepare('DELETE FROM moments WHERE id=?').bind(id),
    ]);
    await clearUndo(c, ev);
    return json({ ok: true });
  });

  // name a plan or set its playlist; both empty removes the row
  on('PUT', '/api/event/day/days/:off', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, off = Number(c.params[0]), b = c.body;
    if (!int(off, -14, 7)) fail(400, 'off', 'Pick a day from two weeks before to a week after the wedding.');
    const cur = await DB.prepare('SELECT name, playlist FROM plan_days WHERE event_id=? AND off=?').bind(ev.id, off).first<{ name: string | null; playlist: string | null }>();
    if (!cur && await count(c, 'SELECT COUNT(*) n FROM plan_days WHERE event_id=?', ev.id) >= 10) fail(409, 'too_many_days', 'That is 10 plans already.');
    const name = b.name !== undefined ? cleanName(b.name, 40) || null : cur?.name ?? null;
    if (b.playlist !== undefined && b.playlist && !urlOk(b.playlist)) fail(400, 'playlist', 'Enter a link starting with https://');
    const playlist = b.playlist !== undefined ? b.playlist || null : cur?.playlist ?? null;
    if (!name && !playlist) await DB.prepare('DELETE FROM plan_days WHERE event_id=? AND off=?').bind(ev.id, off).run();
    else await DB.prepare('INSERT INTO plan_days (event_id, off, name, playlist) VALUES (?,?,?,?) ON CONFLICT (event_id, off) DO UPDATE SET name=excluded.name, playlist=excluded.playlist').bind(ev.id, off, name, playlist).run();
    return json({ ok: true });
  });

  on('PATCH', '/api/event/day/mood/:id', async c => {
    const ev = await adminOrMember(c, 'day'), r = await c.env.DB.prepare('UPDATE mood SET caption=? WHERE id=? AND event_id=?').bind(cleanName(c.body.caption, 120) || null, c.params[0], ev.id).run();
    return r.meta.changes ? json({ ok: true }) : notFound();
  });

  on('DELETE', '/api/event/day/mood/:id', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB;
    // the delete decides: a double tap finds no row the second time, so the space is given back once
    const m = await DB.prepare('DELETE FROM mood WHERE id=? AND event_id=? RETURNING r2_key, size, created_at').bind(c.params[0], ev.id).first<{ r2_key: string; size: number; created_at: number }>();
    if (!m) return notFound();
    await DB.batch([
      DB.prepare('INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) VALUES (?, ?)').bind(m.r2_key, m.created_at + 31 * 86400),
      DB.prepare('UPDATE events SET bytes_reserved = MAX(0, bytes_reserved - ?) WHERE id=?').bind(m.size, ev.id),
    ]);
    return json({ ok: true });
  });

  on('PUT', '/api/event/day/mood-link', async c => {
    const ev = await adminOrMember(c, 'day'), v = c.body.link;
    if (v && !urlOk(v)) fail(400, 'link', 'Enter a link starting with https://');
    await c.env.DB.prepare('UPDATE events SET mood_link=? WHERE id=?').bind(v || null, ev.id).run();
    return json({ ok: true });
  });

  on('DELETE', '/api/event/day/days/:off', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, off = Number(c.params[0]);
    if (!int(off, -14, 7)) return notFound();
    if (await count(c, "SELECT COUNT(*) n FROM moments WHERE event_id=? AND day=date(?, ? || ' days')", ev.id, ev.date, off)) fail(409, 'day_not_empty', 'Move or delete the items in this plan first.');
    await DB.batch([ // its call times go too, as when a plan is deleted by its day: re-adding the plan must not bring them back
      DB.prepare('DELETE FROM plan_days WHERE event_id=? AND off=?').bind(ev.id, off),
      DB.prepare('DELETE FROM call_times WHERE event_id=? AND off=?').bind(ev.id, off),
    ]);
    return json({ ok: true });
  });

  // delete a whole plan by its calendar day: its items (with their tasks and songs; photos stay, unassigned) and its name/playlist
  on('DELETE', '/api/event/day/plan/:day', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, day = c.params[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) return notFound();
    const mine = "SELECT id FROM moments WHERE event_id=? AND day=?";
    const res = await DB.batch([
      DB.prepare(`DELETE FROM tasks WHERE moment_id IN (${mine})`).bind(ev.id, day),
      DB.prepare(`DELETE FROM cues WHERE event_id=? AND moment_id IN (${mine})`).bind(ev.id, ev.id, day),
      DB.prepare(`UPDATE shots SET moment_id=NULL WHERE event_id=? AND moment_id IN (${mine})`).bind(ev.id, ev.id, day),
      DB.prepare('DELETE FROM moments WHERE event_id=? AND day=?').bind(ev.id, day),
      DB.prepare("DELETE FROM plan_days WHERE event_id=? AND date(?, off || ' days')=?").bind(ev.id, ev.date, day),
      DB.prepare("DELETE FROM call_times WHERE event_id=? AND date(?, off || ' days')=?").bind(ev.id, ev.date, day),
      DB.prepare('UPDATE events SET call_draft_json=NULL, call_draft_at=NULL WHERE id=?').bind(ev.id), // the AI draft may name this day
    ]);
    await clearUndo(c, ev);
    return json({ ok: true, deleted: res[3].meta.changes });
  });

  on('PUT', '/api/event/day/moments/:id/tasks', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, id = await own(c, ev, 'moments');
    if (Object.keys(c.body ?? {}).length && (await DB.prepare('SELECT buffer FROM moments WHERE id=?').bind(id).first<{ buffer: number }>())!.buffer) fail(400, 'buffer', 'Buffer time has no suppliers.');
    const mine = new Map((await DB.prepare('SELECT id, role FROM suppliers WHERE event_id=?').bind(ev.id).all<{ id: string; role: string }>()).results.map(s => [s.id, s.role]));
    const b = c.body && typeof c.body === 'object' ? c.body : {};
    const keep = Object.keys(b).filter(sid => mine.has(sid));
    await DB.batch([
      ...keep.map(sid => DB.prepare('INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?,?,?) ON CONFLICT(moment_id, supplier_id) DO UPDATE SET note=excluded.note').bind(id, sid, cleanNote(b[sid], mine.get(sid) === 'mc' ? 1000 : 300))), // an MC's note is their script
      keep.length ? DB.prepare(`DELETE FROM tasks WHERE moment_id=? AND supplier_id NOT IN (${keep.map(() => '?').join(',')})`).bind(id, ...keep) : DB.prepare('DELETE FROM tasks WHERE moment_id=?').bind(id),
      // involved now, so not the one handing over; nobody left, so nobody to hand over to
      keep.length ? DB.prepare(`UPDATE moments SET handover_from=NULL WHERE id=? AND handover_from IN (${keep.map(() => '?').join(',')})`).bind(id, ...keep) : DB.prepare('UPDATE moments SET handover_from=NULL WHERE id=?').bind(id),
    ]);
    await clearUndo(c, ev);
    return json({ ok: true });
  });

  // supplier fields; full = name, role and lang required
  const supplierFields = (b: any, full: boolean) => {
    const o: Record<string, string | number | null> = {};
    if (full || b.name !== undefined) { const n = cleanName(b.name, 80); if (!n) fail(400, 'name', 'Enter a name.'); o.name = n; }
    if (full || b.role !== undefined) { if (!ROLES.includes(b.role)) fail(400, 'role', 'Choose a role.'); o.role = b.role; }
    if (full || b.lang !== undefined) { if (typeof b.lang !== 'string' || !/^[a-z]{2,3}$/.test(b.lang)) fail(400, 'lang', 'Pick a valid language.'); o.lang = b.lang; }
    if (b.email !== undefined) {
      if (b.email && !(typeof b.email === 'string' && b.email.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))) fail(400, 'email', 'Enter a valid email.');
      o.email = b.email || null;
    }
    if (b.phone !== undefined) {
      if (b.phone && !phoneOk(b.phone)) fail(400, 'phone', 'Enter a valid phone number.');
      o.phone = b.phone || null;
    }
    if (b.call_order !== undefined) {
      if (b.call_order !== null && !int(b.call_order, 1, 5)) fail(400, 'call_order', 'Pick a call order from 1st to 5th.');
      o.call_order = b.call_order;
    }
    return o;
  };

  on('POST', '/api/event/day/suppliers', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, o = supplierFields(c.body, true);
    const price = c.member ? undefined : c.body.price_c; // a member cannot write the couple's budget
    if (price !== undefined && price !== null && !amount(price, 0)) fail(400, 'price_c', 'Enter a valid amount.');
    if (c.body.price_cur !== undefined && !validCur(c.body.price_cur)) fail(400, 'price_cur', 'Pick a currency.');
    const n = (await DB.prepare('SELECT COUNT(*) n FROM suppliers WHERE event_id=?').bind(ev.id).first<{ n: number }>())!.n;
    if (n >= 40) fail(409, 'too_many_suppliers', 'That is too many suppliers for one day plan.');
    const id = randId(16), token = genCode(20), ct = callTimes(DB, ev, id, c.body.call_times);
    await DB.batch([
      ...ct,
      DB.prepare('INSERT INTO suppliers (id, event_id, name, role, lang, email, phone, token, created_at, call_order) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(id, ev.id, o.name, o.role, o.lang, o.email ?? null, o.phone ?? null, token, now(), o.role === 'coordinator' ? o.call_order ?? null : null),
      DB.prepare('INSERT INTO budget_lines (id, event_id, supplier_id, title, category, cur, actual_c) SELECT ?,?,?,?,?,COALESCE(?,(SELECT home_cur FROM events WHERE id=?)),? WHERE (SELECT COUNT(*) FROM budget_lines WHERE event_id=?) < 200')
        .bind(randId(16), ev.id, id, o.name, roleCategory(o.role as string), price == null ? null : c.body.price_cur ?? null, ev.id, price ?? null, ev.id),
    ]);
    await clearUndo(c, ev);
    return json({ id, token, link: link(c, token) });
  });

  on('PATCH', '/api/event/day/suppliers/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'suppliers'), o = supplierFields(c.body, false), DB = c.env.DB, b = c.body;
    let keys = Object.keys(o);
    const price = c.member ? undefined : b.price_c; // a member cannot write the couple's budget
    if (price !== undefined && price !== null && !amount(price, 0)) fail(400, 'price_c', 'Enter a valid amount.');
    if (b.price_cur !== undefined && !validCur(b.price_cur)) fail(400, 'price_cur', 'Pick a currency.');
    const sup = (await DB.prepare('SELECT name, role FROM suppliers WHERE id=?').bind(id).first<{ name: string; role: string }>())!;
    // a coordinator's link sees everyone's phone and notes: becoming one gets a fresh link, so one already sent never gains that
    if (o.role === 'coordinator' && sup.role !== 'coordinator') o.token = genCode(20);
    if ((o.role ?? sup.role) !== 'coordinator' && (o.role !== undefined || o.call_order !== undefined)) o.call_order = null;
    keys = Object.keys(o);
    const line = await DB.prepare('SELECT id, cur FROM budget_lines WHERE supplier_id=?').bind(id).first<{ id: string; cur: string | null }>();
    const w: D1PreparedStatement[] = callTimes(DB, ev, id, b.call_times);
    // rename first: it only follows a title that still equals the old name
    if (o.name !== undefined) w.push(DB.prepare('UPDATE budget_lines SET title=? WHERE supplier_id=? AND title=(SELECT name FROM suppliers WHERE id=?)').bind(o.name, id, id));
    if (keys.length) w.push(DB.prepare(`UPDATE suppliers SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).bind(...keys.map(k => o[k]), id));
    if (price !== undefined && line) {
      // for the price only actual_c matters, so a currency change clears planned_c (it was in the old currency)
      const changed = await curChange(c, ev, line, b.price_cur, true);
      w.push(changed
        ? DB.prepare('UPDATE budget_lines SET cur=?, actual_c=?, planned_c=NULL WHERE id=?').bind(b.price_cur, price, line.id)
        // same currency: still pin it, or a later home currency would reinterpret a NULL cur
        : DB.prepare('UPDATE budget_lines SET actual_c=?, cur=COALESCE(cur, ?) WHERE id=?').bind(price, b.price_cur ?? null, line.id));
    } else if (price != null) {
      w.push(DB.prepare('INSERT INTO budget_lines (id, event_id, supplier_id, title, category, cur, actual_c) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM budget_lines WHERE event_id=?) < 200')
        .bind(randId(16), ev.id, id, o.name ?? sup.name, roleCategory((o.role ?? sup.role) as string), b.price_cur ?? ev.home_cur ?? null, price, ev.id));
    }
    if (w.length) await DB.batch(w);
    await clearUndo(c, ev);
    return json({ ok: true });
  });

  // delete every supplier: their pages stop working; timeline items stay, budget lines stay but lose the supplier link
  on('DELETE', '/api/event/day/suppliers', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, mine = 'SELECT id FROM suppliers WHERE event_id=?';
    const res = await DB.batch([
      DB.prepare(`DELETE FROM tasks WHERE supplier_id IN (${mine})`).bind(ev.id),
      DB.prepare(`DELETE FROM call_times WHERE supplier_id IN (${mine})`).bind(ev.id),
      DB.prepare('UPDATE moments SET handover_from=NULL WHERE event_id=?').bind(ev.id),
      DB.prepare('UPDATE budget_lines SET supplier_id=NULL WHERE event_id=?').bind(ev.id),
      DB.prepare('DELETE FROM suppliers WHERE event_id=?').bind(ev.id),
      DB.prepare('UPDATE events SET call_draft_json=NULL, call_draft_at=NULL WHERE id=?').bind(ev.id), // the AI draft names these suppliers
    ]);
    await clearUndo(c, ev);
    return json({ ok: true, deleted: res[4].meta.changes });
  });

  on('DELETE', '/api/event/day/suppliers/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'suppliers');
    await c.env.DB.batch([c.env.DB.prepare('DELETE FROM tasks WHERE supplier_id=?').bind(id), c.env.DB.prepare('DELETE FROM call_times WHERE supplier_id=?').bind(id), c.env.DB.prepare('UPDATE moments SET handover_from=NULL WHERE handover_from=?').bind(id), c.env.DB.prepare('UPDATE budget_lines SET supplier_id=NULL WHERE supplier_id=?').bind(id), c.env.DB.prepare('DELETE FROM suppliers WHERE id=?').bind(id)]);
    await clearUndo(c, ev);
    return json({ ok: true });
  });

  const momentOk = async (c: Ctx, ev: Event, id: unknown) => {
    if (typeof id !== 'string' || !(await c.env.DB.prepare('SELECT id FROM moments WHERE id=? AND event_id=?').bind(id, ev.id).first())) notFound();
    return id as string;
  };
  const count = async (c: Ctx, sql: string, ...a: unknown[]) => (await c.env.DB.prepare(sql).bind(...a).first<{ n: number }>())!.n;

  // cue fields; full = song required and an empty trigger defaults to 'start'
  const cueFields = (b: any, full: boolean) => {
    const o: Record<string, string | null> = {};
    if (full || b.song !== undefined) { const v = cleanName(b.song, 120); if (!v) fail(400, 'song', 'Enter the song.'); o.song = v; }
    if (b.artist !== undefined) o.artist = cleanName(b.artist, 80) || null;
    if (b.signal_by !== undefined) o.signal_by = cleanName(b.signal_by, 80) || null;
    if (full || b.trigger_key !== undefined || b.trigger_text !== undefined) {
      const text = cleanName(b.trigger_text, 160);
      if (b.trigger_key) {
        if (!(CUE_KEYS as readonly string[]).includes(b.trigger_key)) fail(400, 'trigger', 'Pick when to start.');
        o.trigger_key = b.trigger_key; o.trigger_text = null;
      } else if (text) { o.trigger_key = null; o.trigger_text = text; }
      else { o.trigger_key = 'start'; o.trigger_text = null; }
    }
    if (b.link !== undefined) {
      if (b.link !== '' && b.link !== null && !(typeof b.link === 'string' && b.link.length <= 300 && /^https?:\/\/[^\s<>"]+$/i.test(b.link))) fail(400, 'link', 'Enter a link starting with https://');
      o.link = b.link || null;
    }
    return o;
  };

  // shot fields; a valid preset stores text null, a custom shot needs text
  const shotFields = (b: any, full: boolean) => {
    const o: Record<string, string | number | null> = {};
    if (full || b.preset_key !== undefined || b.text !== undefined) {
      const text = cleanName(b.text, 160);
      if (b.preset_key) {
        if (!(SHOT_KEYS as readonly string[]).includes(b.preset_key)) fail(400, 'preset', 'Pick a shot from the list.');
        o.preset_key = b.preset_key; o.text = null;
      } else if (text) { o.preset_key = null; o.text = text; }
      else fail(400, 'text', 'Describe the shot.');
    }
    if (b.people !== undefined) o.people = cleanName(b.people, 120) || null;
    if (b.must !== undefined) o.must = b.must ? 1 : 0;
    return o;
  };

  on('POST', '/api/event/day/cues', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, o = cueFields(c.body, true), mid = await momentOk(c, ev, c.body.moment_id);
    if (await count(c, 'SELECT COUNT(*) n FROM cues WHERE event_id=? AND moment_id=?', ev.id, mid) >= 10) fail(409, 'too_many_cues', "That's 10 songs for this item already.");
    if (await count(c, 'SELECT COUNT(*) n FROM cues WHERE event_id=?', ev.id) >= 100) fail(409, 'too_many_cues', 'That is too many songs for one day plan.');
    const id = randId(16);
    await DB.prepare('INSERT INTO cues (id, event_id, moment_id, song, artist, trigger_key, trigger_text, signal_by, link) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(id, ev.id, mid, o.song, o.artist ?? null, o.trigger_key, o.trigger_text, o.signal_by ?? null, o.link ?? null).run();
    return json({ id });
  });

  on('PATCH', '/api/event/day/cues/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'cues'), o = cueFields(c.body, false);
    if (c.body.moment_id !== undefined) {
      const mid = await momentOk(c, ev, c.body.moment_id);
      if (await count(c, 'SELECT COUNT(*) n FROM cues WHERE event_id=? AND moment_id=? AND id<>?', ev.id, mid, id) >= 10) fail(409, 'too_many_cues', "That's 10 songs for this item already.");
      o.moment_id = mid;
    }
    const keys = Object.keys(o);
    if (keys.length) await c.env.DB.prepare(`UPDATE cues SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).bind(...keys.map(k => o[k]), id).run();
    return json({ ok: true });
  });

  on('DELETE', '/api/event/day/cues/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'cues');
    await c.env.DB.prepare('DELETE FROM cues WHERE id=?').bind(id).run();
    return json({ ok: true });
  });

  on('POST', '/api/event/day/shots', async c => {
    const ev = await adminOrMember(c, 'day'), DB = c.env.DB, list: any[] = Array.isArray(c.body.shots) ? c.body.shots : [c.body];
    if (!list.length || list.length > 50 || list.some(b => !b || typeof b !== 'object')) fail(400, 'shots', 'Add between 1 and 50 shots.');
    const rows = list.map(b => shotFields(b, true));
    const ours = new Set((await DB.prepare('SELECT id FROM moments WHERE event_id=?').bind(ev.id).all<{ id: string }>()).results.map(r => r.id)); // one read, not one per shot
    const mids = list.map(b => b.moment_id == null ? null : ours.has(b.moment_id) ? b.moment_id as string : notFound());
    if (await count(c, 'SELECT COUNT(*) n FROM shots WHERE event_id=?', ev.id) + rows.length > 200) fail(409, 'too_many_shots', 'That is too many shots for one day plan.');
    const ids = rows.map(() => randId(16));
    await DB.batch(rows.map((o, i) => DB.prepare('INSERT INTO shots (id, event_id, moment_id, preset_key, text, people, must) VALUES (?,?,?,?,?,?,?)')
      .bind(ids[i], ev.id, mids[i], o.preset_key, o.text, o.people ?? null, o.must ?? 0)));
    return json({ ids });
  });

  on('PATCH', '/api/event/day/shots/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'shots'), o = shotFields(c.body, false);
    if (c.body.moment_id !== undefined) o.moment_id = c.body.moment_id === null ? null : await momentOk(c, ev, c.body.moment_id);
    const keys = Object.keys(o);
    if (keys.length) await c.env.DB.prepare(`UPDATE shots SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).bind(...keys.map(k => o[k]), id).run();
    return json({ ok: true });
  });

  on('DELETE', '/api/event/day/shots/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'shots');
    await c.env.DB.prepare('DELETE FROM shots WHERE id=?').bind(id).run();
    return json({ ok: true });
  });

  // house rules: text plus who sees it, '*' or a comma list of roles
  const ruleFields = (b: any) => {
    const text = cleanName(b.text, 200);
    if (!text) fail(400, 'text', 'Write the rule.');
    if (typeof b.text === 'string' && b.text.trim().length > 200) fail(400, 'text', 'Keep a rule under 200 characters.');
    const roles = b.roles === '*' ? '*' : Array.isArray(b.roles) && b.roles.length && b.roles.every((r: unknown) => ROLES.includes(r as string)) ? [...new Set(b.roles as string[])].join(',') : fail(400, 'roles', 'Pick who sees this rule.');
    return { text, roles };
  };
  on('POST', '/api/event/day/rules', async c => {
    const ev = await adminOrMember(c, 'day'), o = ruleFields(c.body);
    if (await count(c, 'SELECT COUNT(*) n FROM rules WHERE event_id=?', ev.id) >= 20) fail(409, 'too_many_rules', "That's 20 house rules already.");
    const id = randId(16);
    await c.env.DB.prepare('INSERT INTO rules (id, event_id, text, roles) VALUES (?,?,?,?)').bind(id, ev.id, o.text, o.roles).run();
    return json({ id });
  });
  on('PATCH', '/api/event/day/rules/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'rules'), o = ruleFields(c.body);
    await c.env.DB.prepare('UPDATE rules SET text=?, roles=? WHERE id=?').bind(o.text, o.roles, id).run();
    return json({ ok: true });
  });
  on('DELETE', '/api/event/day/rules/:id', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'rules');
    await c.env.DB.prepare('DELETE FROM rules WHERE id=?').bind(id).run();
    return json({ ok: true });
  });

  on('POST', '/api/event/day/suppliers/:id/new-link', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'suppliers'), token = genCode(20);
    await c.env.DB.prepare('UPDATE suppliers SET token=? WHERE id=?').bind(token, id).run();
    await clearUndo(c, ev);
    return json({ link: link(c, token) });
  });

  on('POST', '/api/event/day/suppliers/:id/shared', async c => {
    const ev = await adminOrMember(c, 'day'), id = await own(c, ev, 'suppliers');
    if (ev.plan !== 'full') fail(402, 'needs_full', 'Unlock sharing with the Full wedding plan.');
    await c.env.DB.prepare('UPDATE suppliers SET shared_at=? WHERE id=?').bind(now(), id).run();
    await clearUndo(c, ev);
    if (c.body.email !== true || ev.is_template) return json({ ok: true }); // a house plan's supplier link never works, so never email it
    const s = (await c.env.DB.prepare('SELECT name, lang, email, phone, token FROM suppliers WHERE id=?').bind(id).first<any>())!;
    return json({ ok: true, ...(await notifySupplier(c.env, ev, s, 'share')) });
  });

  // { dry: true } previews (the AI connector's first step): nothing is written, nothing is sent, the shift limit is untouched
  on('POST', '/api/event/day/shift', async c => {
    const ev = await adminOrMember(c, 'day');
    if (ev.plan !== 'full') fail(402, 'needs_full', 'Unlock running late with the Full wedding plan.');
    const { moment_id, mins } = c.body, dry = c.body.dry === true;
    if (!int(mins, -120, 240) || mins === 0 || typeof moment_id !== 'string') fail(400, 'mins', 'Pick a shift between -120 and 240 minutes.');
    // the app's per-tap id, stored with the undo: a retry of a shift that already ran (a timeout on venue wifi) is refused, never applied twice
    const req = typeof c.body.req === 'string' ? c.body.req.slice(0, 40) : undefined;
    if (req && ev.undo_json && JSON.parse(ev.undo_json).req === req) fail(409, 'already_shifted', 'That shift already went through. Reload to see the new times.');
    const p = await planShift(c, ev, moment_id, mins, req);
    if (dry) return json({ preview: p.preview, fp: p.fp });
    sameFp(c.body, p.fp);
    await hourly(c.env, 'shift:' + ev.id, 30); // only shifts that will run count: refused taps never lock out the real one
    return json({ ...(await applyStarts(c, ev, p.moved, p.undo, p.all)), clashes: p.clashes, absorbed: p.absorbed, left: p.left });
  });

  on('POST', '/api/event/day/undo', async c => {
    const ev = await adminOrMember(c, 'day');
    if (ev.plan !== 'full') fail(402, 'needs_full', 'Unlock running late with the Full wedding plan.');
    const p = await planUndo(c, ev);
    if (c.body.dry === true) return json({ preview: p.preview, fp: p.fp });
    sameFp(c.body, p.fp);
    return json({ ...(await applyStarts(c, ev, p.restored, null, p.all)), clashes: [] });
  });
}
