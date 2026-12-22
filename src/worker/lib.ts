import { AwsClient } from 'aws4fetch';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  RL_FAIL: RateLimit;
  RL_UPLOAD: RateLimit;
  APP_URL: string; R2_ACCOUNT_ID: string; R2_BUCKET: string;
  MAIL_FROM: string; SUPPORT_EMAIL: string; STRIPE_PRICE: string; STRIPE_PRICE_FULL: string; STRIPE_PRICE_UPGRADE: string;
  PEPPER: string;
  R2_ACCESS_KEY_ID: string; R2_SECRET_ACCESS_KEY: string;
  STRIPE_SECRET_KEY: string; STRIPE_WEBHOOK_SECRET: string;
  RESEND_API_KEY?: string; TURNSTILE_SECRET: string; OPERATOR_EMAIL: string;
  RESEND_WEBHOOK_SECRET?: string; // bounces and complaints on invitation emails (invites.ts); absent = the webhook refuses everything
  ANTHROPIC_API_KEY?: string; // call-times agent (draft.ts); absent = the button is hidden
  ANTHROPIC_MODEL?: string; // call-times agent model id; absent = draft.ts MODEL
  STRIPE_PRICE_PLANNER?: string; STRIPE_PRICE_VENUE?: string; // monthly business plans; absent = checkout answers 503
  TYPESAFE_API_KEY?: string; // Jev for Replay; absent = the toggle is hidden and nothing is sent
}
interface RateLimit { limit(o: { key: string }): Promise<{ success: boolean }> }

export type Event = {
  id: string; names: string; date: string; email: string; guest_code: string; admin_code_hash: string; created_at: number;
  paid_at: number | null; expires_at: number | null; stripe_payment_intent: string | null; refunded_pi: string | null;
  prev_email: string | null; email_changed_at: number | null; bytes_reserved: number;
  frozen_at: number | null; blocked_at: number | null; exported_at: number | null;
  delete_requested_at: number | null; deleting_at: number | null; deleted_at: number | null;
  guests_can_view: number; seating_json: string | null; first_photo_at: number | null;
  home_cur: string | null; mood_link?: string | null;
  poses_json: string | null; poses_on: number;
  plan: "photos" | "full" | null; upgrade_pi: string | null; refunded_upgrade_pi: string | null; venue: string | null; tz: string | null; lang: string;
  coord_name: string | null; coord_phone: string | null; lat: number | null; lon: number | null; who: "couple" | "planner" | "venue" | null; undo_json: string | null;
  show_token: string | null; show_seen_at: number | null;
  mcp_hash: string | null; mcp_used_at: number | null; mcp_calls: number; mcp_first_at: number | null;
  call_draft_json: string | null; call_draft_at: number | null;
  jev_on?: number; jev_on_at?: number | null; hub_json?: string | null; hub_published_at?: number | null; cast_json?: string | null;
  org_id?: string | null; is_template?: number; org_album?: number; admin_seen_at?: number | null;
  invite_json?: string | null; email_verified_at?: number | null; invite_paused_at?: number | null;
};

export const DAY = 86400;
export const now = () => Math.floor(Date.now() / 1000);

// ---- codes ----
export const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function genCode(n: number) {
  // rejection sampling keeps every character equally likely
  const out: string[] = [];
  while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && out.length < n) out.push(ALPHA[b % 31]);
  return out.join('');
}
export const norm = (s: string) => s.toUpperCase().replace(/[\s-]/g, '');
export const fmtAdmin = (c: string) => c.match(/.{1,4}/g)!.join('-');

