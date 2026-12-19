// The sample dashboard's rules that do not touch the page (src/dash/logic.ts).
import { describe, it, expect } from 'vitest';
import { weddingDate, daysLeft, dueDate, longDate, shift, restore, djRows, clock, type Moment } from '../src/dash/logic';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mo = (id: string, t: number, title: string, fix = false): Moment => ({ id, t, title, fix, late: 0 });
const sample = () => [mo('a', 1020, 'Ceremony'), mo('b', 1065, 'Drinks'), mo('c', 1110, 'Dinner'), mo('d', 1200, 'Speeches'), mo('e', 1245, 'Cake'), mo('f', 1260, 'First dance'), mo('g', 1290, 'Sparklers'), mo('h', 1410, 'Fireworks', true)];

describe('wedding date', () => {
  it('is the first Saturday on or after today + 60 days', () => {
    // Fri 18 Dec 2026 + 60 = Tue 16 Feb 2027, so Sat 20 Feb 2027
    expect(ymd(weddingDate(new Date(2026, 11, 18, 9, 30)))).toBe('2027-02-20');
    // Sat 1 Jan 2028 + 60 = Wed 1 Mar 2028 (leap year), so Sat 4 Mar 2028
    expect(ymd(weddingDate(new Date(2028, 0, 1)))).toBe('2028-03-04');
  });
  it('stays that day when today + 60 already is a Saturday', () => {
    // Tue 5 Jan 2027 + 60 = Sat 6 Mar 2027
    expect(ymd(weddingDate(new Date(2027, 0, 5)))).toBe('2027-03-06');
  });
  it('is always a Saturday, 60 to 66 days away, whatever the day or hour', () => {
    for (let i = 0; i < 800; i++) {
      const now = new Date(2026, 0, 1 + i, i % 24, (i * 7) % 60);
      const w = weddingDate(now);
      expect(w.getDay()).toBe(6);
      const n = daysLeft(w, now);
      expect(n).toBeGreaterThanOrEqual(60);
      expect(n).toBeLessThanOrEqual(66);
    }
  });
  it('counts whole days across a clock change', () => {
    // US clocks go forward on Sun 14 Mar 2027; Wed 20 Jan 2027 + 60 = Sun 21 Mar, so Sat 27 Mar, 66 days on
    const now = new Date(2027, 0, 20, 23, 59);
    expect(ymd(weddingDate(now))).toBe('2027-03-27');
    expect(daysLeft(weddingDate(now), now)).toBe(66);
  });
  it('writes the date in English and Italian', () => {
    const d = new Date(2027, 5, 12);
    expect(longDate(d)).toBe('Saturday 12 June 2027');
    expect(longDate(d, 'en', false)).toBe('12 June 2027');
    expect(longDate(d, 'it')).toBe('Sabato 12 giugno 2027');
  });
  it('puts payment dates before the wedding', () => {
    expect(dueDate(new Date(2027, 2, 6), 7)).toBe('2027-02-27');
    expect(dueDate(new Date(2027, 2, 6), 35)).toBe('2027-01-30');
  });
});

describe('running late', () => {
  it('moves the moment and everything after it, never a fixed one', () => {
    const day = sample();
    shift(day, 'c', 15);
    expect(day.map(m => m.late)).toEqual([0, 0, 15, 15, 15, 15, 15, 0]);
    expect(clock(day[7].t + day[7].late)).toBe('23:30'); // the fireworks
  });
  it('adds up and undoes', () => {
    const day = sample();
    const first = shift(day, 'c', 15);
    const second = shift(day, 'd', 5);
    expect(day.map(m => m.late)).toEqual([0, 0, 15, 20, 20, 20, 20, 0]);
    restore(day, second);
    expect(day.map(m => m.late)).toEqual([0, 0, 15, 15, 15, 15, 15, 0]);
    restore(day, first);
    expect(day.every(m => m.late === 0)).toBe(true);
  });
});

describe("Luca's page", () => {
  it('is Italian and follows running late from Dinner, fireworks fixed', () => {
    const day = sample();
    const before = djRows(day);
    shift(day, 'c', 15);
    const after = djRows(day);
    expect(after[0]).toEqual(['Arrivo e montaggio', '16:00', false]);
    expect(after.map(r => r[0])).toContain('Cena');
    // everything before Dinner as it was, Dinner on 15 minutes later, the fireworks as they were
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(after[3]).toEqual(['Cena', '18:45', false]);
    expect(after[4][1]).toBe('20:15'); // Speeches 20:00 -> 20:15
    expect(after.at(-1)).toEqual(['Fuochi d’artificio (fisso)', '23:30', true]);
  });
});
