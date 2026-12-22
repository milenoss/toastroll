import { describe, expect, it } from 'vitest';
import { fill, parse } from '../src/app/SpeechWriter';
import { SPEECHES } from '../src/app/speeches';

describe('speech writer', () => {
  const t = ['Thank you, [partner’s name]. [Partner’s name], I love you.', '[Short line about guests who travelled.]', 'To [names]! [Optional: read two cards.]'];
  const { blanks, lines } = parse(t);
  it('one box per blank, case ignored; hints are not boxes', () => {
    expect(blanks.map(b => b.label)).toEqual(['partner’s name', 'names']);
  });
  it('fills every place, capitalises at a capital blank, drops hints, keeps empty blanks', () => {
    expect(fill(lines, { 'partner’s name': 'sam' })).toBe('Thank you, sam. Sam, I love you.\n\nTo [names]!');
    expect(fill(lines, { 'partner’s name': 'Sam', names: 'Ana and Sam' })).not.toContain('[');
  });
  it('brackets typed by the user stay text', () => {
    expect(fill(lines, { names: '[x]' })).toContain('To [x]!');
  });
  it('every guide parses, with short labels for boxes', () => {
    for (const s of SPEECHES) { const p = parse(s.template); expect(p.blanks.length).toBeGreaterThan(3); for (const b of p.blanks) expect(b.label.length).toBeLessThan(60); }
  });
});

describe('speech writer data', () => {
  it('a label repeated within one guide means the same thing (names, pronouns), never two different people', () => {
    for (const s of SPEECHES) {
      const c: Record<string, number> = {};
      for (const m of s.template.join(' ').matchAll(/\[([^\]]+)\]/g)) { const k = m[1].toLowerCase(); c[k] = (c[k] || 0) + 1; }
      expect(Object.keys(c).filter(k => c[k] > 1 && !/name|\//.test(k)), s.path).toEqual([]);
    }
  });
  it('name boxes are one line', () => {
    expect(parse(['[father of the bride’s name] and [a story about you two]']).blanks.map(b => b.long)).toEqual([false, true]);
  });
});