const B32 = '0123456789abcdefghijklmnopqrstuv';
export const randId = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => B32[b & 31]).join('');
// time-ordered: fixed-width ms timestamp, so ORDER BY id == insertion order
export const photoId = () => Date.now().toString(32).padStart(10, '0') + randId(14);

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const hmacKey = (secret: string, usage: KeyUsage[]) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usage);
export async function hmacHex(secret: string, msg: string) {
  return hex(await crypto.subtle.sign('HMAC', await hmacKey(secret, ['sign']), enc.encode(msg)));
}
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---- event state (backend §3) ----
export type State = 'deleted' | 'delete_requested' | 'frozen' | 'unpaid' | 'expired' | 'open';
export function stateOf(e: Event, t = now()): State {
  if (e.deleted_at || e.deleting_at || e.blocked_at) return 'deleted';
  if (e.delete_requested_at) return 'delete_requested';
  if (e.frozen_at) return 'frozen';
  if (!e.paid_at) return 'unpaid';
  if (t >= (e.expires_at ?? 0)) return 'expired';
  return 'open';
}
export const dateEpoch = (d: string) => Math.floor(Date.parse(d + 'T00:00:00Z') / 1000);
export function validDate(d: unknown, t = now()): d is string {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const e = dateEpoch(d);
  return Number.isFinite(e) && e <= t + 2 * 365 * DAY && e >= t - 5 * 365 * DAY;
}
export const expiryFor = (paidAt: number, date: string) => Math.max(paidAt, dateEpoch(date)) + 365 * DAY;

// ---- uploads ----
const TYPES: Record<string, { mime: string; ext: string; video?: boolean; audio?: boolean }> = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' }, jpg: { mime: 'image/jpeg', ext: 'jpg' }, png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' }, gif: { mime: 'image/gif', ext: 'gif' }, heic: { mime: 'image/heic', ext: 'heic' },
  heif: { mime: 'image/heif', ext: 'heif' }, mp4: { mime: 'video/mp4', ext: 'mp4', video: true },
  mov: { mime: 'video/quicktime', ext: 'mov', video: true }, quicktime: { mime: 'video/quicktime', ext: 'mov', video: true },
};
// Voice notes (Replay): keyed on the full type, so video/webm is never taken for audio
const AUDIO: Record<string, { mime: string; ext: string; video?: boolean; audio?: boolean }> = { 'audio/mp4': { mime: 'audio/mp4', ext: 'm4a', audio: true }, 'audio/webm': { mime: 'audio/webm', ext: 'webm', audio: true } };
export function fileType(name: string, type: string) {
  const t = (type || '').split(';')[0].trim().toLowerCase(), ext = (name.split('.').pop() || '').toLowerCase();
  if (AUDIO[t]) return AUDIO[t];
  const sub = /^(image|video)\/([a-z0-9.+-]+)$/.exec(t)?.[2];
  return TYPES[sub ?? ''] ?? TYPES[ext] ?? (ext === 'm4a' && !t ? AUDIO['audio/mp4'] : null);
}
export const MAX_AUDIO = 5e6, MAX_IMAGE = 50e6, MAX_VIDEO = 1e9, MAX_THUMB = 2e6, QUOTA = 100e9;
// Couple's pose ideas: up to 5, control chars stripped, whitespace collapsed, cut by code point (never splits an emoji).
// Keeps < and > (React escapes them; "<3" should survive). null = none, so guests get the built-in examples.
export function cleanPoses(v: unknown): string | null {
  if (!Array.isArray(v) || v.length > 5 || v.some(s => typeof s !== 'string')) fail(400, 'poses', 'Up to 5 ideas.');
  const out = (v as string[]).map(s => [...s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 100).join('').trim()).filter(Boolean);
  return out.length ? JSON.stringify(out) : null;
}
export const cleanName = (s: unknown, max = 40) => typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
// Supplier task note: keeps line breaks (CRLF -> LF, 3+ newlines -> 2), strips other control chars, keeps < and >, cut by code point.
export const cleanNote = (v: unknown, max = 300) => typeof v !== 'string' ? '' :
  [...v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim()].slice(0, max).join('').trim();
export const safeFile = (s: string) => s.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 40) || 'guest';

// width and height from the PNG IHDR or the first JPEG SOF segment; null when unreadable
// the one image-size reader: business logos and Jev thumbnails
export function imageSize(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b[0] === 0x89) return b.length >= 24 && String.fromCharCode(...b.subarray(12, 16)) === 'IHDR' ? [v.getUint32(16), v.getUint32(20)] : null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const mk = b[i + 1];
    if (mk === 0xff) { i++; continue; }
    if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
    const len = v.getUint16(i + 2);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
