import { describe, it, expect } from 'vitest';
import { readLocalPlan, shouldAdopt } from '../src/app/Planner';

const plan = (guests: number) => ({ guests: Array.from({ length: guests }, (_, i) => ({ id: `g${i}`, name: `G${i}`, note: '', table: null })), tables: [] });

describe('free planner', () => {
  it('reads only a well-formed local plan', () => {
    expect(readLocalPlan(JSON.stringify(plan(2)))?.guests).toHaveLength(2);
    expect(readLocalPlan(null)).toBeNull();
    expect(readLocalPlan('not json')).toBeNull();
    expect(readLocalPlan('{"guests":"x","tables":[]}')).toBeNull();
  });
  it('an event takes the local plan only when it has no guests and the local plan has some', () => {
    expect(shouldAdopt(null, plan(1))).toBe(true);
    expect(shouldAdopt(plan(0), plan(1))).toBe(true);
    expect(shouldAdopt(plan(3), plan(1))).toBe(false);
    expect(shouldAdopt(null, plan(0))).toBe(false);
    expect(shouldAdopt(null, null)).toBe(false);
  });
});
