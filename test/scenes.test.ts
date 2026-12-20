import { describe, it, expect } from 'vitest';
import { standsFor } from '../src/shared/scenes';

describe('standsFor', () => {
  it('gives each scene to its first moment, others a spare stand', () => {
    expect(standsFor(['Getting ready', 'Ceremony', 'Drinks', 'Dinner', 'Speeches', 'Cake', 'First dance', 'Sparklers', 'Fireworks', 'Second ceremony']))
      .toEqual([8, 0, 1, 2, 3, 4, 5, 6, 7, 9]);
  });
  it('tells sparklers from fireworks', () => expect(standsFor(['Fireworks', 'Sparkler exit'])).toEqual([7, 6]));
  it('stops at the 3D limit', () => {
    const r = standsFor(Array.from({ length: 30 }, (_, i) => 'Item ' + i));
    expect(r.filter(x => x !== null)).toHaveLength(12);
    expect(new Set(r.filter(x => x !== null)).size).toBe(12);
    expect(r.slice(12).every(x => x === null)).toBe(true);
  });
  it('keeps scene moments in 3D after the spares run out', () => {
    const r = standsFor([...Array.from({ length: 14 }, (_, i) => 'Item ' + i), 'Ceremony']);
    expect(r.at(-1)).toBe(0);
  });
});
