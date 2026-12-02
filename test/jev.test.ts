import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, imageSize, type Env, type Event } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { judgePhoto } from '../src/worker/jev';
import { runCron } from '../src/worker/cron';

// Replay step 6, Jev: AC3 (guess), AC6 (isolation), AC12 (settings and guest copy).
const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, ...Array(12).fill(0)]);
const KEY = 'tsk_secret_key_123';

describe('Jev', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const FULL = 'ABCDEFGHJKMN';
  const jobs: Promise<unknown>[] = [];
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env, undefined, p => { jobs.push(p); }).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  // R2 serves the thumbnail (and HEAD for adoption); Jev answers with `answer`
  let thumb = jpeg(560, 315), answer: () => Response = () => new Response('{}');
  const sent: any[] = [];
  const stub = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: any, init?: any) => {
    const url = String(u instanceof Request ? u.url : u), method = u instanceof Request ? u.method : init?.method;
    if (url.startsWith('https://api.typesafe.ai/')) { sent.push({ headers: init.headers, body: JSON.parse(init.body) }); return answer(); }
    if (method === 'HEAD') return new Response(null, { headers: { 'content-length': '100', 'content-type': 'image/jpeg' } });
    return new Response(thumb);
  });
  const ok = (junk: number, extra: object = {}) => () => new Response(JSON.stringify({ model: 'jev-1.14.0', answers: { junk: { type: 'noul', noul: junk }, ...extra }, usage: { input_tokens: 900, output_tokens: 3 } }));
  const ev = async (id = 'j1') => (await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(id).first<Event>())!;
  const photo = (id: string, o: { type?: string; thumb?: boolean; src?: string; ev?: string; created?: number } = {}) =>
    env.DB.prepare('INSERT INTO photos (id, event_id, r2_key, thumb_key, content_type, size, created_at, taken_src) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
      .bind(id, o.ev ?? 'j1', `events/j1/${id}.jpg`, o.thumb === false ? null : `events/j1/${id}.thumb.jpg`, o.type ?? 'image/jpeg', o.created ?? now(), o.src ?? 'none').run();
  const row = (id: string) => env.DB.prepare('SELECT jev_junk, jev_moment FROM photos WHERE id=?').bind(id).first<any>();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', TYPESAFE_API_KEY: KEY } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz, jev_on, jev_on_at) VALUES ('j1', 'A & B', '2027-06-12', 'a@x', ?, 'ABCDEFGH', 0, 1, ?, 'full', 'UTC', 1, 0)")
      .bind(await hmacHex('pep', FULL), now() + 400 * 86400).run();
    const titles = ['Getting ready', 'Ceremony', 'Speeches', 'First dance', 'Cake', 'Sparklers'];
    for (const [i, t] of titles.entries())
      await env.DB.prepare("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title, place) VALUES (?, 'j1', '2027-06-12', ?, ?, 30, ?, 'Villa')").bind('m' + (i + 1), 600 + i * 60, 600 + i * 60, t).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  afterEach(() => { vi.restoreAllMocks(); sent.length = 0; jobs.length = 0; answer = () => new Response('{}'); thumb = jpeg(560, 315); });

  it('reads JPEG size from the SOF header', () => {
    expect(imageSize(jpeg(560, 315))).toEqual([560, 315]);
    const j = jpeg(560, 315), padded = new Uint8Array(j.length + 1); padded.set(j.subarray(0, 2)); padded[2] = 0xff; padded.set(j.subarray(2), 3); // a fill byte before the next marker
    expect(imageSize(padded)).toEqual([560, 315]);
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('a failing Jev never touches the upload: row in, same response, one ok:false line (AC6)', async () => {
    const logs: string[] = []; vi.spyOn(console, 'log').mockImplementation(x => { logs.push(String(x)); });
    stub(); answer = () => new Response('busy', { status: 529 });
    const u = await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'a.jpg', type: 'image/jpeg', size: 100, thumb_size: 50 } });
    const done = await call('POST', '/e/ABCDEFGH/upload-complete', { body: { id: u.j.id } });
    expect(done.status).toBe(200); expect(Object.keys(done.j).sort()).toEqual(['on_screen', 'photo_id']);
    await Promise.all(jobs);
    expect(sent).toHaveLength(1);
    expect(await row(done.j.photo_id)).toEqual({ jev_junk: null, jev_moment: null });
    expect(logs.map(l => JSON.parse(l)).filter(l => l.jev)).toEqual([expect.objectContaining({ jev: 'j1', ok: false, status: 529 })]);
  });

  it('an empty answer leaves the photo unjudged, so cron asks again', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    stub(); answer = () => new Response(JSON.stringify({ answers: {} }));
    await photo('empty1');
    await judgePhoto(env, await ev(), 'empty1');
    expect((await env.DB.prepare("SELECT jev_v FROM photos WHERE id='empty1'").first<{ jev_v: number }>())!.jev_v).toBeLessThan(2);
  });

  it('a timeout is caught and logged, nothing thrown', async () => {
    const logs: string[] = []; vi.spyOn(console, 'log').mockImplementation(x => { logs.push(String(x)); });
    stub(); answer = () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); };
    await photo('to1');
    await expect(judgePhoto(env, await ev(), 'to1')).resolves.toBeUndefined();
    expect(JSON.parse(logs.find(l => l.includes('"jev"'))!)).toMatchObject({ ok: false, status: 'TimeoutError' });
  });

  it('stores junk, and a moment only when fits and p are both ≥ 0.7; never asks for a moment on EXIF photos (AC3)', async () => {
    stub();
    await photo('g1'); answer = ok(0.1, { moment: { type: 'choice', choice: 'm2', probabilities: { m2: 0.8 } }, fits: { type: 'noul', noul: 0.9 } });
    await judgePhoto(env, await ev(), 'g1'); expect(await row('g1')).toEqual({ jev_junk: 0.1, jev_moment: 'm2' });
    await photo('g2'); answer = ok(0.2, { moment: { type: 'choice', choice: 'm2', probabilities: { m2: 0.8 } }, fits: { type: 'noul', noul: 0.5 } });
    await judgePhoto(env, await ev(), 'g2'); expect(await row('g2')).toEqual({ jev_junk: 0.2, jev_moment: null });
    await photo('g3', { src: 'exif' }); answer = ok(0.95, { moment: { type: 'choice', choice: 'm3', probabilities: { m3: 0.9 } }, fits: { type: 'noul', noul: 0.9 } });
    await judgePhoto(env, await ev(), 'g3'); expect(await row('g3')).toEqual({ jev_junk: 0.95, jev_moment: 'm3' }); // a timed photo is asked too: Replay decides when to use it
    expect(Object.keys(sent[2].body.questions).sort()).toEqual(['fits', 'junk', 'moment']);
    expect(sent[0].headers['TypeSafe-Danger-Zone-Images']).toBe('true');
    expect(sent[0].body).toMatchObject({ model: 'jev-1.14.0', state: { photo: expect.any(String) } });
    expect(sent[0].body.assets[sent[0].body.state.photo]).toMatchObject({ type: 'image', format: 'jpg' });
  });

  it('shuffles the moment options per call, and logs no image, titles or key', async () => {
    const logs: string[] = []; vi.spyOn(console, 'log').mockImplementation(x => { logs.push(String(x)); });
    stub(); answer = ok(0.1);
    for (let k = 0; k < 6; k++) { await photo('s' + k); await judgePhoto(env, await ev(), 's' + k); }
    const orders = new Set(sent.map(s => Object.keys(s.body.questions.moment.criteria).join()));
    expect(orders.size).toBeGreaterThan(1);
    expect(sent[0].body.questions.moment.criteria.m1).toBe('Getting ready, Villa');
    const out = logs.join('\n');
    expect(out).not.toMatch(new RegExp([KEY, 'Getting ready', 'Villa', sent[0].body.assets[sent[0].body.state.photo].data_base64.slice(0, 12)].join('|')));
  });

  it('no call without the key, with the switch off, on Photos tier, for video or audio, out-of-range sizes, or over the hourly cap', async () => {
    stub(); answer = ok(0.1);
    await photo('n1'); await photo('n2', { type: 'video/mp4', thumb: false }); await photo('n3', { type: 'audio/mp4', thumb: false }); await photo('n4');
    await judgePhoto({ ...env, TYPESAFE_API_KEY: undefined }, await ev(), 'n1');
    await judgePhoto(env, { ...(await ev()), jev_on: 0 }, 'n1');
    await judgePhoto(env, { ...(await ev()), plan: 'photos' }, 'n1');
    await judgePhoto(env, await ev(), 'n2'); await judgePhoto(env, await ev(), 'n3');
    thumb = jpeg(480, 270); await judgePhoto(env, await ev(), 'n4'); // an old 480 px thumbnail
    thumb = jpeg(2000, 1000); await judgePhoto(env, await ev(), 'n4');
    expect(sent).toHaveLength(0);
    thumb = jpeg(560, 315);
    await env.DB.prepare("INSERT OR REPLACE INTO rl (key, window_start, count) VALUES ('jev:j1', ?, 1000)").bind(now() - (now() % 3600)).run();
    await judgePhoto(env, await ev(), 'n1');
    expect(sent).toHaveLength(0);
    await env.DB.prepare("DELETE FROM rl WHERE key='jev:j1'").run();
  });

  it('cron judges at most 100 pending photos a run, from the last 30 days only', async () => {
    stub(); answer = ok(0.1);
    await env.DB.prepare('UPDATE photos SET jev_junk=0, jev_v=2').run();
    for (let k = 0; k < 98; k++) await photo('c' + k);
    await photo('week', { created: now() - 8 * 86400 }); await photo('month', { created: now() - 29 * 86400 });
    await photo('old', { created: now() - 31 * 86400 });
    await runCron(env);
    expect(sent).toHaveLength(100);
    expect((await row('week')).jev_junk).toBe(0.1);
    expect((await row('month')).jev_junk).toBe(0.1);
    expect((await row('old')).jev_junk).toBeNull();
  }, 60_000);

  it('cron re-judges photos from before v2, keeps what the couple kept, and does not retry a size skip', async () => {
    stub(); answer = ok(0.3);
    await env.DB.prepare('UPDATE photos SET jev_junk=0, jev_v=2').run();
    await photo('v1'); await photo('kept'); await photo('tiny');
    await env.DB.prepare("UPDATE photos SET jev_junk=0.9, jev_v=1 WHERE id='v1'").run();
    await env.DB.prepare("UPDATE photos SET jev_junk=-1, jev_v=1 WHERE id='kept'").run();
    thumb = jpeg(100, 100); await judgePhoto(env, await ev(), 'tiny'); thumb = jpeg(560, 315);
    await judgePhoto(env, await ev(), 'kept');
    expect((await row('kept')).jev_junk).toBe(-1);
    sent.length = 0;
    await env.DB.prepare("UPDATE photos SET jev_v=1 WHERE id='kept'").run();
    await runCron(env);
    expect(sent).toHaveLength(1);
    expect((await row('v1')).jev_junk).toBe(0.3);
    expect((await row('kept')).jev_junk).toBe(-1);
  }, 60_000);

  it('cron never judges a photo uploaded before the switch was turned on: those guests were not told', async () => {
    stub(); answer = ok(0.1);
    await env.DB.prepare('UPDATE photos SET jev_junk=0, jev_v=2').run();
    await env.DB.prepare('UPDATE events SET jev_on_at=? WHERE id=?').bind(now() - 3600, 'j1').run();
    await photo('before', { created: now() - 2 * 3600 }); await photo('after', { created: now() - 60 });
    await runCron(env);
    expect((await row('before')).jev_junk).toBeNull();
    expect((await row('after')).jev_junk).toBe(0.1);
    await env.DB.prepare('UPDATE events SET jev_on_at=0 WHERE id=?').bind('j1').run();
  }, 60_000);

  it('turning the switch on stamps the time; staying on keeps it; off then on stamps again', async () => {
    const at = async () => (await ev()).jev_on_at;
    await call('PATCH', '/event', { code: FULL, body: { jev_on: false } });
    const t0 = now(); await call('PATCH', '/event', { code: FULL, body: { jev_on: true } });
    const first = await at(); expect(first).toBeGreaterThanOrEqual(t0);
    await env.DB.prepare('UPDATE events SET jev_on_at=5 WHERE id=?').bind('j1').run();
    await call('PATCH', '/event', { code: FULL, body: { jev_on: true } });
    expect(await at()).toBe(5);
    await call('PATCH', '/event', { code: FULL, body: { jev_on: false } }); await call('PATCH', '/event', { code: FULL, body: { jev_on: true } });
    expect(await at()).toBeGreaterThanOrEqual(t0);
    await env.DB.prepare('UPDATE events SET jev_on_at=0 WHERE id=?').bind('j1').run();
  });

  it('the switch: Full and a key only; guests are told when it is on (AC12)', async () => {
    expect((await call('GET', '/event', { code: FULL })).j).toMatchObject({ jev_on: true, jev_available: true });
    expect((await call('GET', '/e/ABCDEFGH')).j.jev).toBe(true);
    expect((await call('PATCH', '/event', { code: FULL, body: { jev_on: false } })).status).toBe(200);
    expect((await call('GET', '/e/ABCDEFGH')).j.jev).toBe(false);
    const keyless = { ...env, TYPESAFE_API_KEY: undefined } as Env, e0 = env; env = keyless;
    expect((await call('GET', '/event', { code: FULL })).j.jev_available).toBe(false);
    expect((await call('PATCH', '/event', { code: FULL, body: { jev_on: true } })).status).toBe(402);
    env = e0;
  });
});
