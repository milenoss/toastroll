import { describe, it, expect, beforeAll, afterAll, vi, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, type Env } from '../src/worker/lib';
import { handleApi, adopt } from '../src/worker/api';
import { exifTime, takenOf } from '../src/app/exif';
import { resolveTaken } from '../src/worker/replay';

// Replay, build step 1: capture time. AC3, AC5 (backfill route), AC7.

// A JPEG with an APP1 Exif block: IFD0 → ExifIFD with DateTimeOriginal and, optionally, OffsetTimeOriginal.
export function jpegWithExif(date: string, offset?: string, little = true) {
  const tags: [number, string][] = [[0x9003, date + '\0'], ...(offset ? [[0x9011, offset + '\0'] as [number, string]] : [])];
  const ifd0 = 8, exifIfd = ifd0 + 2 + 12 + 4, data = exifIfd + 2 + tags.length * 12 + 4;
  const tiff = new DataView(new ArrayBuffer(data + tags.reduce((n, [, s]) => n + s.length, 0)));
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d); tiff.setUint16(2, 42, little); tiff.setUint32(4, ifd0, little);
  tiff.setUint16(ifd0, 1, little); tiff.setUint16(ifd0 + 2, 0x8769, little); tiff.setUint16(ifd0 + 4, 4, little); tiff.setUint32(ifd0 + 6, 1, little); tiff.setUint32(ifd0 + 10, exifIfd, little);
  tiff.setUint16(exifIfd, tags.length, little);
  let at = data;
  tags.forEach(([tag, s], k) => {
    const e = exifIfd + 2 + k * 12;
    tiff.setUint16(e, tag, little); tiff.setUint16(e + 2, 2, little); tiff.setUint32(e + 4, s.length, little); tiff.setUint32(e + 8, at, little);
    for (const ch of s) tiff.setUint8(at++, ch.charCodeAt(0));
  });
  const body = new Uint8Array(tiff.buffer), app1Len = 2 + 6 + body.length;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, app1Len >> 8, app1Len & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0, ...body, 0xff, 0xda, 0, 2]);
}

describe('EXIF capture time', () => {
  it('reads DateTimeOriginal and the offset, in either byte order', () => {
    expect(exifTime(jpegWithExif('2027:06:12 14:05:09', '+08:00').buffer)).toEqual({ local: '2027-06-12T14:05:09', offset: '+08:00' });
    expect(exifTime(jpegWithExif('2027:06:12 14:05:09', undefined, false).buffer)).toEqual({ local: '2027-06-12T14:05:09' });
  });
  it('returns null for no Exif, a blank date, truncation and non-JPEGs', () => {
    expect(exifTime(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer)).toBeNull();
    expect(exifTime(jpegWithExif('0000:00:00 00:00:00').buffer)).toBeNull();
    expect(exifTime(jpegWithExif('2027:06:12 14:05:09').slice(0, 30).buffer)).toBeNull();
    expect(exifTime(new TextEncoder().encode('GIF89a').buffer)).toBeNull();
  });
  it('EXIF wins; a file time is trusted only when older than the pick by more than 5 minutes', async () => {
    const picked = Date.UTC(2027, 5, 13, 10);
    const exif = new Blob([jpegWithExif('2027:06:12 14:05:09')], { type: 'image/jpeg' });
    expect(await takenOf(exif, 'a.jpg', picked, picked)).toEqual({ src: 'exif', local: '2027-06-12T14:05:09' });
    const plain = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/heic' });
    expect(await takenOf(plain, 'a.heic', picked, picked - 3600e3)).toEqual({ src: 'file', at: (picked - 3600e3) / 1000 });
    expect(await takenOf(plain, 'a.heic', picked, picked - 60e3)).toEqual({ src: 'none' }); // a fresh library copy says "now"
    expect(await takenOf(plain, 'a.heic', picked, 0)).toEqual({ src: 'none' });
  });
  it('an iPhone HEIC original: the shot time comes from its Exif item, not the pick time', async () => {
    // fixtures/taken.heic: made by macOS sips from a JPEG whose Exif says 2027:06:12 16:05:30 +08:00
    const heic = new Blob([readFileSync('test/fixtures/taken.heic')], { type: 'image/heic' }), picked = Date.UTC(2027, 5, 13, 10);
    expect(await takenOf(heic, 'IMG_0001.HEIC', picked, picked)).toEqual({ src: 'exif', local: '2027-06-12T16:05:30', offset: '+08:00' });
    expect(await takenOf(new Blob([readFileSync('test/fixtures/taken.heic')]), 'IMG_0001.heic', picked, picked)).toMatchObject({ src: 'exif' }); // no type, by name
  });
});

