import { venueNow } from './dayplan';

// NOAA solar position equations. Minutes after local midnight of `date` in tz. Golden hour = elevation +6deg down to -0.833deg (sunset).
const rad = Math.PI / 180;
export function sunTimes(date: string, lat: number, lon: number, tz: string): { goldenStart: number; sunset: number } | 'polar-day' | 'polar-night' {
  const mid = Date.parse(date + 'T00:00:00Z');
  const noon = mid + (720 - 4 * lon) * 60000; // ponytail: one pass at local solar noon (~1 min error mid-latitudes), iterate at the event time if it matters
  const T = (noon / 86400000 + 2440587.5 - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * rad;
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289;
  const lam = (L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * rad)) * rad;
  const eps = (23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos((125.04 - 1934.136 * T) * rad)) * rad;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lam));
  const y = Math.tan(eps / 2) ** 2, l0 = L0 * rad;
  const eq = 4 / rad * (y * Math.sin(2 * l0) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(2 * l0) - y * y * Math.sin(4 * l0) / 2 - 1.25 * e * e * Math.sin(2 * M));
  const cosHa = (zen: number) => (Math.cos(zen * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  const at = (zen: number) => { // local minutes when the sun descends through zenith angle zen
    const ha = Math.acos(Math.max(-1, Math.min(1, cosHa(zen)))) / rad;
    return venueNow(tz, noon + (-eq + 4 * ha) * 60000) - mid / 60000;
  };
  const s = cosHa(90.833);
  if (s > 1) return 'polar-night';
  if (s < -1) return 'polar-day';
  return { goldenStart: at(84), sunset: at(90.833) };
}
