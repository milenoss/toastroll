import { describe, it, expect } from 'vitest';
import { standsFor } from '../src/shared/scenes';

describe('standsFor', () => {
  it('gives each scene to its first moment, others a spare stand', () => {
    expect(standsFor(['Getting ready', 'Ceremony', 'Drinks', 'Dinner', 'Speeches', 'Cake', 'First dance', 'Sparklers', 'Fireworks', 'Second ceremony']))
      .toEqual([8, 0, 1, 2, 3, 4, 5, 6, 7, 10]);
  });
  it('tells sparklers from fireworks', () => expect(standsFor(['Fireworks', 'Sparkler exit'])).toEqual([7, 6]));
  it('stops at the 3D limit', () => {
    const r = standsFor(Array.from({ length: 30 }, (_, i) => 'Item ' + i));
    expect(r.filter(x => x !== null)).toHaveLength(10);
    expect(new Set(r.filter(x => x !== null)).size).toBe(10);
    expect(r.slice(10).every(x => x === null)).toBe(true);
  });
  it('gives getting ready and couple portraits their own scenes', () => expect(standsFor(['Hair and make-up', 'Drinks & photos', 'Couple portraits'])).toEqual([8, 1, 9]));
  it('keeps scene moments in 3D after the spares run out', () => {
    const r = standsFor([...Array.from({ length: 12 }, (_, i) => 'Item ' + i), 'Ceremony']);
    expect(r.at(-1)).toBe(0);
  });
});