describe('resolving a capture time on the server', () => {
  const created = Date.parse('2027-06-13T10:00:00Z') / 1000, date = '2027-06-12';
  it('uses the EXIF offset, else the venue time zone (DST-correct), else gives up', () => {
    expect(resolveTaken({ src: 'exif', local: '2027-06-12T14:00:00', offset: '+08:00' }, created, null, date)).toEqual({ taken_at: Date.parse('2027-06-12T06:00:00Z') / 1000, taken_src: 'exif' });
    expect(resolveTaken({ src: 'exif', local: '2027-06-12T14:00:00' }, created, 'Europe/London', date)).toEqual({ taken_at: Date.parse('2027-06-12T13:00:00Z') / 1000, taken_src: 'exif' });
    expect(resolveTaken({ src: 'exif', local: '2027-01-12T14:00:00' }, created, 'Europe/London', date).taken_at).toBe(Date.parse('2027-01-12T14:00:00Z') / 1000);
    expect(resolveTaken({ src: 'exif', local: '2027-06-12T14:00:00' }, created, null, date)).toEqual({ taken_at: null, taken_src: 'none' });
  });
  it('a file time is kept; anything taken after upload, years off, or malformed is not trusted', () => {
    expect(resolveTaken({ src: 'file', at: created - 3600 }, created, null, date)).toEqual({ taken_at: created - 3600, taken_src: 'file' });
    expect(resolveTaken({ src: 'file', at: created + 3600 }, created, null, date).taken_src).toBe('none');
    expect(resolveTaken({ src: 'file', at: Date.parse('2001-01-01') / 1000 }, created, null, date).taken_src).toBe('none');
    for (const bad of [null, 'x', { src: 'exif', local: 'yesterday' }, { src: 'file', at: 1.5 }, { src: 'none' }, { src: 'exif', local: '2027-06-12T14:00:00' }])
      expect(resolveTaken(bad, created, bad && (bad as any).local ? 'Not/AZone' : null, date)).toEqual({ taken_at: null, taken_src: 'none' });
  });
});

