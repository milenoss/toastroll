import { type Env, now, randId, photoId, cleanName, cleanNote, json, fail, hourly, QUOTA, r2Put, mediaUrl } from './lib';
import { admin, type Ctx } from './api';
import { CATEGORIES, validCur, MAX_MINOR, type Rates } from '../app/money';

const notFound = () => fail(404, 'not_found', 'Not found.');
const LINE_COLS = 'id, supplier_id, title, category, cur, planned_c, actual_c, note';
export const amount = (v: unknown, lo: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= MAX_MINOR;
export const realDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const SET = (o: Record<string, unknown>) => Object.keys(o).map(k => k + '=?').join(', ');

// validate the line fields present in b; full = title is required
function lineFields(b: any, full: boolean) {
  const o: Record<string, string | number | null> = {};
  if (full || b.title !== undefined) {
    const t = cleanName(b.title, 80);
    if (!t) fail(400, 'title', 'Give this item a title.');
    o.title = t;
  }
  if (b.category !== undefined) { if (!CATEGORIES.includes(b.category)) fail(400, 'category', 'Pick a category.'); o.category = b.category; }
  if (b.cur !== undefined && b.cur !== null) { if (!validCur(b.cur)) fail(400, 'cur', 'Pick a currency.'); o.cur = b.cur; }
  for (const k of ['planned_c', 'actual_c']) if (b[k] !== undefined) {
    if (b[k] !== null && !amount(b[k], 0)) fail(400, k, 'Enter a valid amount.');
    o[k] = b[k];
  }
  if (b.note !== undefined) o.note = cleanNote(b.note, 300) || null;
  return o;
}

function payFields(b: any, full: boolean) {
  const o: Record<string, string | number | null> = {};
  if (full || b.amount_c !== undefined) { if (!amount(b.amount_c, 1)) fail(400, 'amount_c', 'Enter an amount above zero.'); o.amount_c = b.amount_c; }
  if (b.label !== undefined) o.label = cleanName(b.label, 60);
  if (b.due !== undefined && b.due !== null && b.due !== '') { if (!realDate(b.due)) fail(400, 'due', 'Pick a valid date.'); o.due = b.due; }
  else if (b.due !== undefined) o.due = null;
  if (b.paid !== undefined) o.paid_at = b.paid ? now() : null;
  return o;
}
// paid_at = COALESCE(paid_at, ?): marking a paid payment paid again (another device) keeps its date
const SETPAY = (o: Record<string, unknown>) => Object.keys(o).map(k => k === 'paid_at' && o[k] !== null ? 'paid_at = COALESCE(paid_at, ?)' : k + ' = ?').join(', ');

// Queue the R2 keys of matching receipts for deletion, hand back their bytes, drop the rows.
// where 'line' = all receipts of line `value`; 'id' = the one receipt `value`.
// A D1 batch can't feed RETURNING into the next statement, so read first, then return the writes to batch.
export async function releaseReceipts(env: Env, where: 'line' | 'id', value: string, eventId: string): Promise<D1PreparedStatement[]> {
  const col = where === 'line' ? 'line_id' : 'id';
  const rows = (await env.DB.prepare(`SELECT id, r2_key, size, created_at FROM receipts WHERE ${col}=? AND event_id=?`).bind(value, eventId).all<{ id: string; r2_key: string; size: number; created_at: number }>()).results;
  if (!rows.length) return [];
  return [
    ...rows.map(r => env.DB.prepare('INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) VALUES (?, ?)').bind(r.r2_key, r.created_at + 31 * 86400)),
    // sized from the rows still there when the batch runs: a double tap's second batch finds none and gives back nothing (at most 10 ids: the per-line cap)
    env.DB.prepare(`UPDATE events SET bytes_reserved = MAX(0, bytes_reserved - (SELECT COALESCE(SUM(size), 0) FROM receipts WHERE event_id=?1 AND id IN (${rows.map((_, i) => '?' + (i + 2)).join(',')}))) WHERE id=?1`).bind(eventId, ...rows.map(r => r.id)),
    env.DB.prepare(`DELETE FROM receipts WHERE event_id=? AND id IN (${rows.map(() => '?').join(',')})`).bind(eventId, ...rows.map(r => r.id)),
  ];
}

// Shared currency-change rule for a line (budget PATCH and supplier price). Returns true when `cur` differs from the effective currency.
export async function curChange(c: Ctx, ev: { home_cur?: string | null }, line: { id: string; cur: string | null }, cur: unknown, amountsSent: boolean) {
  if (cur === undefined || cur === (line.cur ?? ev.home_cur ?? 'USD')) return false;
  // a new currency makes the old amounts meaningless: they must be re-sent
  if (!amountsSent) fail(400, 'amounts', 'Re-enter the amounts in the new currency.');
  if (await c.env.DB.prepare('SELECT 1 FROM payments WHERE line_id=?').bind(line.id).first()) fail(409, 'has_payments', 'Remove its payments first, or keep the currency.');
  return true;
}

const RECEIPT_MAX = 10_000_000;
// type by magic bytes, never the client's content-type
export function sniff(b: Uint8Array) {
  const s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (s(0, 4) === '%PDF') return { ext: 'pdf', mime: 'application/pdf' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (s(0, 4) === '\x89PNG') return { ext: 'png', mime: 'image/png' };
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (s(4, 4) === 'ftyp' && ['heic', 'heix', 'mif1'].includes(s(8, 4))) return { ext: 'heic', mime: 'image/heic' };
  return null;
}

// POST /api/event/budget/lines/:id/receipts, raw body (routed before the JSON loop)
export async function receiptUpload(req: Request, env: Env, lineId: string): Promise<Response> {
  const ev = await admin({ req, env, body: {}, params: [lineId] }), DB = env.DB;
  if (!await DB.prepare('SELECT 1 FROM budget_lines WHERE id=? AND event_id=?').bind(lineId, ev.id).first()) notFound();
  const tooBig = () => fail(413, 'too_big', 'Files can be up to 10 MB.');
  if (Number(req.headers.get('content-length')) > RECEIPT_MAX) tooBig();
  await hourly(env, 'receipt:' + ev.id, 30);
  const n = (await DB.prepare('SELECT COUNT(*) n, COALESCE(SUM(line_id=?), 0) l FROM receipts WHERE event_id=?').bind(lineId, ev.id).first<{ n: number; l: number }>())!;
  if (n.l >= 10) fail(409, 'too_many_receipts', 'That is 10 receipts on this item already.');
  if (n.n >= 100) fail(409, 'too_many_receipts', 'That is 100 receipts already.');
  const body = await req.arrayBuffer(), size = body.byteLength;
  if (size > RECEIPT_MAX) tooBig();
  const t = sniff(new Uint8Array(body, 0, Math.min(size, 16)));
  if (!t) return fail(415, 'type', 'Add a photo or a PDF.');
  let raw = '';
  try { raw = decodeURIComponent(req.headers.get('x-file-name') || ''); } catch { /* bad encoding: fall back */ }
  const name = cleanName(raw, 120) || 'receipt';

  const q = await DB.prepare('UPDATE events SET bytes_reserved = bytes_reserved + ?1 WHERE id=?2 AND bytes_reserved + ?1 <= ?3').bind(size, ev.id, QUOTA).run();
  if (!q.meta.changes) fail(413, 'quota_reached', 'Your storage is full.');
  const release = DB.prepare('UPDATE events SET bytes_reserved = MAX(0, bytes_reserved - ?) WHERE id=?').bind(size, ev.id);
  const id = photoId(), key = `events/${ev.id}/${id}.receipt.${t.ext}`, at = now();
  let ok = false;
  try { ok = (await r2Put(env, key, body, { 'content-type': t.mime, 'x-amz-meta-event-id': ev.id, 'x-amz-meta-created-at': String(at) })).ok; } catch { /* network: same as a failed PUT */ }
  if (!ok) { await release.run(); fail(502, 'r2_put', "Couldn't save that file. Try again."); }
  // guarded: the line may have been deleted while we were uploading
  const ins = await DB.prepare(`INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE EXISTS (SELECT 1 FROM budget_lines WHERE id=?3 AND event_id=?2)`)
    .bind(id, ev.id, lineId, key, name, t.mime, size, at).run();
  if (!ins.meta.changes) {
    await DB.batch([DB.prepare('INSERT OR IGNORE INTO pending_deletes (r2_key, not_before) VALUES (?, ?)').bind(key, at + 31 * 86400), release]);
    notFound();
  }
  return json({ id });
}

// daily ECB rates via frankfurter; null on any failure
export async function fetchRates(env: Env): Promise<Rates | null> {
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?base=EUR', { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const j: any = await res.json();
    if (typeof j?.date !== 'string' || !j.rates || typeof j.rates !== 'object' || !Object.values(j.rates).every(v => typeof v === 'number')) return null;
    const rates: Rates = { base: 'EUR', day: j.date, rates: j.rates };
    await env.DB.prepare('INSERT INTO fx (id, day, json) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET day=excluded.day, json=excluded.json').bind(rates.day, JSON.stringify(rates)).run();
    return rates;
  } catch { return null; }
}
export async function getRates(env: Env): Promise<Rates | null> {
  const row = await env.DB.prepare('SELECT json FROM fx WHERE id=1').first<{ json: string }>();
  return row ? JSON.parse(row.json) : fetchRates(env);
}

export function registerBudget(on: (m: string, p: string, h: (c: Ctx) => Promise<Response>) => void) {
  const ownLine = (c: Ctx, id: string, evId: string) => c.env.DB.prepare('SELECT id, cur, planned_c, actual_c FROM budget_lines WHERE id=? AND event_id=?').bind(id, evId).first<any>();

  on('GET', '/api/event/budget', async c => {
    const ev = await admin(c), DB = c.env.DB;
    const all = (sql: string) => DB.prepare(sql).bind(ev.id).all<any>().then(r => r.results);
    return json({
      home_cur: ev.home_cur ?? null, email: ev.email,
      lines: await all(`SELECT ${LINE_COLS} FROM budget_lines WHERE event_id=? ORDER BY rowid`),
      payments: await all('SELECT id, line_id, label, amount_c, due, paid_at FROM payments WHERE event_id=? ORDER BY rowid'),
      receipts: await all('SELECT id, line_id, name, content_type, size, created_at FROM receipts WHERE event_id=? ORDER BY rowid'),
      rates: await getRates(c.env),
    });
  });

  on('PUT', '/api/event/budget/home', async c => {
    const ev = await admin(c), cur = c.body.cur;
    if (!validCur(cur)) fail(400, 'cur', 'Pick a currency.');
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE events SET home_cur=? WHERE id=?').bind(cur, ev.id),
      c.env.DB.prepare('UPDATE budget_lines SET cur=? WHERE event_id=? AND cur IS NULL').bind(cur, ev.id),
    ]);
    return json({ ok: true });
  });

  on('POST', '/api/event/budget/lines', async c => {
    const ev = await admin(c), o = lineFields(c.body, true);
    if ((await c.env.DB.prepare('SELECT COUNT(*) n FROM budget_lines WHERE event_id=?').bind(ev.id).first<{ n: number }>())!.n >= 200) fail(409, 'too_many_lines', 'That is 200 budget lines already.');
    const id = randId(16), row = { id, event_id: ev.id, category: 'other', cur: ev.home_cur ?? null, planned_c: null, actual_c: null, note: null, ...o };
    const keys = Object.keys(row);
    await c.env.DB.prepare(`INSERT INTO budget_lines (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(',')})`).bind(...Object.values(row)).run();
    return json({ id });
  });

  on('PATCH', '/api/event/budget/lines/:id', async c => {
    const ev = await admin(c), cur = await ownLine(c, c.params[0], ev.id);
    if (!cur) notFound();
    const o = lineFields(c.body, false);
    await curChange(c, ev, cur, o.cur, c.body.planned_c !== undefined && c.body.actual_c !== undefined);
    if (Object.keys(o).length) await c.env.DB.prepare(`UPDATE budget_lines SET ${SET(o)} WHERE id=? AND event_id=?`).bind(...Object.values(o), cur.id, ev.id).run();
    return json({ ok: true });
  });

  on('DELETE', '/api/event/budget/lines/:id', async c => {
    const ev = await admin(c), DB = c.env.DB;
    if (!await ownLine(c, c.params[0], ev.id)) notFound();
    await DB.batch([
      ...await releaseReceipts(c.env, 'line', c.params[0], ev.id),
      DB.prepare('DELETE FROM payments WHERE line_id=? AND event_id=?').bind(c.params[0], ev.id),
      DB.prepare('DELETE FROM budget_lines WHERE id=? AND event_id=?').bind(c.params[0], ev.id),
    ]);
    return json({ ok: true });
  });

  on('GET', '/api/event/budget/receipts/:id', async c => {
    const ev = await admin(c);
    const r = await c.env.DB.prepare('SELECT r2_key, name, content_type FROM receipts WHERE id=? AND event_id=?').bind(c.params[0], ev.id).first<{ r2_key: string; name: string; content_type: string }>();
    if (!r) notFound();
    return json({ url: await mediaUrl(c.env, r!.r2_key, r!.content_type, r!.name, 'inline', 300) });
  });

  on('DELETE', '/api/event/budget/receipts/:id', async c => {
    const ev = await admin(c), st = await releaseReceipts(c.env, 'id', c.params[0], ev.id);
    if (!st.length) notFound();
    await c.env.DB.batch(st);
    return json({ ok: true });
  });

  on('POST', '/api/event/budget/payments', async c => {
    const ev = await admin(c), DB = c.env.DB, o = payFields(c.body, true);
    if (typeof c.body.line_id !== 'string' || !await ownLine(c, c.body.line_id, ev.id)) notFound();
    if ((await DB.prepare('SELECT COUNT(*) n FROM payments WHERE line_id=?').bind(c.body.line_id).first<{ n: number }>())!.n >= 20) fail(409, 'too_many_payments', 'That is 20 payments on this item already.');
    const id = randId(16), row = { id, event_id: ev.id, line_id: c.body.line_id, label: '', due: null, paid_at: null, ...o }, keys = Object.keys(row);
    await DB.prepare(`INSERT INTO payments (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(',')})`).bind(...Object.values(row)).run();
    return json({ id });
  });

  on('PATCH', '/api/event/budget/payments/:id', async c => {
    const ev = await admin(c), o = payFields(c.body, false);
    if (!await c.env.DB.prepare('SELECT 1 FROM payments WHERE id=? AND event_id=?').bind(c.params[0], ev.id).first()) notFound();
    if (Object.keys(o).length) await c.env.DB.prepare(`UPDATE payments SET ${SETPAY(o)} WHERE id=? AND event_id=?`).bind(...Object.values(o), c.params[0], ev.id).run();
    return json({ ok: true });
  });

  on('DELETE', '/api/event/budget/payments/:id', async c => {
    const ev = await admin(c);
    if (!await c.env.DB.prepare('SELECT 1 FROM payments WHERE id=? AND event_id=?').bind(c.params[0], ev.id).first()) notFound();
    await c.env.DB.prepare('DELETE FROM payments WHERE id=? AND event_id=?').bind(c.params[0], ev.id).run();
    return json({ ok: true });
  });
}
