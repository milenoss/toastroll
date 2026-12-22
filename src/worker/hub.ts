// Guest page
import { fail, cleanNote, type Event } from './lib';
import { planDays } from './dayapi';

export type Hub = { wear?: string; stay?: string; rsvp?: string; fund?: string };

// only https links, no user:pass@, so a guest never lands on javascript:, data: or a look-alike login
export function okLink(v: string) {
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && v.length <= 300; } catch { return false; }
}

export function cleanHub(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(400, 'hub', 'Something went wrong saving your guest page.');
  const b = v as Record<string, unknown>, o: Hub = {};
  for (const k of ['wear', 'stay'] as const) { const t = cleanNote(b[k], 500); if (t) o[k] = t; }
  for (const k of ['rsvp', 'fund'] as const) {
    const t = typeof b[k] === 'string' ? (b[k] as string).trim() : '';
    if (t && !okLink(t)) fail(400, k, `${k === 'rsvp' ? 'RSVP' : 'Honeymoon fund'}: use a link that starts with https://`);
    if (t) o[k] = t;
  }
  return Object.keys(o).length ? JSON.stringify(o) : null;
}

const mapLink = (ev: Event) => ev.lat != null && ev.lon != null ? `https://www.google.com/maps/search/?api=1&query=${ev.lat},${ev.lon}`
  : ev.venue ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.venue)}` : null;

// built field by field: nothing from suppliers, tasks, cues, budget, seating, plan B notes or handovers
export async function guestHub(DB: D1Database, ev: Event) {
  const rows = (await DB.prepare("SELECT day, start_min, len_min, title, CASE WHEN planb_on=1 AND outdoor=1 AND planb IS NOT NULL THEN planb ELSE place END AS place FROM moments WHERE event_id=? AND guest=1 AND buffer=0 ORDER BY day, start_min")
    .bind(ev.id).all<{ day: string; start_min: number; len_min: number; title: string; place: string | null }>()).results;
  const names = new Map((await planDays(DB, ev)).map(d => [d.day, d.name]));
  const h: Hub = JSON.parse(ev.hub_json || '{}');
  // a couple using Toast Roll invitations: guests reply with their own link, not a shared one
  const personal = !!(await DB.prepare('SELECT 1 FROM invites WHERE event_id=? LIMIT 1').bind(ev.id).first());
  return {
    wear: h.wear ?? null, stay: h.stay ?? null, rsvp: personal ? null : h.rsvp ?? null, rsvp_personal: personal, fund: h.fund ?? null,
    venue: ev.venue, map: mapLink(ev), tz: ev.tz,
    schedule: rows.map(m => ({ day: m.day, day_name: names.get(m.day) ?? null, start_min: m.start_min, len_min: m.len_min, title: m.title, place: m.place })),
  };
}

// publishing an empty page would show guests nothing new
export async function hubHasContent(DB: D1Database, ev: Event) {
  if (ev.venue || ev.hub_json) return true;
  return !!(await DB.prepare('SELECT 1 FROM moments WHERE event_id=? AND guest=1 AND buffer=0 LIMIT 1').bind(ev.id).first());
}
