import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';

describe('weather: venue coordinates', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const A = 'WEATHERCODE1';
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES ('w1', 'A & B', '2027-06-12', 'a@x', ?, 'Gw1', 0, 1, 'full', 'UTC')").bind(await hmacHex('pep', A)).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const call = async (code: string | null, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(code ? { authorization: 'Bearer ' + code } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const row = () => env.DB.prepare("SELECT lat, lon FROM events WHERE id='w1'").first<{ lat: number | null; lon: number | null }>();
  const wx = () => env.DB.prepare("SELECT COUNT(*) n FROM weather WHERE event_id='w1'").first<{ n: number }>().then(r => r!.n);
  const put = () => env.DB.prepare("INSERT OR REPLACE INTO weather (event_id, lat, lon, fetched_at, expires_at, json) VALUES ('w1', 1, 2, 0, 0, '{}')").run();

  it('create stores lat/lon', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ success: true }));
    try {
      const r = await call(null, 'POST', '/events', { names: 'C & D', date: new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10), email: 'c@x.com', turnstile: 'x', lat: 40.64912345, lon: 14.6115 });
      expect(r.status).toBe(201);
      const code = r.j.admin_code as string;
      const e = await env.DB.prepare('SELECT lat, lon FROM events WHERE admin_code_hash=?').bind(await hmacHex('pep', code)).first();
      expect(e).toEqual({ lat: 40.6491, lon: 14.6115 });
    } finally { fetchSpy.mockRestore(); }
  });
  it('PATCH rejects bad coords', async () => {
    for (const b of [{ lat: 91, lon: 0 }, { lat: 10 }, { lat: '1', lon: 2 }]) {
      const r = await call(A, 'PATCH', '/event/day', b);
      expect([r.status, r.j.error]).toEqual([400, 'lat']);
    }
  });
  it('PATCH sets, GET returns, null clears', async () => {
    await call(A, 'PATCH', '/event/day', { lat: 10.123456, lon: 20 });
    expect(await row()).toEqual({ lat: 10.1235, lon: 20 });
    const g = await call(A, 'GET', '/event/day');
    expect([g.j.basics.lat, g.j.basics.lon]).toEqual([10.1235, 20]);
    expect((await call(A, 'PATCH', '/event/day', { venue: 'Somewhere', lat: null, lon: null })).status).toBe(200);
    expect(await row()).toEqual({ lat: null, lon: null });
  });
  it('coord change drops cache', async () => {
    await call(A, 'PATCH', '/event/day', { lat: 1, lon: 2 });
    await put();
    await call(A, 'PATCH', '/event/day', { lat: 1, lon: 2 });
    expect(await wx()).toBe(1);
    await call(A, 'PATCH', '/event/day', { lat: 3, lon: 4 });
    expect(await wx()).toBe(0);
  });
  it('scrub clears coords and weather', async () => {
    const { runCron } = await import('../src/worker/cron');
    await env.DB.batch([
      env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, lat, lon) VALUES ('wgone', 'X & Y', '2020-01-01', 'x@x', 'hwgone', 'Gwgone', 0, 5, 6)"),
      env.DB.prepare("INSERT INTO weather (event_id, lat, lon, fetched_at, expires_at, json) VALUES ('wgone', 5, 6, 0, 0, '{}')"),
    ]);
    const fx = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 503 }));
    try { await runCron({ ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env); } finally { fx.mockRestore(); }
    expect(await env.DB.prepare("SELECT lat, lon, deleted_at FROM events WHERE id='wgone'").first<any>()).toMatchObject({ lat: null, lon: null });
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM weather WHERE event_id='wgone'").first<any>()).n).toBe(0);
  });
});

import { parseMet, warnings, daySummary, type Period } from '../src/worker/weather';

const P = (o: Partial<Period>): Period => ({ start: Date.parse('2027-06-12T10:00:00Z') / 1000, hours: 1, temp: 20, wind_kmh: 5, rain_mm: 0, ...o });
const M = (o: any = {}) => ({ id: 'm1', day: '2027-06-12', start_min: 600, planned_min: 600, len_min: 30, title: 't', place: null, outdoor: 1, fixed: 0, planb: null, planb_on: 0, ...o });
const kinds = (m: any, p: Period[]) => warnings([m], p, 'UTC').map(w => w.kind);

