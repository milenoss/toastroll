import { describe, it, expect } from 'vitest';
import { shuffle, EXAMPLES } from '../src/app/poses';
import { cleanPoses } from '../src/worker/lib';

const seeded = (s = 1) => () => (s = (s * 16807) % 2147483647) / 2147483647;

describe('pose ideas', () => {
  it('shuffle returns every idea once and never starts with the one just shown', () => {
    for (let seed = 1; seed < 200; seed++) {
      const d = shuffle(EXAMPLES, EXAMPLES[seed % 5], seeded(seed));
      expect([...d].sort()).toEqual([...EXAMPLES].sort());
      expect(d[0]).not.toBe(EXAMPLES[seed % 5]);
    }
    expect(shuffle(['a', 'a', 'b'], 'a', () => 0)[0]).toBe('b'); // compared by text, so duplicates behave
    expect(shuffle(['a'], 'a')).toEqual(['a']);
  });
  it('cleanPoses validates and tidies the couple\'s ideas', () => {
    const bad = (v: unknown) => expect(() => cleanPoses(v)).toThrow('Up to 5 ideas.');
    bad(['1', '2', '3', '4', '5', '6']); bad(['ok', 3]); bad('ok'); bad(null);
    expect(cleanPoses(['', '  ', '\t'])).toBeNull();
    expect(JSON.parse(cleanPoses([' a  b ', '', 'we <3 you', 'x\u0000y'])!)).toEqual(['a b', 'we <3 you', 'xy']);
    const long = JSON.parse(cleanPoses(['a'.repeat(99) + '😀😀'])!)[0];
    expect([...long]).toHaveLength(100); expect(long.endsWith('😀')).toBe(true);
  });
});
