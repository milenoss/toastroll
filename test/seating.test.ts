import { describe, it, expect } from 'vitest';
import { fits3 } from '../src/app/Seating';

describe('fits3', () => {
  it('draws rooms up to 24 tables of up to 12 seats', () => {
    expect(fits3([])).toBe(false);
    expect(fits3(Array(24).fill({ seats: 12 }))).toBe(true);
    expect(fits3(Array(25).fill({ seats: 8 }))).toBe(false);
    expect(fits3([{ seats: 8 }, { seats: 13 }])).toBe(false);
  });
});