describe('capture time through upload, adoption and backfill', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const FULL = 'ABCDEFGHJKMN', PHOTOS = 'PQRSTUVWXYZ2';
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  // R2 HEAD answers "uploaded, right size and type"
  const r2ok = (size: number, type: string) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 200, headers: { 'content-length': String(size), 'content-type': type, etag: '"e"' } }));
  const row = (id: string) => env.DB.prepare('SELECT taken_at, taken_src FROM photos WHERE event_id=? AND r2_key LIKE ?').bind('r1', `events/r1/${id}.%`).first<any>();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ins = "INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz) VALUES (?, 'A & B', ?, 'a@x', ?, ?, 0, 1, ?, ?, 'Asia/Makassar')";
    const d = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
    await env.DB.prepare(ins).bind('r1', d, await hmacHex('pep', FULL), 'ABCDEFGH', now() + 86400, 'full').run();
    await env.DB.prepare(ins).bind('r2', d, await hmacHex('pep', PHOTOS), 'JKMNPQRS', now() + 86400, 'photos').run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  afterEach(() => vi.restoreAllMocks());

  it('one address can claim at most 10 GB per half hour, so it cannot block the other guests', async () => {
    const claim = () => call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'v.mp4', type: 'video/mp4', size: 1e9 } });
    for (let i = 0; i < 10; i++) expect((await claim()).status).toBe(200);
    expect(await claim()).toMatchObject({ status: 429, j: { error: 'too_many' } });
    await env.DB.batch([env.DB.prepare("DELETE FROM pending_uploads WHERE event_id='r1'"), env.DB.prepare("DELETE FROM rl WHERE key LIKE 'ubytes:%'")]);
  });
  it('upload-url keeps the client time, upload-complete resolves it in the venue zone', async () => {
    const at = now() - 7200, local = new Date((at + 8 * 3600) * 1000).toISOString().slice(0, 19); // Makassar is UTC+8, no DST
    const u = await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'a.jpg', type: 'image/jpeg', size: 100, taken: { src: 'exif', local } } });
    expect(u.status).toBe(200);
    r2ok(100, 'image/jpeg');
    expect((await call('POST', '/e/ABCDEFGH/upload-complete', { body: { id: u.j.id } })).status).toBe(200);
    expect(await row(u.j.id)).toEqual({ taken_at: at, taken_src: 'exif' });
  });

  it('album space: claimed sizes never fill it, a finished upload counts, a deleted photo gives its space back', async () => {
    const Q = 100e9, bytes = async () => (await env.DB.prepare("SELECT bytes_reserved b FROM events WHERE id='r1'").first<{ b: number }>())!.b;
    await env.DB.prepare("UPDATE events SET bytes_reserved=? WHERE id='r1'").bind(Q - 1000).run();
    const claims = [];
    for (let i = 0; i < 5; i++) claims.push(await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'v.mp4', type: 'video/mp4', size: 900 } }));
    expect(claims.map(c => c.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await bytes()).toBe(Q - 1000); // nothing reserved by asking
    r2ok(900, 'video/mp4');
    const done = await call('POST', '/e/ABCDEFGH/upload-complete', { body: { id: claims[0].j.id } });
    expect(done.status).toBe(200);
    expect(await bytes()).toBe(Q - 100);
    // a second upload started before the album filled, finishing now, would pass the quota: refused, nothing counted, not retried at night
    const late = await call('POST', '/e/ABCDEFGH/upload-complete', { body: { id: claims[1].j.id } });
    expect([late.status, late.j.error]).toEqual([413, 'quota_reached']);
    expect(await bytes()).toBe(Q - 100);
    expect(await env.DB.prepare('SELECT 1 FROM pending_uploads WHERE id=?').bind(claims[1].j.id).first()).toBeNull();
    expect((await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'v.mp4', type: 'video/mp4', size: 900 } })).j.error).toBe('quota_reached');
    expect((await call('DELETE', `/photos/${done.j.photo_id}`, { code: FULL })).status).toBe(200);
    expect(await bytes()).toBe(Q - 1000);
    await env.DB.batch([env.DB.prepare("UPDATE events SET bytes_reserved=0 WHERE id='r1'"), env.DB.prepare("DELETE FROM pending_uploads WHERE event_id='r1'")]);
  });

  it('a retried upload-complete racing the first makes one photo, counts its space once and keeps the file', async () => {
    const u = await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'd.jpg', type: 'image/jpeg', size: 70 } });
    const p = await env.DB.prepare('SELECT * FROM pending_uploads WHERE id=?').bind(u.j.id).first<any>(); // both calls read the row before either finished
    const bytes = async () => (await env.DB.prepare("SELECT bytes_reserved b FROM events WHERE id='r1'").first<{ b: number }>())!.b, b0 = await bytes();
    r2ok(70, 'image/jpeg');
    const a = await adopt(env, p, null), b = await adopt(env, p, null);
    expect(b).toEqual(a);
    expect((await env.DB.prepare('SELECT COUNT(*) n FROM photos WHERE r2_key=?').bind(p.r2_key).first<{ n: number }>())!.n).toBe(1);
    expect(await bytes()).toBe(b0 + 70);
    expect(await env.DB.prepare('SELECT 1 FROM pending_deletes WHERE r2_key=?').bind(p.r2_key).first()).toBeNull();
  });

  it('an orphan adopted by cron keeps its capture time (AC7); one from before Replay stays unasked', async () => {
    const u = await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'b.heic', type: 'image/heic', size: 50, taken: { src: 'file', at: now() - 600 } } });
    const p = await env.DB.prepare('SELECT * FROM pending_uploads WHERE id=?').bind(u.j.id).first<any>();
    r2ok(50, 'image/heic');
    expect(typeof (await adopt(env, p, null))).toBe('object');
    expect((await row(u.j.id)).taken_src).toBe('file');
    const old = await call('POST', '/e/ABCDEFGH/upload-url', { body: { name: 'c.jpg', type: 'image/jpeg', size: 10 } });
    const q = await env.DB.prepare('SELECT * FROM pending_uploads WHERE id=?').bind(old.j.id).first<any>();
    expect(q.taken_json).toBeNull();
    r2ok(10, 'image/jpeg'); await adopt(env, q, null);
    expect(await row(old.j.id)).toEqual({ taken_at: null, taken_src: null });
  });

  it('backfill resolves up to 50, marks unusable ones none, skips already-asked rows, and is Full-only', async () => {
    const t = now();
    for (const id of ['b1', 'b2', 'b3']) await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, content_type, size, created_at) VALUES (?, 'r1', ?, 'image/jpeg', 1, ?)").bind(id, `events/r1/${id}.jpg`, t).run();
    await env.DB.prepare("UPDATE photos SET taken_src='exif', taken_at=5 WHERE id='b3'").run();
    const r = await call('POST', '/event/replay/taken', { code: FULL, body: [{ id: 'b1', taken: { src: 'file', at: t - 100 } }, { id: 'b2', taken: { src: 'none' } }, { id: 'b3', taken: { src: 'file', at: t - 1 } }, { id: 'nope' }] });
    expect(r.j).toEqual({ ok: true, updated: 2, placed: 1, outside: 0, none: 1 }); // no plan yet: a readable time counts as placed
    const got = (await env.DB.prepare("SELECT id, taken_at, taken_src FROM photos WHERE id IN ('b1','b2','b3') ORDER BY id").all()).results;
    expect(got).toEqual([{ id: 'b1', taken_at: t - 100, taken_src: 'file' }, { id: 'b2', taken_at: null, taken_src: 'none' }, { id: 'b3', taken_at: 5, taken_src: 'exif' }]);
    expect((await call('POST', '/event/replay/taken', { code: FULL, body: Array(51).fill({ id: 'b1' }) })).status).toBe(400);
    expect((await call('POST', '/event/replay/taken', { code: PHOTOS, body: [] })).status).toBe(402);
  });

  it('backfill says a photo taken days before the plan is outside the day, not placed', async () => {
    const t = now(), later = new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 10);
    await env.DB.prepare("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title, buffer) VALUES ('mo1', 'r1', ?, 900, 900, 60, 'Ceremony', 0)").bind(later).run();
    await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, content_type, size, created_at) VALUES ('b4', 'r1', 'events/r1/b4.jpg', 'image/jpeg', 1, ?)").bind(t).run();
    try {
      const r = await call('POST', '/event/replay/taken', { code: FULL, body: [{ id: 'b4', taken: { src: 'file', at: t - 60 } }] });
      expect(r.j).toEqual({ ok: true, updated: 1, placed: 0, outside: 1, none: 0 });
    } finally { await env.DB.prepare("DELETE FROM moments WHERE id='mo1'").run(); }
  });
});

