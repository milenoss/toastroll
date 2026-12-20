import { describe, expect, it } from 'vitest';
import { budgetTotals, doneCounts, needsYou, seatingSummary, upcoming, weddingLive, lateOnRow, lateHint, daysToGo, countdown, venueToday } from '../src/app/homeData';

const budget = (due = '2026-11-09') => ({
  home_cur: 'GBP', email: null, receipts: [], rates: { base: 'EUR' as const, day: '2026-11-01', rates: { GBP: 0.85 } },
  lines: [
    { id: 'a', supplier_id: null, title: 'Lumen Photo', category: 'photo_video', cur: 'EUR', planned_c: 500000, actual_c: 560000, note: null },
    { id: 'b', supplier_id: null, title: 'Venue', category: 'venue', cur: 'GBP', planned_c: 220000, actual_c: 245000, note: null },
  ],
  payments: [
    { id: 'p1', line_id: 'a', label: 'Deposit', amount_c: 200000, due: null, paid_at: 1 },
    { id: 'p2', line_id: 'a', label: 'Balance', amount_c: 360000, due, paid_at: null },
    { id: 'p3', line_id: 'b', label: 'All', amount_c: 245000, due: null, paid_at: 1 },
  ],
});
const day = (tasks: { moment_id: string; supplier_id: string; note: string }[] = []) => ({
  basics: { tz: null }, moments: [{}], tasks, suppliers: [{ id: 's1', name: 'DJ Max' }],
}) as never;

describe('budgetTotals', () => {
  it('sums in home currency', () => {
    const t = budgetTotals(budget(), '2026-11-02');
    expect(t.actual.sum).toBe(476000 + 245000);
    expect(t.overCount).toBe(2);
    expect(t.next).toEqual({ amount_c: 360000, cur: 'EUR', title: 'Lumen Photo', due: '2026-11-09', late: false });
  });
  it('flags late', () => expect(budgetTotals(budget(), '2026-11-10').next?.late).toBe(true));
});

describe('needsYou', () => {
  const seating = seatingSummary({ guests: [{ table: 'a' }, {}, {}, {}], tables: [1] });
  it('orders pay, supplier, seat', () => {
    const n = needsYou({ budget: budget(), day: day(), seating, today: '2026-11-02' });
    expect(n.map(x => x.kind)).toEqual(['pay', 'supplier', 'seat']);
    expect(n[0].text).toContain('€3,600');
    expect(n[0].text).toContain('due');
  });
  it('a DJ with songs or a photographer with shots is not flagged', () => {
    const d = (cues: unknown[], shots: unknown[]) => ({ basics: { tz: null }, moments: [{}], tasks: [], cues, shots,
      suppliers: [{ id: 's1', name: 'DJ Max', role: 'dj' }, { id: 's2', name: 'Lumen', role: 'photographer' }] }) as never;
    expect(needsYou({ budget: null, day: d([], []), seating: null, today: '2026-11-02' })[0].text).toContain('DJ Max');
    expect(needsYou({ budget: null, day: d([{}], []), seating: null, today: '2026-11-02' })[0].text).toContain('Lumen');
    expect(needsYou({ budget: null, day: d([{}], [{}]), seating: null, today: '2026-11-02' })).toEqual([]);
  });
  it('asks to turn on Sort by picture before the wedding, on Full with the key, last in the list', () => {
    const jev = (o: object = {}) => ({ full: true, available: true, on: false, date: '2026-11-20', ...o });
    expect(needsYou({ budget: null, day: null, seating: null, today: '2026-11-02', jev: jev() })).toEqual([{ kind: 'jev', go: 'replay', text: 'Turn on Sort by picture before guests start uploading' }]);
    expect(needsYou({ budget: null, day: null, seating: null, today: '2026-11-20', jev: jev() })).toHaveLength(1);
    for (const o of [{ on: true }, { full: false }, { available: false }, { date: '2026-11-01' }])
      expect(needsYou({ budget: null, day: null, seating: null, today: '2026-11-02', jev: jev(o) })).toEqual([]);
    expect(needsYou({ budget: budget(), day: day(), seating, today: '2026-11-02', jev: jev() }).map(x => x.kind)).toEqual(['pay', 'supplier', 'seat']);
  });
  it('empty without data', () => expect(needsYou({ budget: null, day: null, seating: null, today: '2026-11-02' })).toEqual([]));
  it('no supplier nudge before there is a timeline', () => expect(needsYou({ budget: null, day: { moments: [], tasks: [], cues: [], shots: [], suppliers: [{ id: 's1', name: 'DJ Max', role: 'dj' }] } as never, seating: null, today: '2026-11-02' })).toEqual([]));
  it('ignores payments 20 days out', () =>
    expect(needsYou({ budget: budget('2026-11-22'), day: null, seating: null, today: '2026-11-02' })).toEqual([]));
});

