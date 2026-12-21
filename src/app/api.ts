// Thin fetch wrapper. Errors carry the user-facing message from the server (backend §4).
export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

const KEY = 'toastroll.admin';
export const adminCode = {
  get: () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } },
  set: (c: string) => { try { localStorage.setItem(KEY, c); } catch {} },
  clear: () => { try { localStorage.removeItem(KEY); } catch {} },
};
// First page of this visit and who sent it. Known paths only, so no code or token is ever kept.
export function visitSrc(path: string, referrer: string, known: string[]) {
  const page = path === '/' || path === '/new' || known.includes(path) ? path : /^\/e(\/|$)/.test(path) ? '/e' : /^\/admin(\/|$)/.test(path) ? '/admin' : /^\/s\/[^/]+$/.test(path) ? '/s' : '/other';
  let from = 'direct';
  try { from = referrer ? new URL(referrer).hostname.replace(/^www\./, '') || 'direct' : 'direct'; } catch {}
  return `${page} ← ${from === 'toastroll.com' ? 'direct' : from}`;
}
const SRC = 'toastroll.src';
export const visit = {
  get: () => { try { return sessionStorage.getItem(SRC) || undefined; } catch { return undefined; } },
  start: (src: string) => { try { if (!sessionStorage.getItem(SRC)) sessionStorage.setItem(SRC, src); } catch {} },
};
// Business members: code kept like the couple's; the wedding being opened lives per tab
const MKEY = 'toastroll.member', MEV = 'toastroll.member.event';
export const member = {
  get: () => { try { return localStorage.getItem(MKEY) || ''; } catch { return ''; } },
  set: (c: string) => { try { localStorage.setItem(MKEY, c); } catch {} },
  clear: () => { try { localStorage.removeItem(MKEY); sessionStorage.removeItem(MEV); } catch {} },
  event: () => { try { return sessionStorage.getItem(MEV) || ''; } catch { return ''; } },
  open: (id: string) => { try { sessionStorage.setItem(MEV, id); } catch {} },
  close: () => { try { sessionStorage.removeItem(MEV); } catch {} },
  active: () => !!(member.get() && member.event()), // this tab is a member inside one wedding
};
export const fmtAdmin = (c: string) => (c.match(/.{1,4}/g) || []).join('-');

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: Blob; admin?: boolean; member?: boolean; headers?: Record<string, string>; keepalive?: boolean; timeout?: number } = {}): Promise<T> {
  let res: Response;
  // admin calls inside a member's wedding go out with the member code and the wedding id
  const auth: Record<string, string> | undefined = opts.member ? { authorization: 'Bearer ' + member.get() }
    : opts.admin && member.active() ? { authorization: 'Bearer ' + member.get(), 'x-event': member.event() }
    : opts.admin ? { authorization: 'Bearer ' + adminCode.get() } : undefined;
  try {
    res = await fetch('/api' + path, {
      method: opts.method || (opts.body || opts.raw ? 'POST' : 'GET'),
      headers: { ...(opts.body !== undefined && { 'content-type': 'application/json' }), ...auth, ...opts.headers },
      body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined), keepalive: opts.keepalive,
      // a dead or captive network must fail, not hang a guest's upload slot forever. Files (raw) and the AI draft (timeout: 0) may take longer
      signal: !opts.raw && opts.timeout !== 0 && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(opts.timeout ?? 30_000) : undefined,
    });
  } catch (e) {
    if ((e as Error)?.name === 'TimeoutError' && opts.method !== 'GET' && (opts.method || opts.body !== undefined)) throw new ApiError(0, 'timeout', "No answer yet. It may have saved: reload the page and check before trying again.");
    throw new ApiError(0, 'offline', "Couldn't reach Toast Roll. Check your connection and try again.");
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'server', data.message || 'Something went wrong. Try again.');
  return data as T;
}

export type EventSummary = {
  names: string; date: string; email: string; state: 'deleted' | 'delete_requested' | 'frozen' | 'unpaid' | 'expired' | 'open';
  guest_code: string; paid_at: number | null; expires_at: number | null; guests_can_view: boolean; refundable: boolean; delete_requested_at: number | null;
  poses: string[]; poses_on: boolean; jev_on?: boolean; jev_available?: boolean;
  hub?: { wear?: string; stay?: string; rsvp?: string; fund?: string }; hub_published?: boolean;
  cast?: import('../shared/cast').Cast | null;
  plan: 'photos' | 'full' | null; venue: string | null; tz: string | null; lang: string;
  coord_name: string | null; coord_phone: string | null; who: 'couple' | 'planner' | 'venue' | null; show_token: string | null;
  mcp_on: boolean; mcp_used_at: number | null; mcp_calls: number; mcp_first_at: number | null;
  org?: { name: string }; brand?: import('./brand').Brand; org_album?: boolean; member?: boolean; is_template?: boolean; // business weddings
};
export type Photo = { id: string; by: string | null; type: string; size: number; created_at: number; hidden: boolean; name: string; url: string; thumb: string | null };

export const longDate = (d: string | number) =>
  new Date(typeof d === 'number' ? d * 1000 : d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const SUPPORT = 'hello@toastroll.com';
export const OPERATOR = 'Milen Khanal'; // who runs Toast Roll: terms and privacy. Change here if a company takes over.
export const BOOKING = 'https://cal.com/toastroll-f98glv/15min';
export const PRO_FREE = 'If you plan weddings professionally, your first one is on us. Toast Roll checks each planner and venue signup and unlocks everything, usually within one working day. Please don’t pay in the meantime.';
// GET /api/event/weather (worker/weather.ts): metric values, unrounded; times in venue-local minutes
export type Warning = { moment_id: string; kind: 'rain' | 'wind' | 'hot' | 'cold'; value: number; planb: boolean };
export type DaySummary = { tmax: number; rain_mm: number; rain_from: number | null; rain_to: number | null; wind_max: number };
export type WeatherRes = { status: 'locked' | 'nolocation' | 'past' | 'unavailable' } | { status: 'later'; opens_on: string }
  | { status: 'ok'; units: 'us' | 'metric'; updated_at: number; stale: boolean; days: { day: string; summary: DaySummary | null }[]; warnings: Warning[] };