describe('weather: parse and warnings', () => {
  it('parseMet prefers 1h, falls back to 6h, skips neither, wind to km/h', () => {
    const d = (n1: any, n6: any) => ({ instant: { details: { air_temperature: 7, wind_speed: 5 } }, ...(n1 ? { next_1_hours: n1 } : {}), ...(n6 ? { next_6_hours: n6 } : {}) });
    const j = { properties: { timeseries: [
      { time: '2027-06-12T10:00:00Z', data: d({ details: { precipitation_amount: 0.3 } }, { details: { precipitation_amount: 9 } }) },
      { time: '2027-06-12T12:00:00Z', data: d(null, { details: { precipitation_amount: 2 } }) },
      { time: '2027-06-12T18:00:00Z', data: d(null, null) },
    ] } };
    expect(parseMet(j)).toEqual([
      { start: Date.parse('2027-06-12T10:00:00Z') / 1000, hours: 1, temp: 7, wind_kmh: 18, rain_mm: 0.3 },
      { start: Date.parse('2027-06-12T12:00:00Z') / 1000, hours: 6, temp: 7, wind_kmh: 18, rain_mm: 2 },
    ]);
  });
  it('rain thresholds per step size', () => {
    expect(kinds(M(), [P({ rain_mm: 0.8 })])).toEqual(['rain']);
    expect(kinds(M(), [P({ rain_mm: 0.4 })])).toEqual([]);
    expect(kinds(M(), [P({ hours: 6, rain_mm: 3 })])).toEqual(['rain']);
    expect(kinds(M(), [P({ hours: 6, rain_mm: 1.5 })])).toEqual([]);
  });
  it('outdoor only, wind, hot, cold, order, planb', () => {
    expect(kinds(M({ outdoor: 0 }), [P({ rain_mm: 5 })])).toEqual([]);
    expect(kinds(M(), [P({ wind_kmh: 31 })])).toEqual(['wind']);
    expect(kinds(M(), [P({ temp: 33 })])).toEqual(['hot']);
    expect(kinds(M(), [P({ temp: 5 })])).toEqual(['cold']);
    expect(warnings([M()], [P({ rain_mm: 1, wind_kmh: 40 })], 'UTC')[0]).toMatchObject({ kind: 'rain', value: 1, planb: false });
    expect(warnings([M({ planb: 'Tent' })], [P({ rain_mm: 1 })], 'UTC')[0].planb).toBe(true);
  });
  it('past-midnight moment reads next day', () => {
    const next = P({ start: Date.parse('2027-06-13T00:00:00Z') / 1000, rain_mm: 1 });
    expect(kinds(M({ start_min: 1470 }), [next])).toEqual(['rain']);
    expect(kinds(M({ start_min: 1470 }), [P({ rain_mm: 1 })])).toEqual([]);
  });
});

describe('weather: tz and range', () => {
  it('warnings use venue-local time (Europe/Rome winter)', () => {
    const p = [P({ start: Date.parse('2027-01-12T10:00:00Z') / 1000, rain_mm: 0.8 })];
    const w = (start_min: number) => warnings([M({ day: '2027-01-12', start_min })], p, 'Europe/Rome').map(x => x.kind);
    expect(w(660)).toEqual(['rain']);
    expect(w(600)).toEqual([]);
  });
  it('daySummary honours the moment range', () => {
    const at = (h: number, o: Partial<Period>) => P({ start: Date.parse(`2027-06-12T${String(h).padStart(2, '0')}:00:00Z`) / 1000, ...o });
    const ps = [at(3, { rain_mm: 2 }), at(19, {}), at(20, {})];
    expect(daySummary(ps, '2027-06-12', 1080, 1380, 'UTC')).toMatchObject({ rain_mm: 0, rain_from: null, rain_to: null });
    const r = daySummary([at(19, { rain_mm: 1 })], '2027-06-12', 1170, 1380, 'UTC');
    expect(r).toMatchObject({ rain_from: 1170, rain_to: 1200 });
  });
});