// ---- build step 2: assignment (AC1, AC3, AC4) ----
import { assign, inOrder, outsideDay, type RItem, type RMoment } from '../src/worker/replay';

const D1 = '2027-06-12', D2 = '2027-06-13';
const T = (day: string, hm: string) => Date.parse(`${day}T${hm}:00Z`) / 1000; // venue in UTC for these
const M = (id: string, start_min: number, len_min: number, title: string, extra: Partial<RMoment> = {}): RMoment => ({ id, day: D1, start_min, planned_min: start_min, len_min, title, ...extra });
const PLAN: RMoment[] = [
  M('m1', 600, 120, 'Getting ready'), M('m2', 840, 60, 'Ceremony'), M('b1', 900, 0, 'Buffer', { buffer: 1 }),
  M('m3', 1140, 300, 'Reception'), M('m4', 1320, 45, 'Cake'), M('m5', 1500, 30, 'Sparklers'), M('m6', 600, 120, 'Brunch', { day: D2 }),
];
const I = (id: string, taken_at: number | null, extra: Partial<RItem> = {}): RItem =>
  ({ id, content_type: 'image/jpeg', taken_at, taken_src: taken_at === null ? 'none' : 'exif', created_at: T(D2, '20:00'), moment_id: null, jev_junk: null, jev_moment: null, ...extra });
const where = (items: RItem[], plan = PLAN, tz: string | null = 'UTC') => { const r = assign(plan, tz, items); return Object.fromEntries(items.map(i => [i.id, r.at.get(i.id)])); };

describe('outsideDay matches where assign() sends a photo', () => {
  it('is true exactly when the time falls outside a day either side of the plan', () => {
    const edge = T(D1, '00:00') - 86400; // the first second Replay still sorts
    expect(outsideDay(PLAN, 'UTC', edge)).toBe(false);
    expect(outsideDay(PLAN, 'UTC', edge - 1)).toBe(true);
    expect(where([I('x', edge - 1)]).x!.key).toBe('unsorted');
    expect(where([I('y', edge)]).y!.key).toBe('before');
    const end = T(D2, '00:00') + 2 * 86400; // multi-day plan: a day after the last day (D2)
    expect(outsideDay(PLAN, 'UTC', end - 1)).toBe(false);
    expect(outsideDay(PLAN, 'UTC', end)).toBe(true);
    expect(outsideDay(PLAN.filter(m => m.buffer), 'UTC', edge - 1)).toBe(false); // only buffers: no plan
    expect(outsideDay(PLAN, null, edge - 1)).toBe(false); // no time zone has its own message
  });
});