describe('seatingSummary / upcoming', () => {
  it('null', () => expect(seatingSummary(null)).toEqual({ guests: 0, seated: 0, tables: 0 }));
  it('skips finished moments on the day', () => {
    const m = (id: string, s: number) => ({ id, day: '2026-11-02', start_min: s, planned_min: s, len_min: 60, title: id, place: null, outdoor: 0, fixed: 0 });
    const d = { basics: { tz: 'UTC' }, moments: [m('a', 600), m('b', 720), m('c', 800)] } as never;
    const now = Date.parse('2026-11-02T00:00:00Z') / 60000;
    expect(upcoming(d, now + 700).map(x => x.id)).toEqual(['b', 'c']);
    expect(upcoming(d, now - 2000).map(x => x.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('weddingLive', () => {
  const at = (iso: string) => Date.parse(iso);
  const mo = (day: string, start_min: number) => ({ id: day + start_min, day, start_min, planned_min: start_min, len_min: 30, title: 't', place: null, outdoor: 0, fixed: 0 });
  const dayOf = (moments: ReturnType<typeof mo>[], tz: string | null = 'UTC') => ({ basics: { tz }, moments }) as never;
  const ev = { date: '2026-11-14' };
  it('opens at 06:00 venue time', () => {
    const d = dayOf([mo('2026-11-14', 600)]);
    expect(weddingLive(d, ev, at('2026-11-14T05:59:00Z'))).toBe(false);
    expect(weddingLive(d, ev, at('2026-11-14T06:00:00Z'))).toBe(true);
  });
  it('Running late sits on a row only on the day, with a time zone, for items that can still move', () => {
    const m = { ...mo('2026-11-14', 600), planb: null, planb_on: 0 }, on = at('2026-11-14T09:00:00Z');
    expect(lateOnRow(dayOf([m]), ev, m, on)).toBe(true);
    expect(lateOnRow(dayOf([m]), ev, m, at('2026-11-10T09:00:00Z'))).toBe(false); // days before
    expect(lateOnRow(dayOf([m], null), ev, m, on)).toBe(false); // no time zone
    expect(lateOnRow(dayOf([m]), ev, { ...m, fixed: 1 }, on)).toBe(false);
    expect(lateOnRow(dayOf([m]), ev, m, at('2026-11-14T11:00:00Z'))).toBe(true); // finished items can still be moved
  });
  it('lateHint says why Running late is missing: before the first day, after the last, nothing while live', () => {
    const full = (moments: ReturnType<typeof mo>[], tz: string | null = 'UTC', plan = 'full') => ({ basics: { tz }, moments, plan }) as never;
    const d = full([mo('2026-11-14', 600), mo('2026-11-15', 600)]);
    expect(lateHint(d, ev, at('2026-11-14T05:59:00Z'))).toBe('before');
    expect(lateHint(d, ev, at('2026-11-15T12:00:00Z'))).toBe(null); // live on day 2
    expect(lateHint(d, ev, at('2026-11-16T06:00:00Z'))).toBe('after');
    expect(lateHint(full([mo('2026-11-14', 600)], null), ev, at('2026-11-20T12:00:00Z'))).toBe(null); // no time zone
    expect(lateHint(full([mo('2026-11-14', 600)], 'UTC', 'album'), ev, at('2026-11-20T12:00:00Z'))).toBe(null); // not Full
    expect(lateHint(full([]), ev, at('2026-11-20T12:00:00Z'))).toBe(null); // no timeline
  });
  it('multi-day: true on day 2 at noon', () => {
    expect(weddingLive(dayOf([mo('2026-11-14', 600), mo('2026-11-15', 600)]), ev, at('2026-11-15T12:00:00Z'))).toBe(true);
  });
  it('after-midnight item: live at 01:30 next day, over by 06:00', () => {
    const d = dayOf([mo('2026-11-14', 1530)]);
    expect(weddingLive(d, ev, at('2026-11-15T01:30:00Z'))).toBe(true);
    expect(weddingLive(d, ev, at('2026-11-15T06:00:00Z'))).toBe(false);
  });
  it('no plan uses ev.date', () => {
    const d = dayOf([]);
    expect(weddingLive(d, ev, at('2026-11-14T12:00:00Z'))).toBe(true);
    expect(weddingLive(d, ev, at('2026-11-13T12:00:00Z'))).toBe(false);
  });
  it('uses the venue tz', () => {
    const d = dayOf([mo('2026-11-14', 600)], 'Asia/Bangkok');
    expect(weddingLive(d, ev, at('2026-11-13T22:59:00Z'))).toBe(false);
    expect(weddingLive(d, ev, at('2026-11-13T23:00:00Z'))).toBe(true);
  });
  it('null tz equals the browser tz', () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone, n = at('2026-11-14T12:00:00Z');
    expect(weddingLive(dayOf([mo('2026-11-14', 600)], null), ev, n)).toBe(weddingLive(dayOf([mo('2026-11-14', 600)], tz), ev, n));
  });
});
describe('doneCounts', () => {
  it('counts done cues, shots and tasks', () => {
    const d = { cues: [{ done_at: 1 }, { done_at: 2 }, { done_at: null }], shots: [{ done_at: 1 }, { done_at: null }], tasks: [{ done_at: 1 }, {}, { done_at: null }, { done_at: null }] } as never;
    expect(doneCounts(d)).toEqual({ songs: [2, 3], shots: [1, 2], tasks: [1, 4] });
  });
});

describe('roadmap', async () => {
  const { roadmap } = await import('../src/app/homeData');
  const base = { suppliers: [], moments: [], cues: [], shots: [], tasks: [], days: [], checklist: { basics: false, timeline: false, suppliers: false, instructions: false, shared: false } } as any;
  it('starts at the venue and counts 7 steps on a free plan', () => {
    const r = roadmap({ day: base, budget: { lines: [] } as any, seating: { guests: 0, seated: 0, tables: 0 }, full: false });
    expect([r.count, r.total, r.next]).toEqual([0, 7, 'basics']);
  });
  it('music and photos are not needed without those suppliers; unknown reads are never next', () => {
    const day = { ...base, checklist: { ...base.checklist, basics: true }, moments: [{}], suppliers: [{ role: 'caterer' }] };
    const r = roadmap({ day, budget: null, seating: { guests: 2, seated: 1, tables: 1 }, full: true });
    expect(r.done.music).toBe('na'); expect(r.done.budget).toBeNull();
    expect(r.next).toBe('seating'); expect(r.count).toBe(5);
  });
});

describe('header countdown', () => {
  const at = (iso: string) => Date.parse(iso);
  it('counts whole days at the venue', () => {
    const now = at('2026-11-04T12:00:00Z');
    expect([12, 1, 0, -1, -3].map(k => daysToGo(new Date(now + k * 86400000).toISOString().slice(0, 10), 'UTC', now))).toEqual([12, 1, 0, -1, -3]);
  });
  it('uses the venue zone, not UTC', () => {
    // 23:00 in London on 3 Nov is already 4 Nov in Lombok (UTC+8)
    const now = at('2026-11-03T23:00:00Z');
    expect(daysToGo('2026-11-04', 'Asia/Makassar', now)).toBe(0);
    expect(daysToGo('2026-11-04', 'Europe/London', now)).toBe(1);
  });
  it('falls back to the device zone on a bad or missing tz', () => {
    expect(() => daysToGo('2026-11-04', 'Not/AZone')).not.toThrow();
    expect(venueToday('Not/AZone')).toBe(venueToday(null));
  });
  it('words each state', () => {
    expect([12, 1, 0, -1, -3].map(countdown)).toEqual(['12 days to go', 'Tomorrow', 'Wedding day', 'Married 1 day ago', 'Married 3 days ago']);
  });
});
