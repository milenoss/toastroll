// Pose ideas shown to guests: the couple's own, or these when they wrote none
export const EXAMPLES = [
  'The hype squad: cheer at the camera like the couple just walked in.',
  'The oil painting: pose stiff and deadly serious, like an 1800s family portrait.',
  "Wrong wedding: stare at the camera in shock, like you just realised you're at the wrong wedding.",
  'Paparazzi: crowd round one guest, phones out, like a celebrity just arrived.',
  'Signature move: everyone freezes mid-way through their best dance move.',
];

// Fisher-Yates; the new deck never starts with the text just shown (compared by text, so duplicates behave)
export function shuffle(list: string[], lastText: string | null, rand = Math.random): string[] {
  const d = [...list];
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  const k = d.findIndex(s => s !== lastText);
  if (k > 0) [d[0], d[k]] = [d[k], d[0]];
  return d;
}
