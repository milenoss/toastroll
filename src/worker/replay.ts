// Replay: guest media sorted under the moment it was taken in. Pure.
import { venueNow, wall } from './dayplan';
import { dateEpoch } from './lib';

export type TakenSrc = 'exif' | 'file' | 'none';

// Wall-clock "YYYY-MM-DDTHH:MM:SS" in tz to epoch seconds, DST-correct (second pass when the first guess crossed a change).
function localToEpoch(local: string, tz: string) {
  const g = Date.parse(local + 'Z') / 1000;
  const off = (s: number) => venueNow(tz, s * 1000) - Math.floor(s / 60);
  const t = g - off(g) * 60;
  return g - off(t) * 60;
}

// The client's `taken` (untrusted) to a stored capture time. Any doubt → none, so the item goes to Unsorted, never a wrong moment.
export function resolveTaken(raw: unknown, createdAt: number, tz: string | null, date: string): { taken_at: number | null; taken_src: TakenSrc } {
  const none = { taken_at: null, taken_src: 'none' as const };
  const r = raw as any;
  let t: number | null = null, src: TakenSrc = 'none';
  try {
    if (r?.src === 'exif' && typeof r.local === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(r.local)) {
      if (typeof r.offset === 'string' && /^[+-]\d\d:\d\d$/.test(r.offset)) t = Date.parse(r.local + r.offset) / 1000;
      else if (tz) t = localToEpoch(r.local, tz);
      src = 'exif';
    } else if (r?.src === 'file' && Number.isInteger(r.at) && r.at > 0) { t = r.at; src = 'file'; }
  } catch { return none; } // unknown time zone
  if (t === null || !Number.isFinite(t)) return none;
  if (t > createdAt + 300 || Math.abs(t - dateEpoch(date)) > 10 * 365 * 86400) return none; // taken after upload, or a clock years off
  return { taken_at: Math.floor(t), taken_src: src };
}

// ---- assignment: which group each item belongs to, computed at read time from the plan as it stands ----
export type RMoment = { id: string; day: string; start_min: number; planned_min: number; len_min: number; title: string; buffer?: number | null };
export type RItem = { id: string; content_type: string; taken_at: number | null; taken_src: string | null; created_at: number; moment_id: string | null; jev_junk: number | null; jev_moment: string | null };
export type Src = 'exif' | 'file' | 'guess' | 'pin' | null;
export type Group = { key: string; no: number; title: string; day: string | null; start_min: number | null; shifted_min: number; counts: { photos: number; videos: number; notes: number } };
export const SYNTH: Record<string, string> = { before: 'Before the day', between: 'Between moments', after: 'Afterwards', unsorted: 'Unsorted', junk: 'Probably accidental', day: 'The day' };
export const PINS = ['before', 'after', 'unsorted'];
const JUNK = 0.85, TRAIL = 180;

export const kindOf = (type: string) => type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'note' : 'photo';

// The plan's moments (buffers left out) and the window Replay sorts into: from a day before the first plan day
// to a day after the last. Shared by assign() and outsideDay() so the two can never disagree.
type WM = Pick<RMoment, 'day' | 'start_min' | 'len_min' | 'buffer'>;
export function windowOf<T extends WM>(moments: T[]) {
  const ms = moments.filter(m => !m.buffer).map(m => ({ ...m, s: wall(m.day, m.start_min), e: wall(m.day, m.start_min) + m.len_min }));
  const days = ms.map(m => m.day).sort();
  return {
    ms, firstW: Math.min(...ms.map(m => m.s)), lastEndW: Math.max(...ms.map(m => m.e)),
    dayStartW: ms.length ? wall(days[0], 0) - 1440 : 0, dayEndW: ms.length ? wall(days[days.length - 1], 1440) + 1440 : 0,
  };
}
// A capture time that lands in Unsorted only because it was taken on another day (false with no plan or no time zone).
export function outsideDay(moments: WM[], tz: string | null, takenAt: number) {
  const w = windowOf(moments);
  if (!w.ms.length || !tz) return false;
  const v = venueNow(tz, takenAt * 1000);
  return v < w.dayStartW || v >= w.dayEndW;
}