describe('weather: route', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const A = 'WXROUTECODE1';
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES ('r1', 'A & B', ?, 'a@x', ?, 'Gr1', 0, 1, 'full', 'UTC')").bind(day(2), await hmacHex('pep', A)).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const get = async () => {
    const r = await handleApi(new Request('http://x/api/event/weather', { headers: { authorization: 'Bearer ' + A } }), env);
    return { status: r.status, j: (await r.json()) as any };
  };
  const set = (sql: string, ...b: any[]) => env.DB.prepare(sql).bind(...b).run();
  const fixture = () => {
    const t0 = Math.floor(Date.now() / 3600000) * 3600000, ts: any[] = [];
    for (let i = 0; i < 60 + 20; i++) {
      const h6 = i >= 60, time = new Date(t0 + (h6 ? 60 * 3600000 + (i - 60) * 6 * 3600000 : i * 3600000)).toISOString();
      ts.push({ time, data: { instant: { details: { air_temperature: 21, wind_speed: 2 } }, [h6 ? 'next_6_hours' : 'next_1_hours']: { details: { precipitation_amount: 0 } } } });
    }
    return { properties: { timeseries: ts } };
  };
  const stub = (fn?: (url: string, init: any) => Response | Promise<Response>) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation((async (u: any, init: any) => fn ? fn(String(u), init) : Response.json(fixture(), { headers: { Expires: new Date(Date.now() + 600_000).toUTCString(), 'Last-Modified': 'Mon, 01 Jan 2027 00:00:00 GMT' } })) as any);

  it('locked, nolocation, later, past', async () => {
    const f = stub();
    try {
      await set("UPDATE events SET plan='photos', lat=1, lon=2 WHERE id='r1'");
      expect((await get()).j).toEqual({ status: 'locked' });
      expect(f).not.toHaveBeenCalled();
      await set("UPDATE events SET plan='full', lat=NULL, lon=NULL WHERE id='r1'");
      expect((await get()).j).toEqual({ status: 'nolocation' });
      await set("UPDATE events SET lat=1, lon=2, date=? WHERE id='r1'", day(20));
      expect((await get()).j).toEqual({ status: 'later', opens_on: day(11) });
      await set("UPDATE events SET date=? WHERE id='r1'", day(-1));
      expect((await get()).j).toEqual({ status: 'past' });
      expect(f).not.toHaveBeenCalled();
    } finally { f.mockRestore(); }
  });
  it('ok: fetch once with UA and rounded lat, cached within 3h, units', async () => {
    await set("UPDATE events SET date=?, lat=40.649123, lon=14.6115 WHERE id='r1'", day(2));
    const f = stub();
    try {
      const r = await get();
      expect(r.j).toMatchObject({ status: 'ok', units: 'metric', stale: false, warnings: [] });
      expect(r.j.days[0].summary.tmax).toBe(21);
      const [url, init] = f.mock.calls[0] as any;
      expect(url).toContain('lat=40.6491&lon=14.6115');
      expect(init.headers['User-Agent']).toContain('toastroll.com');
      await get();
      expect(f).toHaveBeenCalledTimes(1);
      await set("UPDATE events SET home_cur='USD' WHERE id='r1'");
      expect((await get()).j.units).toBe('us');
      await set("UPDATE events SET home_cur=NULL WHERE id='r1'");
    } finally { f.mockRestore(); }
  });
  it('a day whose only item is after midnight still gets a summary', async () => {
    const f = stub();
    try {
      await set("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title) VALUES ('late1', 'r1', ?, 1470, 1470, 60, 'After-party')", day(2));
      const r = await get();
      expect(r.j.days.find((d: any) => d.day === day(2)).summary).not.toBeNull(); // 00:30 to 01:30 the next morning
      await set("DELETE FROM moments WHERE id='late1'");
    } finally { f.mockRestore(); }
  });
  it('expired + 304 refreshes fetched_at, keeps json', async () => {
    await set("UPDATE weather SET fetched_at=1, expires_at=1 WHERE event_id='r1'");
    const before = await env.DB.prepare("SELECT json FROM weather WHERE event_id='r1'").first<any>();
    const f = stub(() => new Response(null, { status: 304 }));
    try {
      expect((await get()).j.status).toBe('ok');
      expect((f.mock.calls[0][1] as any).headers['If-Modified-Since']).toBe('Mon, 01 Jan 2027 00:00:00 GMT');
      const after = await env.DB.prepare("SELECT json, fetched_at FROM weather WHERE event_id='r1'").first<any>();
      expect(after.json).toBe(before.json);
      expect(after.fetched_at).toBeGreaterThan(1);
    } finally { f.mockRestore(); }
  });
  it('upstream failure: stale with cache, unavailable without', async () => {
    for (const fn of [() => new Response('x', { status: 500 }), () => { throw new Error('net'); }]) {
      const ok = stub(); await get(); ok.mockRestore();
      await set("UPDATE weather SET fetched_at=1, expires_at=1 WHERE event_id='r1'");
      const f = stub(fn);
      try {
        const r = await get();
        expect([r.status, r.j.status, r.j.stale]).toEqual([200, 'ok', true]);
        await set("DELETE FROM weather WHERE event_id='r1'");
        const u = await get();
        expect([u.status, u.j]).toEqual([200, { status: 'unavailable' }]);
      } finally { f.mockRestore(); }
      await set("DELETE FROM weather WHERE event_id='r1'");
    }
  });
});
