export type Moment = { id: string; day: string; start_min: number; planned_min: number; len_min: number; title: string; place: string | null; outdoor: number; fixed: number; planb: string | null; planb_on: number; buffer?: number; handover_from?: string | null; guest?: number };

export const wall = (day: string, min: number) => Date.parse(day + 'T00:00:00Z') / 60000 + min;

// one formatter per time zone: building one costs far more than using it, and Replay calls this once per photo
const fmts = new Map<string, Intl.DateTimeFormat>();
export function venueNow(tz: string, ms = Date.now()) {
  const p: Record<string, number> = {};
  let f = fmts.get(tz);
  if (!f) fmts.set(tz, f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }));
  for (const x of f.formatToParts(ms))
    if (x.type !== 'literal') p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 60000;
}

// epoch seconds as 24h HH:MM in tz, or the device's zone
export const doneTime = (sec: number, tz: string | null) => new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(sec * 1000);

export const finished = (m: Moment, now: number) => wall(m.day, m.start_min) + m.len_min <= now;

export type Moved = Moment & { delta: number };

// Running late: X and the non-fixed items after it on its day move later, in start order. Finished-by-the-clock items move too:
// when the day runs late they haven't really happened yet, and the couple picks X themselves. A day that's over (06:00 next morning) stays put.
// A buffer on the way soaks up what it can (moves by what's left, shrinks by what it took, so its end stays put);
// items after it move only by the rest. Running early (mins < 0) moves everything, buffers don't grow back.
export function shiftPlan(ms: Moment[], fromId: string, mins: number, now: number) {
  const from = ms.find(m => m.id === fromId);
  if (!from) return { moved: [] as Moved[], clashes: [] as string[], absorbed: [] as { title: string; took: number }[], left: mins };
  const later = ms.filter(m => m.day === from.day && m.start_min >= from.start_min && !m.fixed && now < wall(m.day, 360) + 1440)
    .sort((a, b) => a.start_min - b.start_min || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const moved: Moved[] = [], absorbed: { title: string; took: number }[] = [];
  let left = mins;
  for (const m of later) {
    if (!left) break;
    const took = mins > 0 && m.buffer && m.id !== fromId ? Math.min(left, m.len_min) : 0;
    moved.push({ ...m, start_min: m.start_min + left, len_min: m.len_min - took, delta: left });
    if (took) { absorbed.push({ title: m.title, took }); left -= took; }
  }
  const clashes: string[] = [];
  for (const n of moved) {
    const was = ms.find(m => m.id === n.id)!, oldEnd = was.start_min + was.len_min;
    for (const f of ms) // only a new overlap: the moment ended by f before the shift and now runs into it
      if (f.fixed && f.day === from.day && oldEnd <= f.start_min && f.start_min < n.start_min + n.len_min && !clashes.includes(f.title)) clashes.push(f.title);
  }
  return { moved, clashes, absorbed, left };
}

export function nowNext<T extends Moment>(ms: T[], now: number) {
  const cur = ms.find(m => wall(m.day, m.start_min) <= now && !finished(m, now)) ?? null;
  return { now: cur, next: ms.find(m => wall(m.day, m.start_min) > now) ?? null };
}

export const sortMoments = (ms: Moment[]) => [...ms].sort((a, b) => wall(a.day, a.start_min) - wall(b.day, b.start_min));

const p2 = (n: number) => String(n).padStart(2, '0');
export const fmtTime = (min: number) => `${p2(Math.floor(min / 60) % 24)}:${p2(min % 60)}${min >= 1440 ? ' +1' : ''}`;

export const checklist = (d: { venue: string | null; tz: string | null; moments: number; suppliers: { assigned: number; shared_at: number | null; role?: string }[] }) => ({
  basics: !!d.venue && !!d.tz,
  timeline: d.moments > 0,
  suppliers: d.suppliers.length > 0,
  instructions: d.suppliers.length > 0 && d.suppliers.every(s => s.assigned > 0 || s.role === 'coordinator'), // a coordinator runs the whole day, not items of their own
  shared: d.suppliers.length > 0 && d.suppliers.every(s => s.shared_at != null),
});

// a row between consecutive placed moments (same day) whose places differ
export function travelRows(moments: Moment[], venue: string | null) {
  const ms = sortMoments(moments.filter(m => m.place?.trim())), q = (p: string) => encodeURIComponent(venue ? `${p}, ${venue}` : p);
  return ms.slice(1).flatMap((b, i) => {
    const a = ms[i], A = a.place!.trim(), B = b.place!.trim();
    return a.day !== b.day || A.toLowerCase() === B.toLowerCase() ? [] : [{ afterId: a.id, from: A, to: B, gap: b.start_min - (a.start_min + a.len_min), url: `https://www.google.com/maps/dir/?api=1&origin=${q(A)}&destination=${q(B)}` }];
  });
}
