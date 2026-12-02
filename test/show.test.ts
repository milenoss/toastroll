import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';

// live slideshow: acceptance criteria 1, 5, 6, 7, 8, 9
describe('live slideshow api', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const PAID = 'ABCDEFGHJKMN', UNPAID = 'PQRSTUVWXYZ2';
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const photo = (id: string, by: string | null, opt: { hidden?: boolean; type?: string; size?: number } = {}) =>
    env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, thumb_key, uploader_name, content_type, size, created_at, hidden_at) VALUES (?, 's1', ?, ?, ?, ?, ?, 0, ?)")
      .bind(id, `events/s1/${id}.jpg`, `events/s1/${id}.thumb.jpg`, by, opt.type ?? 'image/jpeg', opt.size ?? 1000, opt.hidden ? 1 : null).run();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at) VALUES ('s1', 'Tim & Kylie', '2027-06-12', 'a@x', ?, 'ABCDEFGH', 0, 1, ?)").bind(await hmacHex('pep', PAID), now() + 86400).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('s2', 'A & B', '2027-06-12', 'a@x', ?, 'JKMNPQRS', 0)").bind(await hmacHex('pep', UNPAID)).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('only a paid, open album can turn it on; turning on twice keeps the link', async () => {
    const no = await call('POST', '/event/show', { code: UNPAID, body: {} });
    expect(no.status).toBe(409);
    const a = await call('POST', '/event/show', { code: PAID, body: {} });
    expect(a.status).toBe(200);
    expect(a.j.show_token).toMatch(/^[A-Z2-9]{20}$/);
    expect((await call('POST', '/event/show', { code: PAID, body: {} })).j.show_token).toBe(a.j.show_token);
    expect((await call('GET', '/event', { code: PAID })).j.show_token).toBe(a.j.show_token);
  });

  it('serves newest visible photos, skips hidden and huge videos, counts named guests', async () => {
    await photo('p1', 'Sam'); await photo('p2', ' sam '); await photo('p3', null); await photo('p4', 'Ana', { hidden: true });
    await photo('p5', 'Rob', { type: 'video/mp4', size: 200e6 }); await photo('p6', 'Rob', { type: 'video/mp4', size: 5e6 });
    const token = (await call('GET', '/event', { code: PAID })).j.show_token;
    const r = await call('GET', '/show/' + token);
    expect(r.status).toBe(200);
    expect(r.j.items.map((p: any) => p.id)).toEqual(['p6', 'p3', 'p2', 'p1']);
    expect(r.j).toMatchObject({ names: 'Tim & Kylie', guest_code: 'ABCDEFGH', total: 5, guests: 2 });
    expect(r.j.items[0].url).toContain('response-cache-control=private');
    expect(r.j.items[0].url).toContain('inline');
    const again = await call('GET', '/show/' + token); // same signed URL between polls, so the browser caches it
    expect(again.j.items[0].url).toBe(r.j.items[0].url);
  });

  it('a guest upload while a screen is live says so; without one it does not', async () => {
    const done = () => call('POST', '/e/ABCDEFGH/upload-complete', { body: { id: 'p1' } });
    expect((await done()).j).toEqual({ photo_id: 'p1', on_screen: true });
    await env.DB.prepare("UPDATE events SET show_seen_at=? WHERE id='s1'").bind(now() - 300).run();
    expect((await done()).j.on_screen).toBe(false);
  });

  it('turning off kills the old link with a 404; turning on again gives a new one', async () => {
    const old = (await call('GET', '/event', { code: PAID })).j.show_token;
    expect((await call('DELETE', '/event/show', { code: PAID, body: {} })).status).toBe(200);
    const gone = await call('GET', '/show/' + old);
    expect(gone.status).toBe(404); expect(gone.j.error).toBe('show_off');
    expect((await call('GET', '/show/not-a-token')).status).toBe(404);
    const fresh = (await call('POST', '/event/show', { code: PAID, body: {} })).j.show_token;
    expect(fresh).not.toBe(old);
  });

  it('a closed album answers 409, a deleted one 404, and too many polls 429', async () => {
    const token = (await call('GET', '/event', { code: PAID })).j.show_token;
    await env.DB.prepare("UPDATE events SET frozen_at=1 WHERE id='s1'").run();
    expect((await call('GET', '/show/' + token)).status).toBe(409);
    await env.DB.prepare("UPDATE events SET frozen_at=NULL, delete_requested_at=1 WHERE id='s1'").run();
    expect((await call('GET', '/show/' + token)).status).toBe(404);
    await env.DB.prepare("UPDATE events SET delete_requested_at=NULL WHERE id='s1'").run();
    const w = now() - (now() % 3600);
    await env.DB.prepare('INSERT INTO rl (key, window_start, count) VALUES (?, ?, 1000) ON CONFLICT(key) DO UPDATE SET count=1000, window_start=?2').bind('show:' + token, w).run();
    expect((await call('GET', '/show/' + token)).status).toBe(429);
  });
});

describe('slideshow queue', async () => {
  const { arrivals } = await import('../src/app/showQueue');
  const it_ = (id: string, by: string | null, type = 'image/jpeg') => ({ id, by, type, size: 1, url: 'u' + id, thumb: null });
  it('first load seeds silently; later, 3 per guest jump the queue, oldest first, one notice each', () => {
    const seen = new Set<string>();
    expect(arrivals(seen, [it_('a', 'Sam')], true)).toEqual({ jump: [], notices: [] });
    const sam = Array.from({ length: 10 }, (_, k) => it_('s' + String(k).padStart(2, '0'), k % 2 ? 'sam ' : 'Sam')).reverse(); // server sends newest first
    const r = arrivals(seen, [it_('v', null, 'video/mp4'), ...sam, it_('a', 'Sam')], false);
    expect(r.jump.map(i => i.id)).toEqual(['s00', 's01', 's02', 'v']);
    expect(r.notices).toEqual(['Sam just added 10 photos', 'A guest just added 1 video']);
    expect(arrivals(seen, [it_('a', 'Sam')], false)).toEqual({ jump: [], notices: [] }); // unhidden or still there: never new again
  });
});
