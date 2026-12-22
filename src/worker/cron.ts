import { type Env, type Event, DAY, r2, r2List, sendEmail, operator } from './lib';
import { adopt } from './api';
import { judgePhoto } from './jev';
import { fetchRates } from './budgetapi';
import { purgeInvites } from './invites';
import { fmtMoney } from '../app/money';

// shortcut: sized for Workers Paid's per-run subrequest cap (10,000; D1 and R2 calls count): 3,000 storage DELETEs, 300 orphans (a few calls each),
// 100 Jev calls (Replay spec), D1 writes batched: about 6,000 at most. A very big deletion still takes more than one night.
const MAX_KEYS_PER_RUN = 3000, ORPHANS_PER_RUN = 300, JEV_PER_RUN = 100;

// keys are events/<event>/<id>[.thumb].ext and ids start with a 10-char base32 ms timestamp (lib.photoId)
export function uploadedAt(key: string): number | null {
  const ms = parseInt((key.split('/')[2] || '').slice(0, 10), 32);
  return Number.isFinite(ms) && ms > 1.5e12 && ms < 4e12 ? Math.floor(ms / 1000) : null;
}

// Everything that goes when an event is deleted: personal text and the whole day plan (supplier links die with their rows).
// `ids` is SQL for the event ids, using ?1 (bound to `key`); the events UPDATE repeats it, so rows only go for events it still matches.
const scrub = (db: D1Database, ids: string, key: string | number, t: number) => [
  db.prepare(`DELETE FROM oauth_tokens WHERE grant_id IN (SELECT id FROM oauth_grants WHERE event_id IN (${ids}))`).bind(key),
  db.prepare(`DELETE FROM oauth_grants WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM confirms WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM tasks WHERE moment_id IN (SELECT id FROM moments WHERE event_id IN (${ids}))`).bind(key),
  db.prepare(`DELETE FROM cues WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM shots WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM moments WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM plan_days WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM rules WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM call_times WHERE event_id IN (${ids})`).bind(key),
  // mood images first: nothing else lists a never-paid event's folder, so queue them or they stay in the bucket
  db.prepare(`INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) SELECT r2_key, created_at + 31 * 86400 FROM mood WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM mood WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM suppliers WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM receipts WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM payments WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM budget_lines WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM reminders WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM weather WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM invites WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`DELETE FROM invite_optouts WHERE event_id IN (${ids})`).bind(key),
  db.prepare(`UPDATE events SET home_cur=NULL, deleted_at=?2, email=NULL, prev_email=NULL, names=NULL, seating_json=NULL, poses_json=NULL, src=NULL, venue=NULL, coord_name=NULL, coord_phone=NULL, lat=NULL, lon=NULL, undo_json=NULL, call_draft_json=NULL, call_draft_at=NULL, hub_json=NULL, hub_published_at=NULL, mood_link=NULL, cast_json=NULL, invite_json=NULL WHERE id IN (${ids})`).bind(key, t),
];
// never paid, nothing uploaded, a year past creation and wedding; bounded per run
const STALE = `SELECT id FROM events WHERE is_template = 0 AND paid_at IS NULL AND deleted_at IS NULL AND MAX(created_at, unixepoch(date)) < ?1 - 365 * 86400
  AND NOT EXISTS (SELECT 1 FROM photos WHERE event_id = events.id) AND NOT EXISTS (SELECT 1 FROM receipts WHERE event_id = events.id) ORDER BY id LIMIT 100`;

// Payment reminder kinds: :7 when 1 < days left <= 7, :1 when 0 <= days left <= 1, counted from today's date in the event's tz.
// The due date is in the kind, so a moved date re-arms both reminders.
export function reminderKinds(rows: { payment_id: string; due: string; tz: string | null }[], nowSec: number): { payment_id: string; kind: string }[] {
  const out: { payment_id: string; kind: string }[] = [];
  for (const r of rows) {
    let today: string;
    try { today = new Intl.DateTimeFormat('en-CA', { timeZone: r.tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(nowSec * 1000); }
    catch { today = new Date(nowSec * 1000).toISOString().slice(0, 10); }
    const left = (Date.parse(r.due + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000;
    const n = left > 1 && left <= 7 ? 7 : left >= 0 && left <= 1 ? 1 : 0;
    if (n) out.push({ payment_id: r.payment_id, kind: `pay:${r.payment_id}:${r.due}:${n}` });
  }
  return out;
}
const dueDate = (due: string) => new Date(due + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
// unpaid events with receipts (STALE skips them): ?1 = t, ?2 = age in seconds
const UNPAID_OLD = `paid_at IS NULL AND is_template = 0 AND deleted_at IS NULL AND deleting_at IS NULL AND MAX(created_at, unixepoch(date)) < ?1 - ?2
  AND EXISTS (SELECT 1 FROM receipts WHERE event_id = events.id)`;

// backend §6.6. Every step is idempotent and bounded; step 0 guards the destructive ones.
export async function runCron(env: Env, maxKeys = MAX_KEYS_PER_RUN) {
  const db = env.DB, log: string[] = [];
  // one failing step (a network error, a limit) is logged and the rest still run, the digest last
  const step = async (name: string, fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { log.push(`${name} failed: ${String(e).slice(0, 200)}`); } };
  const t = (await db.prepare('SELECT unixepoch() t').first<{ t: number }>())!.t;
  const maxCreated = (await db.prepare('SELECT MAX(created_at) m FROM events').first<{ m: number | null }>())?.m ?? 0;
  if (Math.abs(t - Date.now() / 1000) > 3600 || t < maxCreated) {
    await operator(env, 'Cron aborted: clock check failed', `d1=${t} worker=${Math.floor(Date.now() / 1000)} max_created=${maxCreated}`);
    return;
  }

  await fetchRates(env); // daily exchange rates; null on failure, never aborts
  await step('invites purge', () => purgeInvites(env)); // guests' emails and written answers, 90 days after the wedding

  // 1. reminders, keyed to the download deadline (expires_at + 30 d)
  await step('reminders', async () => { for (const [kind, days] of [['r30', 30], ['r7', 7], ['r3', 3]] as const) {
    const { results } = await db.prepare(`SELECT id, names, email, exported_at, expires_at FROM events
      WHERE paid_at IS NOT NULL AND is_template = 0 AND deleting_at IS NULL AND delete_requested_at IS NULL AND blocked_at IS NULL
      AND expires_at + ?1 - ?2 <= ?3 AND expires_at + ?1 > ?3 ${kind === 'r3' ? 'AND exported_at IS NULL' : ''}
      AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.event_id = events.id AND r.kind = ?4)`)
      .bind(30 * DAY, days * DAY, t, kind).all<any>();
    for (const e of results) {
      await db.prepare('INSERT OR IGNORE INTO reminders VALUES (?,?,?)').bind(e.id, kind, t).run();
      const by = new Date((e.expires_at + 30 * DAY) * 1000).toDateString();
      const ok = await sendEmail(env, e.email, kind === 'r3' ? 'Urgent: download your wedding photos' : 'Download your wedding photos',
        `${kind === 'r3' ? "You haven't downloaded your photos yet. " : ''}Your Toast Roll album for ${e.names} will be deleted on ${by}. Sign in and tap Download all before then.`);
      if (!ok) await db.prepare('DELETE FROM reminders WHERE event_id=? AND kind=?').bind(e.id, kind).run(); // retry tomorrow
    }
  } });

  // 1b. payment reminders: one email per event listing its due payments, at most 50 emails per run
  await step('payment reminders', async () => {
  const pays = (await db.prepare(`SELECT p.id payment_id, p.due, p.amount_c, p.label, l.title, COALESCE(l.cur, e.home_cur, 'USD') cur, e.id event_id, e.email, e.tz
    FROM payments p JOIN budget_lines l ON l.id = p.line_id JOIN events e ON e.id = p.event_id
    WHERE p.paid_at IS NULL AND e.is_template = 0 AND p.due BETWEEN date(?1, 'unixepoch', '-1 day') AND date(?1, 'unixepoch', '+8 days')
    AND e.deleting_at IS NULL AND e.deleted_at IS NULL AND e.delete_requested_at IS NULL AND e.blocked_at IS NULL AND e.email IS NOT NULL
    ORDER BY p.due, e.id, p.rowid`).bind(t).all<any>()).results;
  const byId = new Map(pays.map(p => [p.payment_id, p]));
  const groups = new Map<string, { p: any; kind: string }[]>();
  for (const { payment_id, kind } of reminderKinds(pays, t)) {
    const p = byId.get(payment_id)!;
    groups.set(p.event_id, [...(groups.get(p.event_id) ?? []), { p, kind }]);
  }
  let payMails = 0, waited = 0;
  for (const [eventId, items] of groups) {
    if (payMails >= 50) { waited++; continue; } // soonest due went first; the rest go tomorrow
    // insert first (OR IGNORE drops kinds already sent); RETURNING says which are new
    const ins = await db.batch(items.map(i => db.prepare('INSERT OR IGNORE INTO reminders VALUES (?,?,?) RETURNING kind').bind(eventId, i.kind, t)));
    const fresh = items.filter((_, n) => ins[n].results.length);
    if (!fresh.length) continue;
    payMails++;
    const lines = fresh.map(({ p }) => `${fmtMoney(p.amount_c, p.cur)} to ${p.title}${p.label ? ' (' + p.label + ')' : ''} due ${dueDate(p.due)}.`);
    if (!await sendEmail(env, fresh[0].p.email, 'Payment reminder', lines.join('\n')))
      await db.batch(fresh.map(i => db.prepare('DELETE FROM reminders WHERE event_id=? AND kind=?').bind(eventId, i.kind))); // retry next run
  }
  log.push(`payment reminders: ${payMails}${waited ? `, ${waited} weddings left for the next run` : ''}`);
  });

  // 2+3. events entering deletion, behind a circuit breaker
  await step('entering deletion', async () => {
  // asked for by the couple: always done (never behind the breaker). A disputed album is kept while the dispute is open.
  const asked = (await db.prepare(`SELECT id FROM events WHERE is_template = 0 AND deleting_at IS NULL AND deleted_at IS NULL
    AND delete_requested_at IS NOT NULL AND delete_requested_at < ?1 - 7 * 86400 AND frozen_at IS NULL`).bind(t).all<{ id: string }>()).results;
  // expired: at most the breaker's share a night, oldest first, so a busy wedding date slows deletion instead of stopping it
  const paid = (await db.prepare('SELECT COUNT(*) n FROM events WHERE paid_at IS NOT NULL AND is_template = 0 AND deleted_at IS NULL').first<{ n: number }>())!.n;
  const cap = Math.floor(Math.max(10, paid * 0.02));
  const expired = (await db.prepare(`SELECT id FROM events WHERE is_template = 0 AND deleting_at IS NULL AND deleted_at IS NULL AND delete_requested_at IS NULL
    AND frozen_at IS NULL AND expires_at IS NOT NULL AND expires_at + 30 * 86400 < ?1 ORDER BY expires_at LIMIT ?2`).bind(t, cap + 1).all<{ id: string }>()).results;
  if (expired.length > cap) await operator(env, 'Cron circuit breaker: deletions waiting', `More than ${cap} expired events are due (paid live: ${paid}). Marked the oldest ${cap} tonight; the rest follow on later nights. Check expires_at if this keeps happening.`);
  const due = [...asked, ...expired.slice(0, cap)];
  if (due.length) {
    await db.batch(due.map(e => db.prepare('UPDATE events SET deleting_at=? WHERE id=? AND deleting_at IS NULL').bind(t, e.id)));
    log.push(`entering deletion: ${due.map(e => e.id).join(', ')}`);
  }

  // 3b. unpaid events with receipts: a warning, then deletion once that warning is 30 days old (no email: no wait). Not paid events, so outside the breaker; bounded per run.
  const warn = (await db.prepare(`SELECT id, email, MAX(created_at, unixepoch(date)) + 365 * 86400 gone FROM events WHERE ${UNPAID_OLD} AND email IS NOT NULL AND delete_requested_at IS NULL AND blocked_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.event_id = events.id AND r.kind = 'u30') LIMIT 50`).bind(t, 335 * DAY).all<any>()).results;
  for (const e of warn) {
    await db.prepare("INSERT OR IGNORE INTO reminders VALUES (?, 'u30', ?)").bind(e.id, t).run();
    const on = new Date(Math.max(e.gone, t) * 1000).toDateString();
    if (!await sendEmail(env, e.email, 'Your Toast Roll wedding plan will be deleted', `Your Toast Roll wedding plan and its receipts will be deleted on ${on}. Sign in to download your receipts.`))
      await db.prepare("DELETE FROM reminders WHERE event_id=? AND kind='u30'").bind(e.id).run();
  }
  const unpaid = (await db.prepare(`UPDATE events SET deleting_at = ?1 WHERE id IN (SELECT id FROM events WHERE ${UNPAID_OLD}
    AND (email IS NULL OR EXISTS (SELECT 1 FROM reminders r WHERE r.event_id = events.id AND r.kind = 'u30' AND r.sent_at <= ?1 - 30 * 86400)) ORDER BY id LIMIT 10) RETURNING id`).bind(t, 365 * DAY).all<{ id: string }>()).results;
  if (unpaid.length) log.push(`unpaid entering deletion: ${unpaid.map(e => e.id).join(', ')}`);
  });

  let budget = maxKeys; // storage DELETE calls left this run
  // 5. pending deletes whose lock has passed. Runs before 4 with up to a third of the budget, so whole-wedding deletions can't starve it
  await step('pending deletes', async () => {
  const ripe = (await db.prepare('SELECT r2_key FROM pending_deletes WHERE not_before <= ? LIMIT ?').bind(t, Math.ceil(maxKeys / 3)).all<{ r2_key: string }>()).results, gone: string[] = [];
  try {
    for (const { r2_key } of ripe) {
      budget--;
      const r = await r2(env, 'DELETE', r2_key);
      if (r.ok || r.status === 404) gone.push(r2_key);
    }
  } finally { if (gone.length) await db.batch(gone.map(k => db.prepare('DELETE FROM pending_deletes WHERE r2_key=?').bind(k))); } // what did go is recorded even if a later call throws
  });

  // 4. deleting, only after a 3-day lag so a bad deploy can be reverted first
  await step('deleting', async () => {
  const deleting = (await db.prepare('SELECT id, names, email, paid_at FROM events WHERE is_template = 0 AND deleting_at IS NOT NULL AND deleting_at < ? AND deleted_at IS NULL').bind(t - 3 * DAY).all<any>()).results;
  for (const e of deleting) {
    if (budget <= 0) break;
    // a key range, not LIKE (case-insensitive, so it can't use the key's index): '0' is the character after '/'
    const queued = new Set((await db.prepare('SELECT r2_key FROM pending_deletes WHERE r2_key >= ? AND r2_key < ?').bind(`events/${e.id}/`, `events/${e.id}0`).all<{ r2_key: string }>()).results.map(q => q.r2_key));
    let after = '', done = false;
    for (;;) {
      const page = await r2List(env, `events/${e.id}/`, after), later: [string, number][] = [];
      let cut = false;
      for (const k of page.keys) {
        if (queued.has(k)) continue; // still under the lock; step 5 removes it later
        // R2 answers DELETE with success on a locked object but keeps it (verified 2026-10-01),
        // so never trust the response for young files: queue anything under 31 days old instead (a D1 row, no storage call)
        const uploaded = uploadedAt(k);
        if (uploaded === null || uploaded > t - 31 * DAY) { later.push([k, (uploaded ?? t) + 31 * DAY]); continue; }
        if (budget <= 0) { cut = true; break; }
        budget--;
        const r = await r2(env, 'DELETE', k);
        if (!r.ok && r.status !== 404) later.push([k, t + DAY]);
      }
      if (later.length) await db.batch(later.map(([k, nb]) => db.prepare('INSERT OR IGNORE INTO pending_deletes VALUES (?,?)').bind(k, nb))); // one write per page
      if (cut) break; // out of budget mid-folder: the rows stay until a later run finishes the files
      if (!page.more) { done = true; break; }
      after = page.keys.at(-1)!;
    }
    if (done) {
      await db.batch([
        db.prepare('DELETE FROM photos WHERE event_id=?').bind(e.id),
        db.prepare('DELETE FROM pending_uploads WHERE event_id=?').bind(e.id),
        ...scrub(db, '?1', e.id, t),
      ]);
      if (e.email) await (e.paid_at === null
        ? sendEmail(env, e.email, 'Your Toast Roll wedding plan has been deleted', `The wedding plan for ${e.names} and its receipts have been deleted, as scheduled.`)
        : sendEmail(env, e.email, 'Your Toast Roll album has been deleted', `The album for ${e.names} has been deleted, as scheduled.`));
      log.push(`deleted ${e.id}`);
    }
  }
  });

  // 6. orphans: uploads never completed after a day
  let adopted = 0;
  await step('orphans', async () => {
  const orphans = (await db.prepare('SELECT * FROM pending_uploads WHERE created_at < ? LIMIT ?').bind(t - DAY, ORPHANS_PER_RUN).all<any>()).results;
  for (const p of orphans) {
    const r = await adopt(env, p, null);
    if (r === 'missing') await db.prepare('DELETE FROM pending_uploads WHERE id=?').bind(p.id).run(); // never counted: space is added only when a file arrives
    else if (typeof r === 'object') adopted++;
  }
  });

  // 6b. Replay: photos Jev hasn't judged at the current version (a failed or timed-out call, an adopted orphan, or judged before v2), newest first, last 30 days.
  // Only photos uploaded after the switch was turned on: earlier guests were never told their photos go to TypeSafe.
  if (env.TYPESAFE_API_KEY) await step('jev', async () => {
    const due = (await db.prepare(`SELECT p.id, p.event_id FROM photos p JOIN events e ON e.id = p.event_id WHERE e.is_template = 0 AND e.jev_on = 1 AND e.plan = 'full' AND e.deleting_at IS NULL AND e.deleted_at IS NULL AND e.delete_requested_at IS NULL AND e.blocked_at IS NULL
      AND p.jev_v < 2 AND (p.jev_junk IS NULL OR p.jev_junk != -1) AND p.thumb_key IS NOT NULL AND p.content_type LIKE 'image/%' AND p.hidden_at IS NULL AND p.created_at > ?
      AND e.jev_on_at IS NOT NULL AND p.created_at >= e.jev_on_at ORDER BY p.created_at DESC LIMIT ?`).bind(t - 30 * DAY, JEV_PER_RUN).all<{ id: string; event_id: string }>()).results;
    const evs = new Map<string, Event | null>();
    for (const d of due) {
      if (!evs.has(d.event_id)) evs.set(d.event_id, await db.prepare('SELECT * FROM events WHERE id=?').bind(d.event_id).first<Event>());
      const ev = evs.get(d.event_id); if (ev) await judgePhoto(env, ev, d.id);
    }
  });

  // 6a. housekeeping
  await step('housekeeping', () => db.batch([
    ...scrub(db, STALE, t, t), // set-based: no read-then-write gap for a payment or photo to slip into
    db.prepare("DELETE FROM rl WHERE window_start > 0 AND window_start < ?").bind(t - DAY),
    db.prepare('DELETE FROM recovery_tokens WHERE expires_at < ?').bind(t - DAY),
    // a day after expiry: used refresh rows stay until they expire, so the 30 s retry grace and replay detection still see them
    db.prepare('DELETE FROM confirms WHERE expires_at < ?').bind(t - DAY),
    db.prepare('DELETE FROM oauth_tokens WHERE expires_at < ?').bind(t - DAY),
    db.prepare('DELETE FROM reports WHERE created_at < ? AND preserved = 0').bind(t - 365 * DAY),
  ]));

  // daily digest + guest-code miss alarm
  const yesterday = new Date((t - DAY) * 1000).toISOString().slice(0, 10);
  const misses = (await db.prepare("SELECT count FROM rl WHERE key=?").bind('guest-miss:' + yesterday).first<{ count: number }>())?.count ?? 0;
  await db.prepare("DELETE FROM rl WHERE key LIKE 'guest-miss:%' AND key < ?").bind('guest-miss:' + yesterday).run();
  const reports = (await db.prepare('SELECT COUNT(*) n FROM reports WHERE created_at > ?').bind(t - DAY).first<{ n: number }>())!.n;
  // business numbers, trailing 24 h; storage warning repeats daily while above a line (no state needed)
  const biz = (await db.prepare(`SELECT (SELECT COUNT(*) FROM events WHERE is_template = 0 AND created_at > ?1) events, (SELECT COUNT(*) FROM events WHERE is_template = 0 AND paid_at > ?1 AND stripe_payment_intent IS NOT NULL) paid,
    (SELECT COUNT(*) FROM photos WHERE created_at > ?1) photos, (SELECT COALESCE(SUM(bytes_reserved), 0) FROM events WHERE is_template = 0 AND deleted_at IS NULL) bytes,
    (SELECT GROUP_CONCAT(s, ', ') FROM (SELECT COALESCE(src, 'unknown') || ' ×' || COUNT(*) s FROM events WHERE is_template = 0 AND created_at > ?1 GROUP BY src ORDER BY COUNT(*) DESC)) sources`).bind(t - DAY).first<{ events: number; paid: number; photos: number; bytes: number; sources: string | null }>())!;
  const gb = biz.bytes / 1e9, over = [250, 100, 50].find(n => gb >= n);
  await operator(env, `Daily digest${over ? ` — storage over ${over} GB` : ''}${misses > 10_000 ? ' — guest code guessing alarm' : ''}`,
    [`new events (24h): ${biz.events}`, ...(biz.events ? [`new event sources (24h): ${biz.sources}`] : []), `new payments (24h): ${biz.paid}`, `photos uploaded (24h): ${biz.photos}`, `storage reserved: ${gb.toFixed(1)} GB`, '', ...log, `storage deletes used: ${maxKeys - Math.max(budget, 0)} of ${maxKeys}`, `orphans adopted: ${adopted}`, `reports (24h): ${reports}`, `guest code misses yesterday: ${misses}`].join('\n'));
}
