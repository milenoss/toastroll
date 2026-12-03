import { type Event, now, json } from './lib';
import { type Moment, venueNow, wall } from './dayplan';
import { type Ctx } from './api';
import { planDays } from './dayapi';

export type Period = { start: number; hours: 1 | 6; temp: number; wind_kmh: number; rain_mm: number };
export type Warning = { moment_id: string; kind: 'rain' | 'wind' | 'hot' | 'cold'; value: number; planb: boolean };

export function parseMet(j: any): Period[] {
  const out: Period[] = [];
  for (const t of j?.properties?.timeseries ?? []) {
    const d = t?.data, h: 1 | 6 | 0 = d?.next_1_hours ? 1 : d?.next_6_hours ? 6 : 0, start = Date.parse(t?.time) / 1000;
    if (!h || !(start > 0)) continue;
    out.push({ start, hours: h, temp: d.instant.details.air_temperature, wind_kmh: d.instant.details.wind_speed * 3.6, rain_mm: d[h === 1 ? 'next_1_hours' : 'next_6_hours'].details?.precipitation_amount ?? 0 });
  }
  return out;
}

const rainHit = (p: Period) => p.rain_mm >= (p.hours === 1 ? 0.5 : 2);
// local wall-clock minutes (same basis as wall()) of a period's start/end
const span = (p: Period, tz: string) => { const s = venueNow(tz, p.start * 1000); return [s, s + p.hours * 60]; };

export function warnings(moments: Moment[], periods: Period[], tz: string): Warning[] {
  const out: Warning[] = [];
  for (const m of [...moments].filter(m => m.outdoor).sort((a, b) => wall(a.day, a.start_min) - wall(b.day, b.start_min))) {
    const a = wall(m.day, m.start_min), b = a + m.len_min;
    const ps = periods.filter(p => { const [s, e] = span(p, tz); return s < b && e > a; });
    const rain = ps.filter(rainHit), wind = ps.filter(p => p.wind_kmh >= 30), hot = ps.filter(p => p.temp >= 32), cold = ps.filter(p => p.temp <= 5);
    const k = rain.length ? ['rain', Math.max(...rain.map(p => p.rain_mm))] : wind.length ? ['wind', Math.max(...wind.map(p => p.wind_kmh))] : hot.length ? ['hot', Math.max(...hot.map(p => p.temp))] : cold.length ? ['cold', Math.min(...cold.map(p => p.temp))] : null;
    if (k) out.push({ moment_id: m.id, kind: k[0] as Warning['kind'], value: k[1] as number, planb: !!m.planb?.trim() });
  }
  return out;
}

export function daySummary(periods: Period[], day: string, fromMin: number, toMin: number, tz: string) {
  const d0 = wall(day, 0), a = d0 + fromMin, b = d0 + toMin;
  const ps = periods.filter(p => { const [s, e] = span(p, tz); return s < b && e > a; });
  if (!ps.length) return null;
  const rs = ps.filter(rainHit);
  return {
    tmax: Math.max(...ps.map(p => p.temp)), rain_mm: Math.round(ps.reduce((n, p) => n + p.rain_mm, 0) * 10) / 10,
    rain_from: rs.length ? Math.max(Math.min(...rs.map(p => span(p, tz)[0])) - d0, fromMin) : null,
    rain_to: rs.length ? Math.min(Math.max(...rs.map(p => span(p, tz)[1])) - d0, toMin) : null,
    wind_max: Math.round(Math.max(...ps.map(p => p.wind_kmh))),
  };
}

type Row = { lat: number; lon: number; fetched_at: number; expires_at: number; last_modified: string | null; json: string };
const ymd = (min: number) => new Date(min * 60000).toISOString().slice(0, 10);

export async function weatherRes(c: Ctx, ev: Event): Promise<Response> {
  if (ev.plan !== 'full') return json({ status: 'locked' });
  if (ev.lat == null || ev.lon == null) return json({ status: 'nolocation' });
  const DB = c.env.DB, tz = ev.tz || 'UTC';
  const moments = (await DB.prepare('SELECT id, day, start_min, planned_min, len_min, title, place, outdoor, fixed, planb, planb_on FROM moments WHERE event_id=?').bind(ev.id).all<Moment>()).results;
  const days = [...new Set([...moments.map(m => m.day), ...(await planDays(DB, ev)).map(d => d.day), ...(moments.length ? [] : [ev.date])])].sort();
  const today = Math.floor(venueNow(tz) / 1440) * 1440, lim = today + 9 * 1440;
  const first = Date.parse(days[0] + 'T00:00:00Z') / 60000;
  if (first > lim) return json({ status: 'later', opens_on: ymd(first - 9 * 1440) });
  if (Date.parse(days[days.length - 1] + 'T00:00:00Z') / 60000 < today) return json({ status: 'past' });

  const t = now();
  let row = await DB.prepare('SELECT lat, lon, fetched_at, expires_at, last_modified, json FROM weather WHERE event_id=?').bind(ev.id).first<Row>();
  if (row && (row.lat !== ev.lat || row.lon !== ev.lon)) row = null;
  let stale = false;
  if (!row || t >= Math.max(row.fetched_at + 10800, row.expires_at)) {
    try {
      const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${ev.lat.toFixed(4)}&lon=${ev.lon.toFixed(4)}`, {
        headers: { 'User-Agent': `toastroll.com/1.0 ${c.env.SUPPORT_EMAIL}`, ...(row?.last_modified ? { 'If-Modified-Since': row.last_modified } : {}) }, signal: AbortSignal.timeout(4000),
      });
      const exp = Math.floor(Date.parse(r.headers.get('Expires') ?? '') / 1000) || 0;
      if (r.status === 304 && row) {
        row = { ...row, fetched_at: t, expires_at: exp };
        await DB.prepare('UPDATE weather SET fetched_at=?, expires_at=? WHERE event_id=?').bind(t, exp, ev.id).run();
      } else if (r.ok) {
        row = { lat: ev.lat, lon: ev.lon, fetched_at: t, expires_at: exp, last_modified: r.headers.get('Last-Modified'), json: JSON.stringify(parseMet(await r.json())) };
        await DB.prepare('INSERT INTO weather (event_id, lat, lon, fetched_at, expires_at, last_modified, json) VALUES (?,?,?,?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET lat=excluded.lat, lon=excluded.lon, fetched_at=excluded.fetched_at, expires_at=excluded.expires_at, last_modified=excluded.last_modified, json=excluded.json')
          .bind(ev.id, row.lat, row.lon, t, exp, row.last_modified, row.json).run();
      } else stale = true;
    } catch { stale = true; }
  }
  if (!row) return json({ status: 'unavailable' });
  const periods: Period[] = JSON.parse(row.json);
  return json({
    status: 'ok', units: ev.home_cur === 'USD' ? 'us' : 'metric', updated_at: row.fetched_at, stale,
    days: days.map(day => {
      const ms = moments.filter(m => m.day === day);
      return { day, summary: ms.length ? daySummary(periods, day, Math.min(...ms.map(m => m.start_min)), Math.min(2880, Math.max(...ms.map(m => m.start_min + m.len_min))) /* starts run to 2879: an after-party at 00:30 is 1470 */, tz) : daySummary(periods, day, 0, 1440, tz) };
    }),
    warnings: warnings(moments, periods, tz),
  });
}