describe('Replay assignment', () => {
  it('sorts by the moment in progress, then the one that just ended, then the gaps', () => {
    const got = where([
      I('ready', T(D1, '10:30')), I('justAfter', T(D1, '12:00')), I('vows', T(D1, '14:30')), I('afterVows', T(D1, '15:30')),
      I('cake', T(D1, '22:30')), I('dancing', T(D1, '23:30')), I('sparks', T(D2, '01:10')), I('gap', T(D2, '09:00')), I('brunch', T(D2, '10:30')),
      I('eve', T(D1, '08:00')), I('home', T(D2, '13:00')), I('throwback', T('2027-06-20', '12:00')), I('noTime', null),
    ]);
    expect(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v!.key]))).toEqual({
      ready: 'm1', justAfter: 'm1', vows: 'm2', afterVows: 'm2', cake: 'm4', dancing: 'm3', sparks: 'm5', gap: 'between', brunch: 'm6',
      eve: 'before', home: 'after', throwback: 'unsorted', noTime: 'unsorted',
    });
    expect(got.vows!.src).toBe('exif');
  });
  it('buffers form no group; same-start ties go to the shorter moment', () => {
    const r = assign([...PLAN, M('m7', 840, 30, 'Photos')], 'UTC', [I('a', T(D1, '14:10'))]);
    expect(r.groups.map(g => g.key)).not.toContain('b1');
    expect(r.at.get('a')!.key).toBe('m7');
  });
  it('a guess places a timed photo that falls outside the plan, never one inside a moment', () => {
    const got = where([I('eve', T(D1, '08:00'), { jev_moment: 'm2' }), I('gap', T(D2, '09:00'), { jev_moment: 'm5' }), I('home', T(D2, '13:00'), { jev_moment: 'm6' }), I('vows', T(D1, '14:30'), { jev_moment: 'm1' })]);
    expect([got.eve, got.gap, got.home]).toEqual([{ key: 'm2', src: 'guess' }, { key: 'm5', src: 'guess' }, { key: 'm6', src: 'guess' }]);
    expect(got.vows).toEqual({ key: 'm2', src: 'exif' });
  });
  it('a guess never overrules a time inside a moment; pins win, and a pin to a deleted moment is computed', () => {
    const got = where([
      I('guessed', null, { jev_moment: 'm2' }), I('kept', T(D1, '22:30'), { jev_moment: 'm1' }), I('far', T('2027-06-20', '12:00'), { taken_src: 'file', jev_moment: 'm3' }),
      I('pinned', T(D1, '10:30'), { moment_id: 'after', jev_moment: 'm2' }), I('stale', T(D1, '10:30'), { moment_id: 'gone' }), I('gonePin', null, { jev_moment: 'gone' }),
    ]);
    expect(got.guessed).toEqual({ key: 'm2', src: 'guess' });
    expect(got.kept).toEqual({ key: 'm4', src: 'exif' });
    expect(got.far).toEqual({ key: 'm3', src: 'guess' });
    expect(got.pinned).toEqual({ key: 'after', src: 'pin' });
    expect(got.stale).toEqual({ key: 'm1', src: 'exif' });
    expect(got.gonePin!.key).toBe('unsorted');
  });
  it('probable accidents gather at the end unless kept or pinned', () => {
    const got = where([I('j', T(D1, '10:30'), { jev_junk: 0.9 }), I('k', T(D1, '10:30'), { jev_junk: -1 }), I('p', T(D1, '10:30'), { jev_junk: 0.95, moment_id: 'm1' }), I('low', T(D1, '10:30'), { jev_junk: 0.5 })]);
    expect([got.j!.key, got.k!.key, got.p!.key, got.low!.key]).toEqual(['junk', 'm1', 'm1', 'm1']);
  });
  it('groups: Before the day, moments in time order, then the rest; counts by kind; no time zone and no plan', () => {
    const r = assign(PLAN, 'UTC', [I('a', T(D1, '08:00')), I('v', T(D1, '10:30'), { content_type: 'video/mp4' }), I('n', T(D1, '10:40'), { content_type: 'audio/mp4' }), I('u', null)]);
    expect(r.groups.map(g => [g.no, g.key])).toEqual([[1, 'before'], [2, 'm1'], [3, 'm2'], [4, 'm3'], [5, 'm4'], [6, 'm5'], [7, 'm6'], [8, 'unsorted']]);
    expect(r.groups[1].counts).toEqual({ photos: 0, videos: 1, notes: 1 });
    expect(r.tz_missing).toBe(false);
    const noTz = assign(PLAN, null, [I('a', T(D1, '10:30'))]);
    expect(noTz.tz_missing).toBe(true); expect(noTz.at.get('a')!.key).toBe('unsorted');
    const noPlan = assign([], 'UTC', [I('a', T(D1, '10:30'))]);
    expect(noPlan.groups.map(g => [g.key, g.title])).toEqual([['day', 'The day']]);
  });
  it('replays in the order taken, untimed last', () => {
    const list = [I('c', null, { created_at: 5 }), I('b', 20), I('a', 10), I('d', null, { created_at: 1 })].sort(inOrder);
    expect(list.map(i => i.id)).toEqual(['a', 'b', 'd', 'c']);
  });
});