// ---- R2 over the S3 API (path-style, backend §1) ----
const aws = (env: Env, retries?: number) => new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: 's3', region: 'auto', retries });
export const r2Url = (env: Env, key: string) => `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
export async function presign(env: Env, method: 'GET' | 'PUT', key: string, opts: { ttl?: number; headers?: Record<string, string>; query?: Record<string, string>; datetime?: string } = {}) {
  const u = new URL(r2Url(env, key));
  u.searchParams.set('X-Amz-Expires', String(opts.ttl ?? 900));
  for (const [k, v] of Object.entries(opts.query ?? {})) u.searchParams.set(k, v);
  const req = await aws(env).sign(new Request(u, { method, headers: opts.headers }), { aws: { signQuery: true, allHeaders: true, ...(opts.datetime && { datetime: opts.datetime }) } });
  return req.url;
}
export async function r2(env: Env, method: 'HEAD' | 'GET' | 'DELETE', key: string) {
  return aws(env).fetch(r2Url(env, key), { method });
}
export async function r2Put(env: Env, key: string, body: ArrayBuffer, headers: Record<string, string>) {
  // the user is waiting: 2 quick retries, not aws4fetch's default 10 with backoff
  return aws(env, 2).fetch(r2Url(env, key), { method: 'PUT', body, headers });
}
export async function r2List(env: Env, prefix: string, startAfter = '') {
  const u = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}`);
  u.searchParams.set('list-type', '2'); u.searchParams.set('prefix', prefix); u.searchParams.set('max-keys', '1000');
  if (startAfter) u.searchParams.set('start-after', startAfter);
  const r = await aws(env).fetch(u);
  if (!r.ok) throw new Error('r2 list ' + r.status);
  const xml = await r.text();
  return { keys: [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map(m => m[1].replace(/&amp;/g, '&')), more: xml.includes('<IsTruncated>true') };
}
export function mediaUrl(env: Env, key: string, mime: string, filename: string, disposition: 'attachment' | 'inline' = 'attachment', ttl = 3600, datetime?: string, cache?: string) {
  const m = /^(.*)\.([A-Za-z0-9]{1,5})$/.exec(filename); // keep the extension: safeFile strips dots
  const file = m ? `${safeFile(m[1])}.${m[2]}` : safeFile(filename);
  return presign(env, 'GET', key, { ttl, datetime, query: { 'response-content-type': mime, 'response-content-disposition': `${disposition}; filename="${file}"`, ...(cache && { 'response-cache-control': cache }) } });
}

// ---- http ----
export const json = (data: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...extra } });
export class HttpError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
export const fail = (status: number, code: string, message: string): never => { throw new HttpError(status, code, message); };
export const OFFLINE = "Couldn't reach Toast Roll. Check your connection and try again.";

// the body as text, refused once it passes max bytes, so a huge or chunked body is never held in memory whole
export async function readText(req: Request, max = 300_000) {
  if (Number(req.headers.get('content-length')) > max) fail(413, 'too_large', 'That request is too large.');
  if (!req.body) return '';
  const reader = req.body.getReader(), dec = new TextDecoder();
  let out = '';
  for (let n = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return out + dec.decode();
    if ((n += value.byteLength) > max) { await reader.cancel(); fail(413, 'too_large', 'That request is too large.'); }
    out += dec.decode(value, { stream: true });
  }
}
// the sign-in code from "Authorization: Bearer <code>", normalised (spaces, dashes, case)
export const bearer = (req: Request) => norm((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''));
export function ipKey(req: Request) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h; // expand "::" to its zero groups
  return full.slice(0, 4).map(g => (parseInt(g, 16) || 0).toString(16)).join(':') + '::/64';
}
// fixed-window hourly limiter in D1 (backend §5); step: how much this call counts (bytes, for upload claims)
export async function hourly(env: Env, key: string, max: number, window = 3600, step = 1) {
  const w = now() - (now() % window);
  const r = await env.DB.prepare(`INSERT INTO rl (key, window_start, count) VALUES (?1, ?2, ?3)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = ?2 THEN count + ?3 ELSE ?3 END, window_start = ?2
    RETURNING count`).bind(key, w, step).first<{ count: number }>();
  if ((r?.count ?? 0) > max) fail(429, 'too_many', 'Too many attempts. Wait a while and try again.');
}
// read-only: 429 when this window already holds max counts (the next hourly() would go over); counts nothing
export async function hourlyFull(env: Env, key: string, max: number, window = 3600) {
  const w = now() - (now() % window);
  const r = await env.DB.prepare('SELECT count FROM rl WHERE key=? AND window_start=?').bind(key, w).first<{ count: number }>();
  if ((r?.count ?? 0) >= max) fail(429, 'too_many', 'Too many attempts. Wait a while and try again.');
}

