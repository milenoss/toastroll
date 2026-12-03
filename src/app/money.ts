export type Rates = { base: 'EUR'; day: string; rates: Record<string, number> };

export const CATEGORIES: readonly string[] = ['venue', 'catering', 'photo_video', 'music', 'flowers_decor', 'attire', 'beauty', 'rings', 'stationery', 'transport', 'accommodation', 'officiant', 'cake', 'favours', 'other'];
export const CATEGORY_LABEL: Record<string, string> = {
  venue: 'Venue', catering: 'Catering', photo_video: 'Photo & video', music: 'Music', flowers_decor: 'Flowers & decor', attire: 'Attire', beauty: 'Beauty',
  rings: 'Rings', stationery: 'Stationery', transport: 'Transport', accommodation: 'Accommodation', officiant: 'Officiant', cake: 'Cake', favours: 'Favours', other: 'Other',
};
const ROLE_CAT: Record<string, string> = { dj: 'music', band: 'music', photographer: 'photo_video', videographer: 'photo_video', caterer: 'catering', florist: 'flowers_decor', venue: 'venue' };
export const roleCategory = (role: string) => ROLE_CAT[role] ?? 'other';

let codes: Set<string> | undefined;
export const validCur = (c: unknown): c is string => {
  if (typeof c !== 'string' || !/^[A-Z]{3}$/.test(c)) return false;
  codes ??= new Set((Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('currency'));
  return codes.has(c);
};
export const decimals = (cur: string) => new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2;

export const MAX_MINOR = 1e12;
export const toMinor = (text: string, cur: string): number | null => {
  // commas only as thousands separators: "3.400,00" or "5,50" are rejected, not misread
  const t = text.replace(/\s/g, '');
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^\.\d+$/.test(t)) return null;
  // from the digits, not float maths (1.005 * 100 is 100.4999…); more decimals than the currency has is refused, never silently rounded
  const d = decimals(cur), [whole, frac = ''] = t.replace(/,/g, '').split('.');
  if (frac.length > d) return null;
  const n = Number((whole || '0') + frac.padEnd(d, '0'));
  return Number.isFinite(n) && n <= MAX_MINOR ? n : null;
};

export const fmtMoney = (minor: number, cur: string, whole = false) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, ...(whole && { minimumFractionDigits: 0, maximumFractionDigits: 0 }) }).format(minor / 10 ** decimals(cur));

export const convert = (minor: number, from: string, to: string, rates: Rates | null): number | null => {
  if (from === to) return minor;
  const rate = (c: string) => (c === 'EUR' ? 1 : rates?.rates[c]);
  const f = rate(from), t = rate(to);
  if (!f || !t) return null;
  return Math.round((minor / 10 ** decimals(from) / f) * t * 10 ** decimals(to));
};

const REGION_CUR: Record<string, string> = {
  GB: 'GBP', US: 'USD', IN: 'INR', AU: 'AUD', CA: 'CAD', CH: 'CHF', TH: 'THB', AE: 'AED', NP: 'NPR', ID: 'IDR', JP: 'JPY', NZ: 'NZD', SG: 'SGD', ZA: 'ZAR', MX: 'MXN', BR: 'BRL',
  ...Object.fromEntries(['IE', 'FR', 'DE', 'IT', 'ES', 'PT', 'NL', 'BE', 'AT', 'GR', 'FI'].map(r => [r, 'EUR'])),
};
export const suggestCur = (locale: string) => REGION_CUR[locale.split(/[-_]/)[1]?.toUpperCase() ?? ''] ?? 'USD';

export const lineSums = (line: { planned_c: number | null; actual_c: number | null }, pays: { amount_c: number; paid_at: number | null }[]) => {
  const total = pays.reduce((s, p) => s + p.amount_c, 0);
  const paid = pays.reduce((s, p) => s + (p.paid_at ? p.amount_c : 0), 0);
  const actual = line.actual_c ?? total;
  return { planned: line.planned_c ?? 0, actual, paid, left: Math.max(0, actual - paid) };
};
