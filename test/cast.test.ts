import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { DEFAULT, isCast, twoNames, wide } from '../src/shared/cast';

describe('names', () => {
  it('splits a couple, leaves the rest whole', () => {
    expect(twoNames('Tim & Kylie')).toEqual(['Tim', ' & ', 'Kylie']);
    expect(twoNames('Sandy and Andy')).toEqual(['Sandy', ' and ', 'Andy']);
    expect(twoNames('A+B')).toEqual(['A', '+', 'B']);
    for (const s of ['Thimas', 'Anderson', 'A & B & C', '', null]) expect(twoNames(s)).toBeNull();
    expect([wide('Tim'), wide('美咲'), wide('🥂')]).toEqual([3, 4, 2]);
  });
});

describe('saving the characters', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const patch = async (cast: unknown) => {
    const req = new Request('http://x/api/event', { method: 'PATCH', headers: { authorization: 'Bearer ABCDEFGHJKMN', 'content-type': 'application/json' }, body: JSON.stringify({ cast }) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const stored = async () => (await env.DB.prepare("SELECT cast_json FROM events WHERE id='c1'").first<{ cast_json: string | null }>())!.cast_json;
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('c1', 'A & B', '2027-06-12', 'a@x', ?, 'ABCDEFGH', 0)").bind(await hmacHex('pep', 'ABCDEFGHJKMN')).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('keeps a valid pair and gives it back', async () => {
    expect(isCast(DEFAULT)).toBe(true);
    const cast = [{ ...DEFAULT[0], outfit: 'light', style: 'curly' }, DEFAULT[1]], r = await patch(cast);
    expect([r.status, r.j.cast]).toEqual([200, cast]);
  });
  it('refuses anything else and changes nothing', async () => {
    const was = await stored(), [a, b] = DEFAULT;
    for (const bad of [null, {}, [], [a], [a, b, a], [a, null], [a, { ...b, hair: '#1d1514' }], [a, { ...b, outfit: 'cape' }], [a, { ...b, extra: 1 }], [{ ...a, skin: ['#f0bd9b'] }, b], 'x'])
      expect([JSON.stringify(bad), (await patch(bad)).status]).toEqual([JSON.stringify(bad), 400]);
    expect(await stored()).toBe(was);
  });
});
