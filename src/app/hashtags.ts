// Wedding hashtag ideas from names. Pure, so the page can prerender real ideas.
// Tokens: A/B = first names, S = surname, Ss = surname plural, a/b = initials, Y = year, YY = its last two digits.

export type Group = 'simple' | 'surname' | 'punny' | 'short';
export type Idea = { tag: string; group: Group };
export type Input = { a: string; b: string; surname?: string; year?: string };

// "José" → "Jose", "smith-jones" → "SmithJones", "McDonald" stays, "GARCIA" → "Garcia".
// Letters with no accent to strip (ø, æ, ß, ł…) get an ASCII spelling first, or they'd split the name: Søren → SRen.
const ASCII: Record<string, string> = { ø: 'o', Ø: 'O', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe', ß: 'ss', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', þ: 'th', Þ: 'Th', ð: 'd', Ð: 'D', ı: 'i' };
export function part(raw: string): string {
  return raw.replace(/[øØæÆœŒßłŁđĐþÞðÐı]/g, c => ASCII[c]).normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean)
    .map(w => (w === w.toLowerCase() || w === w.toUpperCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w[0].toUpperCase() + w.slice(1)))
    .join('');
}
// English surname plurals: Jones → Joneses, Kelly → Kellys, Garcia → Garcias.
export const plural = (s: string) => (/(s|x|z|ch|sh)$/i.test(s) ? s + 'es' : s + 's');
// One vowel group after dropping a silent final e: Smith, Stone, Lee, Brown. A heuristic, so the pun only shows when it's likely to read right.
export const oneSyllable = (s: string) => {
  const w = s.toLowerCase().replace(/(?<=..[^aeiouy])e$/, '');
  return (w.match(/[aeiouy]+/g) ?? []).length === 1;
};
const ALLIT: Record<string, string> = { B: 'Blissfully', C: 'Cheers', D: 'Destined', F: 'Forever', H: 'Happily', J: 'Just', L: 'Lucky', M: 'Married', N: 'Newly', P: 'Perfectly', S: 'Simply', T: 'Totally', W: 'Wedded' };

type T = [group: Group, make: (v: V) => string, when?: (v: V) => boolean];
type V = { A: string; B: string; S: string; Ss: string; a: string; b: string; Y: string; YY: string };
const hasS = (v: V) => !!v.S, hasY = (v: V) => !!v.Y;
const TEMPLATES: T[] = [
  ['simple', v => `${v.A}And${v.B}`],
  ['simple', v => `${v.B}And${v.A}`],
  ['simple', v => `${v.A}And${v.B}${v.Y}`, hasY],
  ['simple', v => `${v.A}TiesTheKnotWith${v.B}`],
  ['simple', v => `${v.A}And${v.B}Forever`],
  ['simple', v => `${v.A}${v.B}Wedding`],
  ['simple', v => `${v.A}And${v.B}SayIDo`],
  ['simple', v => `${v.A}Weds${v.B}`],
  ['simple', v => `${v.A}And${v.B}EverAfter`],
  ['simple', v => `HappilyEver${v.A}${v.B}`],
  ['simple', v => `${v.A}And${v.B}TieTheKnot`],
  ['simple', v => `${v.A}${v.B}LoveStory`],
  ['simple', v => `${v.A}And${v.B}sBigDay`],
  ['simple', v => `${v.A}${v.B}${v.Y}`, hasY],
  ['surname', v => `The${v.Ss}`, hasS],
  ['surname', v => `The${v.S}Wedding`, hasS],
  ['surname', v => `${v.S}Wedding${v.Y}`, v => hasS(v) && hasY(v)],
  ['surname', v => `HappilyEver${v.S}`, hasS],
  ['surname', v => `MeetThe${v.Ss}`, hasS],
  ['surname', v => `The${v.Ss}GetHitched`, hasS],
  ['surname', v => `AlwaysAndForever${v.S}`, hasS],
  ['surname', v => `TheNew${v.Ss}`, hasS],
  ['surname', v => `OfficiallyThe${v.Ss}`, hasS],
  ['surname', v => `The${v.Ss}SayIDo`, hasS],
  ['surname', v => `${v.Ss}ForLife`, hasS],
  ['surname', v => `${v.S}EverAfter`, hasS],
  ['surname', v => `${v.S}PartyOfTwo`, hasS],
  ['punny', v => `ToastToThe${v.Ss}`, hasS],
  ['punny', v => `FinallyThe${v.Ss}`, hasS],
  ['punny', v => `${v.S}Squad`, hasS],
  ['punny', v => `KeepingUpWithThe${v.Ss}`, hasS],
  ['punny', v => `AllYouNeedIs${v.S}`, v => hasS(v) && oneSyllable(v.S)],
  ['punny', v => `${ALLIT[v.S[0]]}${v.S}`, v => hasS(v) && !!ALLIT[v.S[0]]],
  ['punny', v => `${v.A}Loves${v.B}`, v => v.A[0] === v.B[0]],
  ['short', v => `${v.a}${v.b}${v.YY}`, hasY],
  ['short', v => `${v.a}${v.b}4ever`],
  ['short', v => `${v.a}${v.b}Wed`],
  ['short', v => `The${v.Ss}${v.YY}`, v => hasS(v) && hasY(v)],
];

export const TAG = /^#[A-Za-z0-9]{2,30}$/;

export function ideas({ a, b, surname = '', year = '' }: Input): Idea[] {
  const A = part(a), B = part(b), S = part(surname);
  if (!A || !B) return [];
  const y = year.trim(), Y = /^(19|20|21)\d\d$/.test(y) ? y : '';
  const v: V = { A, B, S, Ss: S ? plural(S) : '', a: A[0], b: B[0], Y, YY: Y.slice(2) };
  const seen = new Set<string>(), out: Idea[] = [];
  for (const [group, make, when] of TEMPLATES) {
    if (when && !when(v)) continue;
    const tag = '#' + make(v);
    const k = tag.toLowerCase();
    if (!TAG.test(tag) || seen.has(k)) continue;
    seen.add(k); out.push({ tag, group });
  }
  return out;
}

// Seeded shuffle (mulberry32 + Fisher–Yates), so "Shuffle" is reproducible in tests.
export function shuffle<X>(list: X[], seed: number): X[] {
  let t = seed >>> 0;
  const rnd = () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
