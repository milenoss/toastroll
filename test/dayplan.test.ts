import { describe, it, expect } from 'vitest';
import { LABELS, label } from '../src/app/supplierText';
import { TEMPLATES, fromTemplate } from '../src/app/templates';
import { applied } from '../src/app/purchase';
import { readConsent, TRACKING_COOKIE } from '../src/app/consent';
import { wall, venueNow, finished, shiftPlan, nowNext, fmtTime, checklist, doneTime, travelRows, type Moment } from '../src/worker/dayplan';

const D = '2026-11-14';
const m = (id: string, title: string, start_min: number, len_min: number, fixed = 0): Moment =>
  ({ id, day: D, start_min, planned_min: start_min, len_min, title, place: null, outdoor: 0, fixed, planb: null, planb_on: 0 });
const plan = () => [
  m('c', 'Ceremony', 17 * 60 + 30, 40), m('d', 'Dinner', 19 * 60 + 30, 90), m('s', 'Speeches', 21 * 60, 30),
  m('f', 'First dance', 21 * 60 + 30, 5), m('w', 'Fireworks', 23 * 60 + 30, 10, 1), m('l', 'Last song', 1470, 5),
];
const now0 = wall(D, 12 * 60);

describe('dayplan', () => {
  it('shift moves the tapped moment and later ones, not earlier or fixed', () => {
    const ms = plan(), r = shiftPlan(ms, 'd', 15, now0);
    expect(r.moved.map(x => x.id)).toEqual(['d', 's', 'f', 'l']);
    expect(r.moved[0].start_min).toBe(19 * 60 + 45);
    expect(r.clashes).toEqual([]);
    expect(ms[1].start_min).toBe(19 * 60 + 30);
  });
  it('after-midnight moments shift with the evening', () => {
    expect(shiftPlan(plan(), 'd', 15, now0).moved.find(x => x.id === 'l')!.start_min).toBe(1485);
  });
  // Lombok Day 1: Kecak 16:00 (15), reset 17:00 (15), buffer 17:15 (30), Sangeet 17:45 (60), couple 18:45 (15), buffet 19:00 (30), buffer 19:15 (30), party 19:45
  const lombok = () => { const b = (id: string, s: number, l: number) => ({ ...m(id, 'Buffer ' + id, s, l), buffer: 1 });
    return [m('k', 'Kecak', 960, 15), m('r', 'Reset', 1020, 15), b('b1', 1035, 30), m('sg', 'Sangeet', 1065, 60), m('cp', 'Couple', 1125, 15), m('bf', 'Buffet', 1140, 30), b('b2', 1155, 30), m('p', 'Party', 1185, 180)]; };
  const at = (r: ReturnType<typeof shiftPlan>, id: string) => r.moved.find(x => x.id === id);
  it('a buffer takes all of a 20 min delay: its end stays, nothing after it moves', () => {
    const r = shiftPlan(lombok(), 'k', 20, now0);
    expect(r.moved.map(x => x.id)).toEqual(['k', 'r', 'b1']);
    expect([at(r, 'b1')!.start_min, at(r, 'b1')!.len_min, at(r, 'b1')!.delta]).toEqual([1055, 10, 20]);
    expect([r.absorbed, r.left]).toEqual([[{ title: 'Buffer b1', took: 20 }], 0]);
  });
  it('40 min late: the buffer takes 30, Sangeet and the rest move 10, the second buffer takes those 10', () => {
    const r = shiftPlan(lombok(), 'k', 40, now0);
    expect([at(r, 'b1')!.len_min, at(r, 'sg')!.start_min, at(r, 'sg')!.delta]).toEqual([0, 1075, 10]);
    expect([at(r, 'b2')!.start_min, at(r, 'b2')!.len_min]).toEqual([1165, 20]);
    expect(at(r, 'p')).toBeUndefined();
  });
  it('a buffer that is earlier or running', () => {
    expect(shiftPlan(lombok(), 'sg', 15, wall(D, 1066)).moved.map(x => x.id)).toEqual(['sg', 'cp', 'bf', 'b2']); // b1 is before Sangeet: stays
    expect(shiftPlan(plan(), 'c', 10, wall(D, 23 * 60)).moved.map(x => x.id)).toEqual(['c', 'd', 's', 'f', 'l']); // late in the evening: past-by-the-clock items still move
    const r = shiftPlan(lombok(), 'b1', 10, wall(D, 1040)); // marking the running buffer itself late: it moves, takes nothing
    expect([at(r, 'b1')!.len_min, at(r, 'sg')!.delta]).toEqual([30, 10]);
  });
  it('a fixed item between X and the buffer stays and leaves the buffer its full share', () => {
    const ms = lombok(); ms[1].fixed = 1;
    const r = shiftPlan(ms, 'k', 20, now0);
    expect(r.moved.map(x => x.id)).toEqual(['k', 'b1']);
    expect([at(r, 'b1')!.len_min, r.clashes]).toEqual([10, []]);
    expect(shiftPlan(ms, 'k', 60, now0).clashes).toEqual(['Reset']); // Kecak now runs into the pinned reset
  });
  it('an item overlapping a buffer moves by what is left at its own start', () => {
    const ms = [...lombok(), m('ov', 'Photos', 1040, 40)]; // starts inside b1
    const r = shiftPlan(ms, 'k', 20, now0);
    expect(at(r, 'ov')).toBeUndefined(); // b1 took all 20 before it
    expect(at(shiftPlan(ms, 'k', 45, now0), 'ov')!.delta).toBe(15);
  });
  it('running early moves everything after, buffers included, and they do not grow', () => {
    const r = shiftPlan(lombok(), 'k', -10, now0);
    expect(r.moved).toHaveLength(8);
    expect([at(r, 'b1')!.len_min, at(r, 'p')!.start_min]).toEqual([30, 1175]);
  });
  it('finished moments never move', () => {
    const r = shiftPlan(plan(), 's', 10, wall(D, 21 * 60 + 1));
    expect(r.moved.map(x => x.id)).not.toContain('d');
  });
  it('clash with a fixed moment is reported', () => {
    expect(shiftPlan(plan(), 's', 120, now0).clashes).toEqual(['Fireworks']);
  });
  it('clash only for a fixed moment the shift newly runs into (evening template)', () => {
    const ev = fromTemplate(TEMPLATES.find(t => t.id === 'evening')!, D).map(x => ({ id: x.title, planned_min: x.start_min, place: null, outdoor: 0, fixed: 0, ...x }) as Moment);
    const id = (t: string) => t;
    expect(shiftPlan(ev, id('Dinner'), 15, now0).clashes).toEqual([]);       // Party already overlapped Fireworks before the shift
    expect(shiftPlan(ev, id('Speeches'), 116, now0).clashes).toEqual(['Fireworks']); // First dance now ends 23:31
    expect(shiftPlan(ev, id('Speeches'), 115, now0).clashes).toEqual([]);    // First dance ends exactly 23:30: touching is not a clash
  });
  it('clash boundary: ending exactly at the fixed start before, overlapping after', () => {
    const ms = [m('a', 'A', 1200, 60), m('x', 'F', 1260, 10, 1)];
    expect(shiftPlan(ms, 'a', 1, now0).clashes).toEqual(['F']);
  });
  it('negative shift (ahead of schedule) works', () => {
    expect(shiftPlan(plan(), 's', -5, now0).moved[0].start_min).toBe(21 * 60 - 5);
  });
  it('a fixed moment, or a day that is over, never moves', () => {
    expect(shiftPlan(plan(), 'w', 10, now0).moved.map(x => x.id)).not.toContain('w');
    expect(shiftPlan(plan(), 'd', 10, wall(D, 1440 + 360)).moved).toEqual([]);
  });
  it('checklist needs every supplier', () => {
    const c = checklist({ venue: 'V', tz: 'Z', moments: 1, suppliers: [{ assigned: 1, shared_at: 5 }, { assigned: 0, shared_at: null }] });
    expect([c.instructions, c.shared]).toEqual([false, false]);
  });
  it('checklist instructions skip a coordinator with no items of their own', () => {
    expect(checklist({ venue: 'V', tz: 'Z', moments: 1, suppliers: [{ assigned: 1, shared_at: 5 }, { assigned: 0, shared_at: 5, role: 'coordinator' }] }).instructions).toBe(true);
  });
  it('unknown fromId moves nothing', () => {
    expect(shiftPlan(plan(), 'zz', 5, now0).moved).toEqual([]);
  });
  it('venueNow uses the venue zone, not the device', () => {
    expect(venueNow('Europe/Madrid', Date.parse('2026-11-14T19:52:00Z'))).toBe(wall(D, 20 * 60 + 52));
  });
  it('nowNext', () => {
    const r = nowNext(plan(), wall(D, 20 * 60 + 52));
    expect([r.now?.title, r.next?.title]).toEqual(['Dinner', 'Speeches']);
    expect(finished(plan()[0], wall(D, 20 * 60))).toBe(true);
  });
  it('fmtTime(1470) === 00:30 +1', () => {
    expect(fmtTime(1470)).toBe('00:30 +1');
    expect(fmtTime(65)).toBe('01:05');
  });
  it('checklist', () => {
    const f = checklist({ venue: null, tz: null, moments: 0, suppliers: [] });
    expect(Object.values(f).every(v => v === false)).toBe(true);
    const t = checklist({ venue: 'V', tz: 'Europe/Madrid', moments: 3, suppliers: [{ assigned: 2, shared_at: 5 }] });
    expect(Object.values(t).every(v => v === true)).toBe(true);
  });
});

