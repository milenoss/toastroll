// "Make them you": the choices for the couple's 3D characters. The picker shows them and the server accepts nothing else.
// The outfit and style names are the ones src/home/three draws.
export const SKIN = ['#f6d2b8', '#f0bd9b', '#e2a77e', '#c98a60', '#b9774c', '#8a5536', '#5e3a26'];
export const HAIR = [['#17110f', 'Black'], ['#3b2418', 'Dark brown'], ['#6b3a22', 'Brown'], ['#8a4f2c', 'Auburn'], ['#c99a5b', 'Blonde'], ['#9a9592', 'Grey'], ['#e7e1dc', 'White']];
export const STYLE = [['crop', 'Short'], ['quiff', 'Quiff'], ['bun', 'Bun'], ['topknot', 'Top knot'], ['bob', 'Bob'], ['long', 'Long'], ['curly', 'Curly'], ['bald', 'Bald']];
export const OUTFIT = [['gown', 'Gown'], ['navy', 'Navy suit'], ['light', 'Light suit']];

export type Look = { outfit: string; skin: string; style: string; hair: string };
export type Cast = [Look, Look];
export const DEFAULT: Cast = [{ outfit: 'gown', skin: '#f0bd9b', style: 'bun', hair: '#8a4f2c' }, { outfit: 'navy', skin: '#b9774c', style: 'crop', hair: '#17110f' }];

const has = (list: string[][], v: unknown) => list.some(x => x[0] === v);
export const isCast = (v: unknown): v is Cast => Array.isArray(v) && v.length === 2 && v.every(l => l && typeof l === 'object' && Object.keys(l).length === 4
  && SKIN.includes(l.skin) && has(HAIR, l.hair) && has(STYLE, l.style) && has(OUTFIT, l.outfit));

// "Tim & Kylie" → ['Tim', ' & ', 'Kylie']; anything that isn't two names stays whole
export const twoNames = (names: string | null) => {
  const m = /^(.+?)(\s*[&+]\s*|\s+and\s+)(.+)$/i.exec(names ?? '');
  return m && !/[&+]|\sand\s/i.test(m[3]) ? [m[1], m[2], m[3]] as const : null;
};
// how many ordinary letters wide a name is: Chinese, Japanese, Korean and emoji count double
export const wide = (s: string) => [...s].reduce((n, c) => n + (c.codePointAt(0)! >= 0x1100 ? 2 : 1), 0);
