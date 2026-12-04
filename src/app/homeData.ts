import { convert, decimals, fmtMoney, lineSums, type Rates } from './money';
import { venueNow, finished, sortMoments, wall, type Moment } from '../worker/dayplan';
import type { BudgetData, Line, Payment } from './Budget';
import type { Day } from './DayPlan';

// whole amounts without ".00", others in full
export const money = (minor: number, cur: string) => fmtMoney(minor, cur, minor % 10 ** decimals(cur) === 0);
export const fmtDay = (d: string, weekday = false) => {
  const t = new Date(d + 'T00:00:00');
  return t.toLocaleDateString('en-GB', { ...(weekday && { weekday: 'short' }), day: 'numeric', month: 'short', ...(t.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
};
// YYYY-MM-DD at the venue; no or unknown zone falls back to the device's
export function venueToday(tz: string | null, ms = Date.now()) {
  const f = (z?: string) => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
  try { return f(tz || undefined); } catch { return f(); }
}
export const daysToGo = (date: string, tz: string | null, ms?: number) =>
  Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(venueToday(tz, ms) + 'T00:00:00Z')) / 86400000);
export const countdown = (n: number) =>
  n > 1 ? `${n} days to go` : n === 1 ? 'Tomorrow' : n === 0 ? 'Wedding day' : `Married ${-n} ${n === -1 ? 'day' : 'days'} ago`;

const byDue = (a: Payment, b: Payment) => (a.due ?? '9') < (b.due ?? '9') ? -1 : 1;

// a total in the home currency; what can't be converted is kept per currency, conv = some line was converted
export type Tot = { sum: number; conv: boolean; missed: Record<string, number> };
export const sumLines = (lines: Line[], pays: Payment[], home: string, rates: Rates | null, k: 'planned' | 'actual' | 'paid' | 'left') =>
  lines.reduce<Tot>((t, l) => {
    const v = lineSums(l, pays.filter(p => p.line_id === l.id))[k], c = l.cur ?? home;
    if (!v) return t;
    const x = convert(v, c, home, rates);
    if (x == null) t.missed[c] = (t.missed[c] ?? 0) + v; else { t.sum += x; t.conv ||= c !== home; }
    return t;
  }, { sum: 0, conv: false, missed: {} });

export const noRate = (t: Tot) => Object.entries(t.missed).map(([c, v]) => ` + ${fmtMoney(v, c, true)} (no rate)`).join('');

export function budgetTotals(b: BudgetData, today: string) {
  const home = b.home_cur ?? 'USD', ls = b.lines, tot = (k: 'planned' | 'actual' | 'paid' | 'left') => sumLines(ls, b.payments, home, b.rates, k);
  const p = b.payments.filter(x => !x.paid_at && x.due).sort(byDue)[0], l = p && ls.find(x => x.id === p.line_id);
  return {
    home, planned: tot('planned'), actual: tot('actual'), paid: tot('paid'), left: tot('left'),
    overCount: ls.filter(x => x.planned_c != null && x.actual_c != null && x.actual_c > x.planned_c).length,
    next: p && l ? { amount_c: p.amount_c, cur: l.cur ?? home, title: l.title, due: p.due!, late: p.due! < today } : null,
  };
}

export const seatingSummary = (p: { guests: { table?: string | null }[]; tables: unknown[] } | null) =>
  ({ guests: p?.guests.length ?? 0, seated: p?.guests.filter(g => g.table).length ?? 0, tables: p?.tables.length ?? 0 });

// nowMin: venue wall-clock minutes (venueNow); defaults to the venue's clock when the time zone is set
export function upcoming(day: Day | null, nowMin?: number): Moment[] {
  if (!day) return [];
  const ms = sortMoments(day.moments), now = nowMin ?? (day.basics.tz ? venueNow(day.basics.tz) : undefined);
  if (now == null) return ms.slice(0, 4);
  const today = new Date(now * 60000).toISOString().slice(0, 10);
  return (ms.some(m => m.day === today) ? ms.filter(m => !finished(m, now)) : ms).slice(0, 4);
}

// the wedding runs from 06:00 on the first plan day to 06:00 after the last (late items spill past midnight)
export function weddingLive(day: Day | null, ev: { date: string }, nowMs?: number) {
  const now = venueNow(day?.basics.tz || Intl.DateTimeFormat().resolvedOptions().timeZone, nowMs);
  const ds = day?.moments.length ? day.moments.map(m => m.day).sort() : [ev.date];
  return wall(ds[0], 360) <= now && now < wall(ds[ds.length - 1], 360) + 1440;
}

// why the Running late buttons aren't on the rows: the live window hasn't started, or it's over (Full plan, venue time zone, a timeline)
export function lateHint(day: Day, ev: { date: string }, nowMs?: number): 'before' | 'after' | null {
  const tz = day.basics.tz;
  if (!tz || day.plan !== 'full' || !day.moments.length || weddingLive(day, ev, nowMs)) return null;
  return venueNow(tz, nowMs) < wall(day.moments.map(m => m.day).sort()[0], 360) ? 'before' : 'after';
}

// Running late sits on a row only while the wedding is live, and only for items that can still move
export const lateOnRow = (day: Day, ev: { date: string }, m: Moment, nowMs?: number) => {
  const tz = day.basics.tz;
  return !!tz && !m.fixed && weddingLive(day, ev, nowMs) && !finished(m, venueNow(tz, nowMs));
};

export function doneCounts(day: Day) {
  const c = (xs: { done_at?: number | null }[]): [number, number] => [xs.filter(x => x.done_at != null).length, xs.length];
  return { songs: c(day.cues), shots: c(day.shots), tasks: c(day.tasks) };
}

export type Need = { kind: 'pay' | 'supplier' | 'seat' | 'jev'; text: string; go: 'budget' | 'suppliers' | 'plan' | 'replay' };
// jev: Sort by picture only sees photos uploaded while it is on, so it has to be on before the wedding starts
export function needsYou(i: { budget: BudgetData | null; day: Day | null; seating: ReturnType<typeof seatingSummary> | null; today: string;
  jev?: { full: boolean; available: boolean; on: boolean; date: string } }): Need[] {
  const out: Need[] = [], n = i.budget && budgetTotals(i.budget, i.today).next;
  if (n) {
    const d = new Date(i.today + 'T00:00:00'); d.setDate(d.getDate() + 14);
    const lim = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (n.due <= lim) out.push({ kind: 'pay', go: 'budget', text: `${money(n.amount_c, n.cur)} to ${n.title} ${n.late ? 'overdue since' : 'due'} ${fmtDay(n.due, true)}` });
  }
  // a DJ/band sees every song and a photographer every shot on their page, so those count as timeline items too
  const d = i.day, s = d?.moments.length && d.suppliers.find(x => !d.tasks.some(t => t.supplier_id === x.id)
    && !(['dj', 'band'].includes(x.role) && d.cues.length) && !(['photographer', 'videographer'].includes(x.role) && d.shots.length));
  if (s) out.push({ kind: 'supplier', go: 'suppliers', text: `${s.name} has no timeline items yet` });
  const un = i.seating ? i.seating.guests - i.seating.seated : 0;
  if (un > 0) out.push({ kind: 'seat', go: 'plan', text: `${un} ${un === 1 ? 'guest' : 'guests'} without a seat` });
  const j = i.jev;
  if (j && j.full && j.available && !j.on && i.today <= j.date) out.push({ kind: 'jev', go: 'replay', text: 'Turn on Sort by picture before guests start uploading' });
  return out.slice(0, 3);
}

// the wedding, step by step: done = true/false, 'na' = not needed (no supplier in that role), null = couldn't check
export const STEPS = [
  ['basics', '🏛️', 'Venue and date', 'Pick the venue so weather, sunset and venue time work.'],
  ['budget', '💰', 'Budget', 'Set what you can spend before you book anyone.'],
  ['plans', '🗓️', 'Plan your events', 'Mehendi, wedding, reception: a timeline for each.'],
  ['suppliers', '🤝', 'Suppliers', 'Add who you booked: venue, caterer, DJ, photographer.'],
  ['music', '🎧', 'Music for the DJ', 'A playlist, and must-play songs pinned to moments in your timeline.'],
  ['shots', '📸', 'Must-take photos', "The photos your photographer can't miss, on your timeline."],
  ['seating', '🪑', 'Guests and tables', 'Add your guests, then give everyone a seat.'],
  ['shared', '📲', 'Send supplier pages', 'Give each supplier their notes, then send their page.'],
] as const;
export type StepKey = typeof STEPS[number][0];
export const LOCKED: StepKey[] = ['music', 'shots', 'shared'];

export function roadmap(i: { day: Day; budget: BudgetData | null; seating: ReturnType<typeof seatingSummary> | null; full: boolean }) {
  const { day } = i, has = (...r: string[]) => day.suppliers.some(s => r.includes(s.role));
  const done: Record<StepKey, boolean | 'na' | null> = {
    basics: day.checklist.basics,
    budget: i.budget ? i.budget.lines.length > 0 : null,
    plans: day.moments.length > 0,
    suppliers: day.suppliers.length > 0,
    music: day.cues.length > 0 || (day.suppliers.length > 0 && !has('dj', 'band') ? 'na' : false),
    shots: day.shots.length > 0 || (day.suppliers.length > 0 && !has('photographer', 'videographer') ? 'na' : false),
    seating: i.seating ? i.seating.guests > 0 && i.seating.seated === i.seating.guests : null,
    shared: day.checklist.instructions && day.checklist.shared,
  };
  const keys = STEPS.map(s => s[0]).filter(k => i.full || k !== 'shared'); // sharing needs Full: left out of the count
  const ok = (k: StepKey) => done[k] === true || done[k] === 'na';
  return { done, count: keys.filter(ok).length, total: keys.length, next: keys.find(k => !ok(k) && done[k] !== null) ?? null };
}
