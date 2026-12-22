import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { now, DAY, photoId, type Env } from '../src/worker/lib';
import { runCron } from '../src/worker/cron';

// The nightly job's destructive steps (backend §6.6): marking, the folder walk with the bucket lock, the budget, the stale scrub.
// A fake bucket answers the S3 list and DELETE calls; everything else on the network gets a 503.
describe('cron deletion', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const bucket = new Set<string>(), deleted: string[] = [];
  const keyAt = (ev: string, ageDays: number, ext = 'jpg') => {
    const ms = Date.now() - ageDays * 864e5;
    return `events/${ev}/${ms.toString(32).padStart(10, '0')}${photoId().slice(10)}.${ext}`;
  };
  const fakeBucket = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: any, init?: any) => {
    const req = u instanceof Request ? u : new Request(String(u), init), url = new URL(req.url);
    if (!url.hostname.endsWith('r2.cloudflarestorage.com')) return new Response(null, { status: 503 });
    if (req.method === 'DELETE') { const k = decodeURIComponent(url.pathname.split('/').slice(2).join('/')); deleted.push(k); bucket.delete(k); return new Response(null, { status: 204 }); }
    const prefix = url.searchParams.get('prefix') ?? '', after = url.searchParams.get('start-after') ?? '';
    const keys = [...bucket].filter(k => k.startsWith(prefix) && k > after).sort();
    return new Response(`<ListBucketResult>${keys.slice(0, 1000).map(k => `<Key>${k}</Key>`).join('')}<IsTruncated>${keys.length > 1000}</IsTruncated></ListBucketResult>`);
  });
  const one = <T = any>(sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).first<T>();
  const add = (id: string, extra: Record<string, unknown>) => {
    const row: Record<string, unknown> = { id, names: 'A & B', date: '2025-01-01', email: 'a@x', admin_code_hash: 'h' + id, guest_code: ('G' + id).toUpperCase().padEnd(8, '0').slice(0, 8), created_at: 1, ...extra };
    return env.DB.prepare(`INSERT INTO events (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => '?')})`).bind(...Object.values(row)).run();
  };

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', OPERATOR_EMAIL: 'ops@x', SUPPORT_EMAIL: 'h@x', RESEND_API_KEY: '', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  afterEach(() => { vi.restoreAllMocks(); bucket.clear(); deleted.length = 0; });

  it('a delete request older than 7 days is marked; 3 days later old files go, young ones wait for the lock, then the rows go', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await add('d1', { paid_at: 1, expires_at: now() + 400 * DAY, delete_requested_at: now() - 8 * DAY });
    await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, content_type, size, created_at) VALUES ('p1', 'd1', 'k', 'image/jpeg', 1, 1)").run();
    fakeBucket();
    await runCron(env);
    expect((await one("SELECT deleting_at FROM events WHERE id='d1'")).deleting_at).toBeGreaterThan(0);
    expect(deleted).toEqual([]); // the 3-day lag: nothing touched yet

    const old = keyAt('d1', 60), young = keyAt('d1', 2), youngThumb = keyAt('d1', 2, 'thumb.jpg');
    [old, young, youngThumb].forEach(k => bucket.add(k));
    await env.DB.prepare("UPDATE events SET deleting_at=? WHERE id='d1'").bind(now() - 4 * DAY).run();
    await runCron(env);
    expect(deleted).toEqual([old]); // a young file's DELETE would "succeed" and keep it: never sent
    const q = (await env.DB.prepare("SELECT r2_key, not_before FROM pending_deletes WHERE r2_key LIKE 'events/d1/%' ORDER BY r2_key").all<any>()).results;
    expect(q.map(r => r.r2_key).sort()).toEqual([young, youngThumb].sort());
    expect(q.every(r => r.not_before > now() + 28 * DAY)).toBe(true);
    const e = await one("SELECT deleted_at, names, email FROM events WHERE id='d1'");
    expect(e.deleted_at).toBeGreaterThan(0);
    expect([e.names, e.email]).toEqual([null, null]);
    expect(await one("SELECT 1 FROM photos WHERE event_id='d1'")).toBeNull();
  });

  it('a delete request waits while a payment dispute is open', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await add('dz', { paid_at: 1, expires_at: now() + 400 * DAY, delete_requested_at: now() - 8 * DAY, frozen_at: now() - DAY });
    fakeBucket();
    await runCron(env);
    expect((await one("SELECT deleting_at FROM events WHERE id='dz'")).deleting_at).toBeNull();
  });
  it('files whose lock has passed still go when a big deletion uses the budget', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await add('dq', { paid_at: 1, expires_at: 1, deleting_at: now() - 4 * DAY });
    for (let i = 0; i < 5; i++) bucket.add(keyAt('dq', 60 + i));
    const ripe = keyAt('zz', 90); bucket.add(ripe);
    await env.DB.prepare('INSERT INTO pending_deletes (r2_key, not_before) VALUES (?, ?)').bind(ripe, now() - DAY).run();
    fakeBucket();
    await runCron(env, 3);
    expect(deleted).toContain(ripe);
    expect(await one('SELECT 1 FROM pending_deletes WHERE r2_key=?', ripe)).toBeNull();
    await runCron(env, 3); await runCron(env, 3); // let dq finish for the tests below
  });
  it('photos of a wedding on its way out are never sent to Jev', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await add('dj', { paid_at: 1, expires_at: now() + 400 * DAY, plan: 'full', jev_on: 1, jev_on_at: 1, delete_requested_at: now() - DAY });
    await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, thumb_key, content_type, size, created_at, jev_v) VALUES ('pj', 'dj', 'k', 'events/dj/t.jpg', 'image/jpeg', 1, ?, 0)").bind(now() - 60).run();
    const f = fakeBucket();
    await runCron({ ...env, TYPESAFE_API_KEY: 'x' } as Env);
    expect(f.mock.calls.some(([u]: any[]) => String(u instanceof Request ? u.url : u).includes('typesafe'))).toBe(false);
    expect(f.mock.calls.some(([u]: any[]) => String(u instanceof Request ? u.url : u).includes('events/dj/t.jpg'))).toBe(false);
  });
  it('running out of budget mid-folder keeps the rows; a later run finishes', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await add('d2', { paid_at: 1, expires_at: 1, deleting_at: now() - 4 * DAY });
    await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, content_type, size, created_at) VALUES ('p2', 'd2', 'k', 'image/jpeg', 1, 1)").run();
    for (let i = 0; i < 5; i++) bucket.add(keyAt('d2', 60 + i));
    fakeBucket();
    await runCron(env, 3);
    expect(deleted).toHaveLength(3);
    expect((await one("SELECT deleted_at FROM events WHERE id='d2'")).deleted_at).toBeNull(); // files left: rows stay
    expect(await one("SELECT 1 FROM photos WHERE event_id='d2'")).not.toBeNull();
    await runCron(env, 3);
    expect(bucket.size).toBe(0);
    expect((await one("SELECT deleted_at FROM events WHERE id='d2'")).deleted_at).toBeGreaterThan(0);
  });

  it('the stale scrub queues mood images for deletion and clears the mood link', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await add('s1', { created_at: now() - 800 * DAY, date: '2024-01-01', mood_link: 'https://pin.example/x' });
    await env.DB.prepare("INSERT INTO mood (id, event_id, r2_key, content_type, size, created_at) VALUES ('m1', 's1', 'events/s1/m1.mood.jpg', 'image/jpeg', 5, ?)").bind(now() - 700 * DAY).run();
    fakeBucket();
    await runCron(env);
    const e = await one("SELECT deleted_at, mood_link FROM events WHERE id='s1'");
    expect(e.deleted_at).toBeGreaterThan(0);
    expect(e.mood_link).toBeNull();
    // queued by the scrub (which runs after step 5), already past its lock: the next night deletes it
    expect(await one("SELECT 1 FROM pending_deletes WHERE r2_key='events/s1/m1.mood.jpg'")).not.toBeNull();
    await runCron(env);
    expect(deleted).toContain('events/s1/m1.mood.jpg');
    expect(await one("SELECT 1 FROM pending_deletes WHERE r2_key='events/s1/m1.mood.jpg'")).toBeNull();
  });
});
