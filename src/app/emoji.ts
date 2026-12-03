// decoration only: render with aria-hidden, never inside labels or opener keys
// first row that matches wins, whole words, any case
const MOMENT: [RegExp, string][] = [
  [/\b(drinks|cocktails?|aperitivo|aperitif)\b/i, '🥂'],
  [/\bwedding breakfast\b/i, '🍽️'],
  [/\b(pre-?wedding|shoot)\b/i, '📷'],
  [/\b(getting ready|hair|make-?up)\b/i, '💄'],
  [/\b(mehendi|mehndi|henna)\b/i, '🌿'],
  [/\bhaldi\b/i, '💛'],
  [/\bsangeet\b/i, '🎶'],
  [/\bbaraat\b/i, '🐎'],
  [/\b(ceremony|vows|pheras|nikah|church|shaadi)\b/i, '💍'],
  [/\bfirst dance\b/i, '💃'],
  [/\b(portraits?|photos?)\b/i, '📸'],
  [/\b(dinner|lunch|reception)\b/i, '🍽️'],
  [/\b(brunch|breakfast)\b/i, '🥐'],
  [/\b(speech|speeches|toasts?)\b/i, '🎤'],
  [/\bcake\b/i, '🎂'],
  [/\b(fireworks?|sparklers?)\b/i, '🎆'],
  [/\b(party|dancing)\b/i, '🎉'],
  [/\b(arrivals?|welcome)\b/i, '👋'],
  [/\b(farewell|last song)\b/i, '🌙'],
  [/\bwedding day\b/i, '💍'],
];
export const momentEmoji = (title: string) => MOMENT.find(([r]) => r.test(title))?.[1] ?? '';

const ROLE: Record<string, string> = { dj: '🎧', band: '🎸', photographer: '📸', videographer: '🎥', caterer: '🍽️', fireworks: '🎆', florist: '💐', venue: '🏛️', mc: '🎤', coordinator: '📋', other: '🤝' };
export const roleEmoji = (role: string) => ROLE[role] ?? '🤝';

// rain beats wind; no summary, no emoji
export const wxEmoji = (s?: { rain_mm: number; wind_max: number }) => !s ? '' : s.rain_mm >= 1 ? '🌧️' : s.wind_max >= 40 ? '💨' : '☀️';