// ---- build step 2: routes (AC2, AC4, AC5, AC10) ----
describe('Replay routes', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const FULL = 'ABCDEFGHJKMN', PHOTOS = 'PQRSTUVWXYZ2';
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const photo = (id: string, taken: number | null, type = 'image/jpeg') =>
    env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, thumb_key, uploader_name, content_type, size, created_at, taken_at, taken_src) VALUES (?, 'e1', ?, NULL, 'Sam', ?, 1, ?, ?, ?)")
      .bind(id, `events/e1/${id}.jpg`, type, T(D2, '20:00'), taken, taken === null ? 'none' : 'exif').run();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ins = "INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz) VALUES (?, 'A & B', ?, 'a@x', ?, ?, 0, 1, ?, ?, 'UTC')";
    await env.DB.prepare(ins).bind('e1', D1, await hmacHex('pep', FULL), 'ABCDEFGH', now() + 400 * 86400, 'full').run();
    await env.DB.prepare(ins).bind('e2', D1, await hmacHex('pep', PHOTOS), 'JKMNPQRS', now() + 400 * 86400, 'photos').run();
    for (const m of PLAN) await env.DB.prepare('INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title, buffer) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(m.id, 'e1', m.day, m.start_min, m.planned_min, m.len_min, m.title, m.buffer ?? 0).run();
    await photo('p1', T(D1, '14:30')); await photo('p2', T(D1, '10:30')); await photo('p3', null); await photo('p4', T(D1, '10:40'), 'video/mp4');
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('lists groups with counts, and a group’s items in the order taken', async () => {
    const g = await call('GET', '/event/replay', { code: FULL });
    expect(g.status).toBe(200);
    expect(g.j.groups.find((x: any) => x.key === 'm1')).toMatchObject({ title: 'Getting ready', counts: { photos: 1, videos: 1, notes: 0 } });
    expect(g.j).toMatchObject({ tz_missing: false, jev: false, backfill: [] });
    const items = (await call('GET', '/event/replay/m1', { code: FULL })).j.items;
    expect(items.map((i: any) => [i.id, i.kind, i.src])).toEqual([['p2', 'photo', 'exif'], ['p4', 'video', 'exif']]);
    expect(items[0].url).toContain('http');
  });

  it('a shift re-sorts the same photos with no write to photos (AC2)', async () => {
    const before = JSON.stringify((await env.DB.prepare('SELECT * FROM photos ORDER BY id').all()).results);
    expect((await call('GET', '/event/replay/m2', { code: FULL })).j.items.map((i: any) => i.id)).toEqual(['p1']);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    expect((await call('POST', '/event/day/shift', { code: FULL, body: { moment_id: 'm2', mins: 60 } })).status).toBe(200);
    expect((await call('GET', '/event/replay/m2', { code: FULL })).j.items).toEqual([]);
    expect((await call('GET', '/event/replay/m1', { code: FULL })).j.items.map((i: any) => i.id)).toContain('p1'); // 14:30 is now just after Getting ready
    expect(JSON.stringify((await env.DB.prepare('SELECT * FROM photos ORDER BY id').all()).results)).toBe(before);
    expect((await call('GET', '/event/replay', { code: FULL })).j.groups.find((x: any) => x.key === 'm2').shifted_min).toBe(60);
    await call('POST', '/event/day/undo', { code: FULL, body: {} });
  });

  it('a pin holds through a shift; null clears it; a deleted moment is refused; Keep does not pin (AC4)', async () => {
    expect((await call('PATCH', '/photos/p3/moment', { code: FULL, body: { moment_id: 'm3' } })).status).toBe(200);
    expect((await call('GET', '/event/replay/m3', { code: FULL })).j.items).toEqual([expect.objectContaining({ id: 'p3', src: 'pin' })]);
    await call('POST', '/event/day/shift', { code: FULL, body: { moment_id: 'm3', mins: 30 } });
    expect((await call('GET', '/event/replay/m3', { code: FULL })).j.items.map((i: any) => i.id)).toEqual(['p3']);
    await call('POST', '/event/day/undo', { code: FULL, body: {} });
    expect((await call('PATCH', '/photos/p3/moment', { code: FULL, body: { moment_id: 'nope' } })).status).toBe(400);
    await call('PATCH', '/photos/p3/moment', { code: FULL, body: { moment_id: null } });
    expect((await call('GET', '/event/replay/unsorted', { code: FULL })).j.items.map((i: any) => i.id)).toEqual(['p3']);
    await env.DB.prepare("UPDATE photos SET jev_junk=0.9 WHERE id='p2'").run();
    expect((await call('GET', '/event/replay/junk', { code: FULL })).j.items.map((i: any) => i.id)).toEqual(['p2']);
    await call('PATCH', '/photos/p2/keep', { code: FULL, body: {} });
    expect((await env.DB.prepare("SELECT jev_junk, moment_id FROM photos WHERE id='p2'").first())).toEqual({ jev_junk: -1, moment_id: null });
  });

  it('?replay=1 adds the moment folder for the couple only; Photos tier gets 402 and a flat list (AC5, AC10)', async () => {
    const it = (await call('GET', '/photos?replay=1', { code: FULL })).j.items.find((i: any) => i.id === 'p2');
    expect(it).toMatchObject({ taken_at: T(D1, '10:30'), group_title: 'Getting ready', group_no: 1 }); // no Before the day here, so it's first
    expect((await call('GET', '/photos', { code: FULL })).j.items[0]).not.toHaveProperty('group_no');
    await env.DB.prepare("UPDATE events SET guests_can_view=1 WHERE id='e1'").run();
    expect((await call('GET', '/e/ABCDEFGH/photos?replay=1')).j.items[0]).not.toHaveProperty('group_no');
    expect((await call('GET', '/event/replay', { code: PHOTOS })).status).toBe(402);
    expect((await call('GET', '/photos?replay=1', { code: PHOTOS })).j.items).toEqual([]);
  });
});

