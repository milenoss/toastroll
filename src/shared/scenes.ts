// Day plan 3D (docs/dashboard-screens.md): which little scene stands for each moment on the path.
// The eight scenes in src/home/three/worlds.js, then the dashboard's getting ready and couple portraits, in their order there. Each is used once per day, by the first moment it fits.
const RULES: RegExp[] = [
  /\b(ceremony|vows|pheras|nikah|church|shaadi)\b/i,
  /\b(drinks|cocktails?|aperitivo|aperitif|welcome)\b/i,
  /\b(dinner|lunch|reception|wedding breakfast|brunch|breakfast)\b/i,
  /\b(speech|speeches|toasts?)\b/i,
  /\bcake\b/i,
  /\b(first dance|dancing|party)\b/i,
  /\bsparklers?\b/i,
  /\bfireworks?\b/i,
  /\b(getting ready|get ready|hair|make-?up|prep)\b/i,
  /\b(portraits?|photos?|photoshoot|photo shoot)\b/i,
];
// the two dashboard scenes live in the spare stands, so the path still holds 8 + SPARE
export const SCENES = RULES.length, SPARE = 12, MAX_3D = 8 + SPARE;

// one stand per moment, in the order given: a scene index, a spare stand (8 and up), or null past MAX_3D (list only)
export function standsFor(titles: string[]): (number | null)[] {
  const used = new Set<number>();
  let spare = SCENES, shown = 0;
  return titles.map(t => {
    if (shown >= MAX_3D) return null;
    const s = RULES.findIndex((r, i) => !used.has(i) && r.test(t));
    shown++;
    if (s >= 0) { used.add(s); return s; }
    return spare < MAX_3D ? spare++ : (shown--, null);
  });
}