describe('travelRows', () => {
  const at = (id: string, place: string | null, start: number, len: number, day = D): Moment => ({ ...m(id, id, start, len), place, day });
  it('same place, different case, gives no row', () => {
    expect(travelRows([at('a', 'Church', 600, 30), at('b', ' church ', 640, 30)], 'Ravello')).toEqual([]);
  });
  it('Church to Villa with a 25 min gap', () => {
    const r = travelRows([at('b', 'Villa', 655, 60), at('a', 'Church', 600, 30)], 'Ravello');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ afterId: 'a', from: 'Church', to: 'Villa', gap: 25 });
    expect(r[0].url).toContain('origin=Church%2C%20Ravello');
    expect(r[0].url).toContain('destination=Villa%2C%20Ravello');
  });
  it('without a venue the url uses the place alone', () => {
    expect(travelRows([at('a', 'Church', 600, 30), at('b', 'Villa', 655, 60)], null)[0].url).toBe('https://www.google.com/maps/dir/?api=1&origin=Church&destination=Villa');
  });
  it('a placeless moment between them is skipped', () => {
    const r = travelRows([at('a', 'Church', 600, 30), at('x', null, 630, 10), at('b', 'Villa', 655, 60)], 'Ravello');
    expect(r.map(x => [x.afterId, x.gap])).toEqual([['a', 25]]);
  });
  it('different days give no row', () => {
    expect(travelRows([at('a', 'Church', 600, 30), at('b', 'Villa', 655, 60, '2026-11-15')], 'Ravello')).toEqual([]);
  });
  it('an overlap gives a negative gap', () => {
    expect(travelRows([at('a', 'Church', 600, 30), at('b', 'Villa', 620, 60)], 'Ravello')[0].gap).toBe(-10);
  });
});