export function assign(moments: RMoment[], tz: string | null, items: RItem[]) {
  const { ms: raw, firstW, lastEndW, dayStartW, dayEndW } = windowOf(moments);
  const ms = raw.sort((a, b) => a.s - b.s || a.len_min - b.len_min || a.title.localeCompare(b.title));
  const ids = new Set(ms.map(m => m.id));
  const at = new Map<string, { key: string; src: Src }>();

  // In progress wins (latest start, so a cake cutting beats the reception around it); else the moment that ended
  // last, for up to 3 hours or until something else starts; else a gap between moments.
  const byTime = (w: number): string => {
    if (w < dayStartW || w >= dayEndW) return 'unsorted';
    if (w < firstW) return 'before';
    if (w >= lastEndW) return 'after';
    let live: typeof ms[number] | undefined;
    for (const m of ms) if (m.s <= w && w < m.e && (!live || m.s > live.s)) live = m;
    if (live) return live.id;
    let ended: typeof ms[number] | undefined;
    for (const m of ms) if (m.e <= w && (!ended || m.e > ended.e)) ended = m;
    if (ended && w < ended.e + TRAIL && !ms.some(m => m.s > ended!.e && m.s <= w)) return ended.id;
    return 'between';
  };

  for (const it of items) {
    if (!ms.length) { at.set(it.id, { key: 'day', src: null }); continue; }
    if (it.moment_id && (ids.has(it.moment_id) || PINS.includes(it.moment_id))) { at.set(it.id, { key: it.moment_id, src: 'pin' }); continue; }
    let key = 'unsorted', src: Src = null;
    if (it.taken_at !== null && tz) { key = byTime(venueNow(tz, it.taken_at * 1000)); src = key === 'unsorted' ? null : it.taken_src as Src; }
    // the time wins inside a moment; outside the plan (before, a gap, after, no time) a confident guess places it
    if (!ids.has(key) && it.jev_moment && ids.has(it.jev_moment)) { key = it.jev_moment; src = 'guess'; }
    if (it.jev_junk !== null && it.jev_junk >= JUNK) key = 'junk';
    at.set(it.id, { key, src });
  }

  const counts = new Map<string, Group['counts']>();
  for (const it of items) {
    const c = counts.get(at.get(it.id)!.key) ?? { photos: 0, videos: 0, notes: 0 };
    c[(kindOf(it.content_type) + 's') as keyof Group['counts']]++;
    counts.set(at.get(it.id)!.key, c);
  }
  const zero = { photos: 0, videos: 0, notes: 0 };
  // Display order: Before the day, the moments in time order, then the groups that sit outside the plan.
  const keys = ms.length ? ['before', ...ms.map(m => m.id), 'between', 'after', 'unsorted', 'junk'] : ['day'];
  const groups: Group[] = keys.filter(k => ids.has(k) || counts.has(k)).map((k, i) => {
    const m = ms.find(x => x.id === k);
    return { key: k, no: i + 1, title: m?.title ?? SYNTH[k], day: m?.day ?? null, start_min: m?.start_min ?? null, shifted_min: m ? Math.max(0, m.start_min - m.planned_min) : 0, counts: counts.get(k) ?? zero };
  });
  return { tz_missing: !tz && ms.length > 0, groups, at };
}

// Inside a group: replayed in the order taken; items with no capture time last, by upload.
export const inOrder = (a: RItem, b: RItem) =>
  (a.taken_at === null ? 1 : 0) - (b.taken_at === null ? 1 : 0) || (a.taken_at ?? a.created_at) - (b.taken_at ?? b.created_at) || a.created_at - b.created_at || a.id.localeCompare(b.id);
