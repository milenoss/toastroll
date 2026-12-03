import { describe, it, expect } from 'vitest';
import { sunTimes } from '../src/worker/sun';

// Expected sunsets (local minutes after midnight). timeanddate.com returned HTTP 403 to WebFetch and curl, so the independent
// reference is api.sunrise-sunset.org (formatted=0, UTC), converted to local time by hand.
const cases: [string, number, number, string, string, number][] = [
  // 2027-06-21 sunset 20:21:33 UTC = 21:21 BST
  ['London', 51.5074, -0.1278, 'Europe/London', '2027-06-21', 21 * 60 + 21.5],
  // 2026-11-14 sunset 15:44:57 UTC = 16:45 CET (api queried at Ravello coordinates 40.6491, 14.6115)
  ['Ravello', 40.6491, 14.6115, 'Europe/Rome', '2026-11-14', 16 * 60 + 45],
  // 2026-12-21 sunset 09:05:22 UTC = 20:05 AEDT
  ['Sydney', -33.8688, 151.2093, 'Australia/Sydney', '2026-12-21', 20 * 60 + 5.4],
];

describe('sunTimes', () => {
  for (const [name, lat, lon, tz, d, exp] of cases)
    it(name, () => {
      const r = sunTimes(d, lat, lon, tz);
      if (typeof r === 'string') throw new Error(r);
      expect(Math.abs(r.sunset - exp)).toBeLessThanOrEqual(2);
      expect(r.goldenStart).toBeLessThan(r.sunset);
      expect(r.sunset - r.goldenStart).toBeGreaterThanOrEqual(25);
      expect(r.sunset - r.goldenStart).toBeLessThanOrEqual(120);
    });
  it('Tromso polar day and night', () => {
    expect(sunTimes('2027-06-21', 69.6492, 18.9553, 'Europe/Oslo')).toBe('polar-day');
    expect(sunTimes('2026-12-21', 69.6492, 18.9553, 'Europe/Oslo')).toBe('polar-night');
  });
});