describe('supplier labels', () => {
  it('every label set has every key', () => {
    const keys = Object.keys(LABELS.en).sort();
    for (const [lang, l] of Object.entries(LABELS)) expect(Object.keys(l).sort(), lang).toEqual(keys);
  });
  it('unknown language falls back to English labels', () => { expect(label('ca')).toBe(LABELS.en); });
});

describe('templates', () => {
  it('templates: times valid, evening has 10, destination spans 3 days, fireworks fixed', () => {
    for (const t of TEMPLATES) for (const x of t.moments) {
      expect(Number.isInteger(x.start_min) && x.start_min >= 0 && x.start_min <= 2879, `${t.id} ${x.title}`).toBe(true);
      expect(Number.isInteger(x.len_min) && x.len_min >= 1 && x.len_min <= 720, `${t.id} ${x.title}`).toBe(true);
    }
    const by = Object.fromEntries(TEMPLATES.map(t => [t.id, t]));
    expect(by.evening.moments).toHaveLength(10);
    expect(by.daytime.moments).toHaveLength(8);
    expect(by.destination.moments).toHaveLength(16);
    expect(new Set(by.destination.moments.map(x => x.dayOffset))).toEqual(new Set([-1, 0, 1]));
    expect(by.evening.moments.find(x => x.title === 'Fireworks')).toMatchObject({ start_min: 23 * 60 + 30, fixed: 1, outdoor: 1 });
    expect(by.evening.moments.find(x => x.title === 'Last song')!.start_min).toBe(1470);
    expect([...new Set(fromTemplate(by.destination, '2026-03-01').map(x => x.day))]).toEqual(['2026-02-28', '2026-03-01', '2026-03-02']);
  });
});

describe('checkout return', () => {
  it('waits for an upgrade to change the plan', () => {
    expect(applied('photos', { paid_at: 1, plan: 'photos' })).toBe(true);
    expect(applied('upgrade', { paid_at: 1, plan: 'photos' })).toBe(false);
    expect(applied('upgrade', { paid_at: 1, plan: 'full' })).toBe(true);
  });
});

describe('analytics consent', () => {
  it("carries an old 'no' over, asks an old Meta-only 'yes' again", () => {
    expect(readConsent(null, null)).toBeNull();
    expect(readConsent(null, 'yes')).toBeNull();
    expect(readConsent(null, 'no')).toBe('no');
    expect(readConsent('yes', 'no')).toBe('yes');
    expect(readConsent('no', null)).toBe('no');
  });
  it('matches Google and old Meta cookies only', () => {
    for (const c of ['_ga', '_ga_ABC123', '_gid', '_gat_UA1', '_gac_x', '_gcl_au', '_gcl_aw', '_fbp', '_fbc']) expect(TRACKING_COOKIE.test(c)).toBe(true);
    for (const c of ['toastroll', '__cf_bm', 'gat', 'session']) expect(TRACKING_COOKIE.test(c)).toBe(false);
  });
});

// api() already prefixes /api; a doubled prefix broke every supplier link (Task 13 QA)
describe('client api paths', () => {
  it('no app call passes a path that starts with /api', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const f of readdirSync('src/app').filter(f => /\.tsx?$/.test(f)))
      expect(readFileSync('src/app/' + f, 'utf8'), f).not.toMatch(/\bapi(<[^>]*>)?\(\s*['"`]\/api\//);
  });
});

it('doneTime formats epoch seconds in the venue tz', () => expect(doneTime(1793548800, 'UTC')).toBe('16:00'));