// ---- build step 5: voice notes (AC8) ----
import { fileType } from '../src/worker/lib';
describe('voice notes', () => {
  it('audio types resolve on the full type; video/webm stays video, other audio is refused', () => {
    expect(fileType('note.m4a', 'audio/mp4')).toMatchObject({ mime: 'audio/mp4', ext: 'm4a', audio: true });
    expect(fileType('note.webm', 'audio/webm;codecs=opus')).toMatchObject({ mime: 'audio/webm', audio: true });
    expect(fileType('clip.webm', 'video/webm')?.audio).toBeFalsy();
    expect(fileType('song.mp3', 'audio/mpeg')).toBeNull();
    expect(fileType('a.jpg', 'image/jpeg;foo=bar')?.mime).toBe('image/jpeg');
  });

  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ins = "INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz, guests_can_view, show_token) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0, 1, ?, ?, 'UTC', 1, ?)";
    await env.DB.prepare(ins).bind('v1', await hmacHex('pep', 'ABCDEFGHJKMN'), 'ABCDEFGH', now() + 400 * 86400, 'full', 'SHWTKNABCDEFGHJKMNPQ').run();
    await env.DB.prepare(ins).bind('v2', await hmacHex('pep', 'PQRSTUVWXYZ2'), 'JKMNPQRS', now() + 400 * 86400, 'photos', null).run();
    for (const [id, type] of [['a1', 'image/jpeg'], ['a2', 'audio/mp4']])
      await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, content_type, size, created_at) VALUES (?, 'v1', ?, ?, 1, 0)").bind(id, `events/v1/${id}.x`, type).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('upload-url takes a note up to 5 MB on Full only', async () => {
    const up = (code: string, size: number) => call('POST', `/e/${code}/upload-url`, { body: { name: 'note.m4a', type: 'audio/mp4', size, taken: { src: 'file', at: now() - 30 } } });
    const ok = await up('ABCDEFGH', 4e6);
    expect(ok.status).toBe(200); expect(ok.j.thumb_put_url).toBeNull();
    expect((await up('ABCDEFGH', 6e6)).status).toBe(413);
    expect((await up('JKMNPQRS', 1e5)).status).toBe(415);
  });

  it('notes stay out of the guest album, its count and the slideshow; the couple sees them', async () => {
    expect((await call('GET', '/e/ABCDEFGH/photos')).j.items.map((i: any) => i.id)).toEqual(['a1']);
    expect((await call('GET', '/e/ABCDEFGH')).j).toMatchObject({ photo_count: 1, plan_full: true, day_on: false });
    const show = await call('GET', '/show/SHWTKNABCDEFGHJKMNPQ');
    expect(show.j.items.map((i: any) => i.id)).toEqual(['a1']); expect(show.j.total).toBe(1);
    expect((await call('GET', '/photos', { code: 'ABCDEFGHJKMN' })).j.items.map((i: any) => i.id).sort()).toEqual(['a1', 'a2']);
  });

  it('kind=media / kind=notes narrow only the items; counts stay whole; other values change nothing', async () => {
    const get = (k: string) => call('GET', '/photos?kind=' + k, { code: 'ABCDEFGHJKMN' }).then(r => r.j);
    expect(await get('media')).toMatchObject({ items: [{ id: 'a1' }], total: 2, notes: 1 });
    expect((await get('notes')).items.map((i: any) => i.id)).toEqual(['a2']);
    expect((await get('nope')).items.map((i: any) => i.id).sort()).toEqual(['a1', 'a2']);
  });
  it('the couple\'s first page counts voice notes for the Home card', async () => {
    expect((await call('GET', '/photos', { code: 'ABCDEFGHJKMN' })).j).toMatchObject({ total: 2, notes: 1 });
  });
});

