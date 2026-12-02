import { describe, it, expect } from 'vitest';
import { ideas, part, plural, oneSyllable, shuffle, TAG } from '../src/app/hashtags';

const PAIRS: [string, string, string, string][] = [
  ['Ana', 'Sam', 'Garcia', '2026'], ['José', 'Lucía', 'Núñez', '2027'], ['Li', 'Bo', '', ''], ['Kate', 'Liam', 'Kelly', '2026'],
  ['Priya', 'Tom', 'Smith-Jones', ''], ['Sam', 'Sara', 'Stone', '2026'], ['Jo', 'Al', 'Ng', ''],
];

describe('hashtag generator', () => {
  it('normalises names', () => {
    expect(part('José')).toBe('Jose');
    expect(part('núñez')).toBe('Nunez');
    expect(part('smith-jones')).toBe('SmithJones');
    expect(part('McDonald')).toBe('McDonald');
    expect(part('GARCIA')).toBe('Garcia');
    expect(part('de la Cruz')).toBe('DeLaCruz');
    expect(part('  ')).toBe('');
  });
  it('makes surname plurals and spots one-syllable names', () => {
    expect(plural('Jones')).toBe('Joneses');
    expect(plural('Kelly')).toBe('Kellys');
    expect(plural('Walsh')).toBe('Walshes');
    expect(['Smith', 'Stone', 'Lee', 'Brown'].every(oneSyllable)).toBe(true);
    expect(['Garcia', 'Kelly', 'Ng', 'Jones'].some(oneSyllable)).toBe(false);
  });
  it('every idea is a valid, unique hashtag for the test pairs', () => {
    for (const [a, b, surname, year] of PAIRS) {
      const out = ideas({ a, b, surname, year }).map(i => i.tag);
      for (const t of out) expect(t, `${a}/${b}: ${t}`).toMatch(TAG);
      expect(new Set(out.map(t => t.toLowerCase())).size, `${a}/${b}`).toBe(out.length);
    }
  });
  it('gives 30+ ideas with a surname and 12+ without', () => {
    expect(ideas({ a: 'Ana', b: 'Sam', surname: 'Garcia' }).length).toBeGreaterThanOrEqual(30);
    expect(ideas({ a: 'Ana', b: 'Sam', surname: 'Garcia', year: '2026' }).length).toBeGreaterThanOrEqual(30);
    expect(ideas({ a: 'Li', b: 'Bo' }).length).toBeGreaterThanOrEqual(12);
  });
  it('applies the template conditions', () => {
    const tags = (a: string, b: string, surname = '', year = '') => ideas({ a, b, surname, year }).map(i => i.tag);
    const garcia = tags('Ana', 'Sam', 'Garcia', '2026');
    expect(garcia).toEqual(expect.arrayContaining(['#AnaAndSam', '#TheGarcias', '#GarciaWedding2026', '#ToastToTheGarcias', '#AS26']));
    expect(garcia).not.toContain('#AllYouNeedIsGarcia');
    expect(tags('Sam', 'Sara', 'Stone')).toEqual(expect.arrayContaining(['#AllYouNeedIsStone', '#SimplyStone', '#SamLovesSara']));
    expect(tags('Kate', 'Liam', 'Kelly')).not.toContain('#KateLovesLiam');
    expect(tags('Priya', 'Tom', 'Smith-Jones')).toContain('#TheSmithJoneses');
    expect(tags('Jose', 'Lucia', 'Nunez')).toEqual(tags('José', 'Lucía', 'Núñez'));
    // No surname: no surname templates; no year: no year templates.
    const li = tags('Li', 'Bo');
    expect(ideas({ a: 'Li', b: 'Bo' }).some(i => i.group === 'surname')).toBe(false);
    expect(li.some(t => /\d/.test(t.replace('4ever', '')))).toBe(false);
    expect(tags('Ana', 'Sam', '', 'soon')).not.toContain('#AnaAndSamsoon');
  });
  it('drops ideas over 30 characters', () => {
    const out = ideas({ a: 'Bartholomew', b: 'Maximiliana', surname: 'Montgomery-Wellington' }).map(i => i.tag);
    expect(out.length).toBeGreaterThan(0);
    for (const t of out) expect(t.length).toBeLessThanOrEqual(31);
  });
  it('needs both first names', () => {
    expect(ideas({ a: 'Ana', b: '' })).toEqual([]);
    expect(ideas({ a: '', b: 'Sam', surname: 'Garcia' })).toEqual([]);
  });
  it('shuffles the same way for the same seed', () => {
    const list = ideas({ a: 'Ana', b: 'Sam', surname: 'Garcia' });
    expect(shuffle(list, 7)).toEqual(shuffle(list, 7));
    expect(shuffle(list, 7)).not.toEqual(shuffle(list, 8));
    expect([...shuffle(list, 7)].sort((x, y) => x.tag.localeCompare(y.tag))).toEqual([...list].sort((x, y) => x.tag.localeCompare(y.tag)));
  });
});

describe('hashtag letters without accents to strip', () => {
  it('spells ø, æ, ß, ł and friends in ASCII instead of splitting the name', () => {
    expect(part('Søren')).toBe('Soren');
    expect(part('Łukasz')).toBe('Lukasz');
    expect(part('Strauß')).toBe('Strauss');
    expect(part('Ægir')).toBe('Aegir');
    expect(part('Đorđe')).toBe('Dorde');
  });
  it('gives no ideas for names with no Latin letters, so the tool can say why', () => {
    expect(part('李')).toBe('');
    expect(ideas({ a: 'Ελένη', b: 'Sam' })).toEqual([]);
  });
});