// ---- email (Resend) ----
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// one branded layout for every email; the plain-text part stays for clients that want it
export function emailHtml(env: Env, subject: string, text: string, cta?: { url: string; label: string }) {
  const para = (p: string) => /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(p.trim())
    ? `<p style="margin:24px 0;padding:16px;background:#f6f6f4;border:1px solid #2c2c26;font:500 24px/1.2 'Courier New',monospace;letter-spacing:.12em;text-align:center">${esc(p.trim())}</p>`
    : `<p style="margin:0 0 16px">${esc(p).replace(/https?:\/\/\S+/g, u => `<a href="${u}" style="color:#2c2c26;word-break:break-all">${u}</a>`).replace(/\n/g, '<br>')}</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f6f6f4;color:#2c2c26;font:15px/1.6 -apple-system,'Segoe UI',Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f4"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #d9d9d3">
<tr><td style="padding:20px 28px;border-bottom:1px solid #d9d9d3;font:500 13px 'Courier New',monospace;letter-spacing:.1em;text-transform:uppercase">&#9635; Toast Roll</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 20px;font:400 26px/1.2 Georgia,'Times New Roman',serif">${esc(subject)}</h1>
${text.split(/\n{2,}/).map(para).join('\n')}
<p style="margin:28px 0 0"><a href="${esc(cta?.url ?? env.APP_URL + '/admin')}" style="display:inline-block;background:#2c2c26;color:#ffffff;padding:12px 20px;text-decoration:none;font:500 13px 'Courier New',monospace;letter-spacing:.08em;text-transform:uppercase">${esc(cta?.label ?? 'Open your dashboard')}</a></p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #d9d9d3;font-size:12px;color:#77776d">Questions? Reply to this email or write to <a href="mailto:${env.SUPPORT_EMAIL}" style="color:#77776d">${env.SUPPORT_EMAIL}</a>.</td></tr>
</table></td></tr></table></body></html>`;
}

// extra: Resend fields such as headers (List-Unsubscribe) and tags (invites.ts finds the invitation from a bounce)
export async function sendEmail(env: Env, to: string, subject: string, text: string, cta?: { url: string; label: string }, replyTo?: string | null, extra?: { headers?: Record<string, string>; tags?: { name: string; value: string }[] }): Promise<boolean> {
  const body = `${text}\n\nQuestions? ${env.SUPPORT_EMAIL}\n${cta?.url ?? env.APP_URL + '/admin'}`;
  if (!env.RESEND_API_KEY) {
    // a live site with the key missing: never log the body (admin codes, sign-in and supplier links), and say it wasn't sent
    if (env.APP_URL.startsWith('https://')) { console.log(JSON.stringify({ email_failed: 'no_key', subject })); return false; }
    console.log(JSON.stringify({ dev_email: { to, reply_to: replyTo || env.SUPPORT_EMAIL, subject, body } })); return true; // local dev and tests read the mail here
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to, reply_to: replyTo || env.SUPPORT_EMAIL, subject, text: body, html: emailHtml(env, subject, text, cta), ...extra }),
    });
    if (!r.ok) console.log(JSON.stringify({ email_failed: r.status, subject }));
    return r.ok;
  } catch { console.log(JSON.stringify({ email_failed: 'network', subject })); return false; }
}
export const operator = (env: Env, subject: string, text: string) => sendEmail(env, env.OPERATOR_EMAIL, `[ops] ${subject}`, text);

export async function turnstileOk(env: Env, token: unknown, ip: string) {
  if (typeof token !== 'string' || !token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, ...(ip && { remoteip: ip }) }),
  });
  return ((await r.json()) as { success: boolean }).success;
}