// ---- build step 7: download folders (AC11) ----
import { folderName, fileName, slug } from '../src/app/download';
describe('download by moment', () => {
  const base = { id: 'abcdef123456', by: 'Mia', type: 'image/jpeg', size: 1, created_at: Date.parse('2027-06-13T09:00:00Z') / 1000, hidden: false, name: 'x.jpg', url: '', thumb: null };
  it('numbered folders in Replay order; non-Latin titles keep their letters; slashes never reach a name', () => {
    expect(folderName({ ...base, group_no: 1, group_title: 'Getting ready' })).toBe('001 Getting ready');
    expect(folderName({ ...base, group_no: 12, group_title: 'Первый танец 💃' })).toBe('012 Первый танец');
    expect(folderName({ ...base, group_no: 3, group_title: 'Hair / make-up' })).toBe('003 Hair make-up');
    expect(slug('🎉🎉')).toBe('moment');
    expect(folderName(base)).toBeNull(); // Photos tier or no plan: flat
  });
  it('file names use the capture time when known', () => {
    expect(fileName({ ...base, taken_at: Date.parse('2027-06-12T14:05:00Z') / 1000 })).toBe('20270612_140500_Mia_123456.jpg');
    expect(fileName(base)).toBe('20270613_090000_Mia_123456.jpg');
  });
});

describe('Sort existing photos: the result line', async () => {
  const { backfillNote } = await import('../src/app/Replay');
  it('says how many were placed, and why the rest were not', () => {
    const N = (placed: number, outside = 0, none = 0) => backfillNote({ placed, outside, none });
    expect(N(1)).toBe('Placed the photo by the time it was taken.');
    expect(N(5)).toBe('Placed all 5 photos by the time they were taken.');
    expect(N(0, 0, 1)).toBe('Placed 0 of 1 photo. 1 has no time we can read (common for WhatsApp and screenshots). Move it by hand from Unsorted.');
    expect(N(0, 3)).toBe('Placed 0 of 3 photos. 3 were taken on another day, so they are in Unsorted. Move them by hand from Unsorted.');
    expect(N(2, 1, 0)).toContain('1 was taken on another day, so it is in Unsorted.');
    expect(N(3, 2, 5)).toContain('5 have no time we can read');
    expect(N(3, 2, 5)).toContain('Move them by hand');
    expect(N(0)).toBe('');
  });
});

describe('voice note recording check', async () => {
  const { noteEmpty } = await import('../src/app/Guest');
  it('treats a recording with no sound data as empty', () => {
    expect(noteEmpty(new Blob([]), 5000)).toBe(true);
    expect(noteEmpty(new Blob([new Uint8Array(800)]), 300)).toBe(true);
    expect(noteEmpty(new Blob([new Uint8Array(20000)]), 5000)).toBe(false);
  });
});

describe('voice note microphone', () => {
  it('the site headers let our own pages use the microphone', () => {
    expect(readFileSync('public/_headers', 'utf8')).toMatch(/Permissions-Policy:.*microphone=\(self\)/);
  });
});
