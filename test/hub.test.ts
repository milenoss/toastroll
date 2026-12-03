import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { okLink } from '../src/worker/hub';

// One QR guest page: AC1-AC8 on the API side.
describe('guest page links', () => {
  it('accepts only https links without a user name', () => {
    expect(okLink('https://forms.gle/abc')).toBe(true);
    for (const bad of ['http://x.com', 'javascript:alert(1)', 'data:text/html,hi', 'https://user:pw@evil.com', 'forms.gle/abc', 'https://' + 'a'.repeat(300)]) expect(okLink(bad)).toBe(false);
  });
});

describe('guest page API', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const ADMIN = 'ABCDEFGHJKMN', UNPAID = 'PQRSTUVWXYZ2';
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any, cache: r.headers.get('cache-control') };
  };
  const moment = (id: string, ev: string, day: string, start: number, title: string, extra = '') =>
    env.DB.prepare(`INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title, place, outdoor, planb, planb_on, buffer, guest) VALUES (?,?,?,?,?,30,?,${extra || "'Hall', 0, NULL, 0, 0, 0"})`).bind(id, ev, day, start, start, title).run();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ins = "INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz, venue, lat, lon) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0, ?, ?, ?, 'Asia/Makassar', ?, ?, ?)";
    await env.DB.prepare(ins).bind('h1', await hmacHex('pep', ADMIN), 'ABCDEFGH', 1, now() + 86400 * 400, 'full', 'Sudamala Resort', -8.49, 116.04).run();
    await env.DB.prepare(ins).bind('h2', await hmacHex('pep', UNPAID), 'JKMNPQRS', null, null, null, null, null, null).run();
    await moment('m1', 'h1', '2027-06-12', 480, 'Hair and make-up');
    await moment('m2', 'h1', '2027-06-12', 870, 'Ceremony', "'Beach lawn', 1, 'Pavilion', 1, 0, 1");
    await moment('m3', 'h1', '2027-06-12', 1530, 'Last song', "'Hall', 0, NULL, 0, 0, 1");
    await moment('m4', 'h1', '2027-06-12', 900, 'Spare time', "NULL, 0, NULL, 0, 1, 1");
    await moment('m5', 'h1', '2027-06-11', 1140, 'Welcome dinner', "'Deck', 0, NULL, 0, 0, 1");
    await env.DB.prepare("INSERT INTO plan_days (event_id, off, name) VALUES ('h1', -1, 'Welcome night')").run();
    await env.DB.prepare("INSERT INTO suppliers (id, event_id, name, role, lang, token, created_at) VALUES ('s1', 'h1', 'Sam', 'photographer', 'en', 'tok', 0)").run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('not published: no hub for guests, even with ?preview but no admin code', async () => {
    const r = await call('GET', '/e/ABCDEFGH');
    expect(r.j.hub).toBeUndefined();
    expect(r.cache).toBe('no-store');
    expect((await call('GET', '/e/ABCDEFGH?preview=1')).j.hub).toBeUndefined();
    expect((await call('GET', '/e/ABCDEFGH?preview=1', { code: UNPAID })).j.hub).toBeUndefined(); // another couple's code
  });

  it('the couple previews with their admin code', async () => {
    expect((await call('GET', '/e/ABCDEFGH?preview=1', { code: ADMIN })).j.hub.venue).toBe('Sudamala Resort');
  });

  it('rejects unsafe links and keeps line breaks in text', async () => {
    for (const rsvp of ['http://x.com', 'javascript:alert(1)', 'https://u:p@x.com'])
      expect((await call('PATCH', '/event', { code: ADMIN, body: { hub: { rsvp } } })).status).toBe(400);
    const r = await call('PATCH', '/event', { code: ADMIN, body: { hub: { wear: 'Garden formal\nFlat shoes', stay: '', rsvp: 'https://forms.gle/x', junk: 'no' } } });
    expect(r.status).toBe(200);
    expect(r.j.hub).toEqual({ wear: 'Garden formal\nFlat shoes', rsvp: 'https://forms.gle/x' });
    expect(r.j.hub_published).toBe(false);
  });

  it('a save of one field keeps the others (two editors at once); an empty field clears only itself', async () => {
    const a = await call('PATCH', '/event', { code: ADMIN, body: { hub: { stay: 'Hotel Samudra' } } });
    expect(a.j.hub).toEqual({ wear: 'Garden formal\nFlat shoes', stay: 'Hotel Samudra', rsvp: 'https://forms.gle/x' });
    const b = await call('PATCH', '/event', { code: ADMIN, body: { hub: { stay: '' } } });
    expect(b.j.hub).toEqual({ wear: 'Garden formal\nFlat shoes', rsvp: 'https://forms.gle/x' });
  });

  it('published: only ticked, non-buffer items, plan B place, day names, nothing private', async () => {
    expect((await call('PATCH', '/event', { code: ADMIN, body: { hub_published: true } })).j.hub_published).toBe(true);
    const r = await call('GET', '/e/ABCDEFGH');
    expect(r.j.hub.schedule).toEqual([
      { day: '2027-06-11', day_name: 'Welcome night', start_min: 1140, len_min: 30, title: 'Welcome dinner', place: 'Deck' },
      { day: '2027-06-12', day_name: null, start_min: 870, len_min: 30, title: 'Ceremony', place: 'Pavilion' },
      { day: '2027-06-12', day_name: null, start_min: 1530, len_min: 30, title: 'Last song', place: 'Hall' },
    ]);
    expect(r.j.hub.map).toBe('https://www.google.com/maps/search/?api=1&query=-8.49,116.04');
    expect(r.j.hub.wear).toBe('Garden formal\nFlat shoes');
    const text = JSON.stringify(r.j);
    for (const k of ['supplier', 'task', 'cue', 'budget', 'planb', 'handover', 'Sam', 'Hair']) expect(text).not.toContain(k);
  });

  it('ticking an item shows it to guests', async () => {
    expect((await call('PATCH', '/event/day/moments/m1', { code: ADMIN, body: { guest: true } })).status).toBe(200);
    expect((await call('GET', '/e/ABCDEFGH')).j.hub.schedule.map((m: any) => m.title)).toContain('Hair and make-up');
    await call('PATCH', '/event/day/moments/m1', { code: ADMIN, body: { guest: false } });
  });

  it('unpublish hides it at once', async () => {
    await call('PATCH', '/event', { code: ADMIN, body: { hub_published: false } });
    expect((await call('GET', '/e/ABCDEFGH')).j.hub).toBeUndefined();
  });

  it('an unpaid wedding can publish, but not an empty page', async () => {
    const empty = await call('PATCH', '/event', { code: UNPAID, body: { hub_published: true } });
    expect([empty.status, empty.j.error]).toEqual([400, 'hub_empty']);
    expect((await call('PATCH', '/event', { code: UNPAID, body: { hub: { fund: 'https://fund.example/ab' }, hub_published: true } })).status).toBe(200);
    const r = await call('GET', '/e/JKMNPQRS');
    expect(r.j.state).toBe('unpaid');
    expect(r.j.hub).toMatchObject({ fund: 'https://fund.example/ab', venue: null, map: null, schedule: [] });
  });
});
