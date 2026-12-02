import { describe, it, expect } from 'vitest';
import { lines, pages, fit, TABLES_PER_PAGE, PLACES_PER_PAGE } from '../src/app/CardTool';

describe('table number and place card printables', () => {
  it('reads one entry per line, trimmed, without blanks', () => {
    expect(lines(' 1\n\n2 \n Lavender Fields\n')).toEqual(['1', '2', 'Lavender Fields']);
    expect(lines('')).toEqual([]);
  });
  it('starts a new page every 2 tables and every 6 place cards, in input order', () => {
    const t = pages(['1', '2', '3', '4', '5'], TABLES_PER_PAGE);
    expect(t).toEqual([['1', '2'], ['3', '4'], ['5']]);
    const p = pages(Array.from({ length: 13 }, (_, i) => String(i + 1)), PLACES_PER_PAGE);
    expect(p.map(x => x.length)).toEqual([6, 6, 1]);
    expect(p.flat()).toEqual(Array.from({ length: 13 }, (_, i) => String(i + 1)));
  });
  it('prints numbers big and long names smaller, never below the floor', () => {
    expect(fit('7', 40, 15)).toBe(40);
    expect(fit('12', 40, 15)).toBe(40);
    expect(fit('Lavender', 40, 15)).toBe(15);
    expect(fit('Lavender Fields and Wild Roses', 40, 15)).toBeCloseTo(15 * 0.62);
  });
});
