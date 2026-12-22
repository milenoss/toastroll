import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, expiryFor, stateOf, DAY, type Env, type Event } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { ORG_COLORS } from '../src/worker/org';
import { webhook } from '../src/worker/stripe';
import { runCron } from '../src/worker/cron';

// Planner and venue plans: the server side of acceptance criteria 1-14
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const png = (w: number, h: number) => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
const jpg = (w: number, h: number) => { const b = new Uint8Array(24); b.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8]); const v = new DataView(b.buffer); v.setUint16(13, h); v.setUint16(15, w); return b; };

describe('business plans API', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env, spy: ReturnType<typeof vi.spyOn>;
  const puts = new Map<string, Uint8Array>(), stripe: { path: string; body: URLSearchParams | null }[] = [];
  let sub = { status: 'active', price: 'price_v' }, ip = 0;
  const sent = () => vi.mocked(console.log).mock.calls.map(c => String(c[0])).filter(s => s.startsWith('{"dev_email"')).map(s => JSON.parse(s).dev_email as { to: string; subject: string; body: string });
  const mailTo = (to: string) => sent().filter(m => m.to === to).pop()!;
  const codeIn = (m: { body: string }) => m.body.match(/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/)![0].replace(/-/g, '');
  const raw = async (method: string, path: string, o: { code?: string; ev?: string; body?: unknown; bytes?: Uint8Array; ip?: string } = {}) => {
    const h: Record<string, string> = { ...(o.bytes ? {} : { 'content-type': 'application/json' }), ...(o.ip && { 'cf-connecting-ip': o.ip }) };
    if (o.code) h.authorization = 'Bearer ' + o.code;
    if (o.ev) h['x-event'] = o.ev;
    const req = new Request('http://x/api' + path, { method, headers: h, body: (o.bytes ?? (o.body === undefined ? undefined : JSON.stringify(o.body))) as BodyInit | undefined });
    return handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
  };
  const call = async (method: string, path: string, o: { code?: string; ev?: string; body?: unknown; bytes?: Uint8Array; ip?: string } = {}) => {
    const r = await raw(method, path, o);
    return { status: r.status, j: (await r.json()) as any };
  };
  const q = <T = any>(sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).all<T>().then(r => r.results);
  const one = <T = any>(sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).first<T>();
  const orgRow = (id: string) => one<any>('SELECT * FROM orgs WHERE id=?', id);

  const newOrg = async (name: string, kind: 'planner' | 'venue', status = 'active') => {
    const email = name.toLowerCase().replace(/\W/g, '') + '@biz.test';
    const r = await call('POST', '/orgs', { ip: '9.9.9.' + ++ip, body: { name, kind, email, turnstile: 't' } });
    expect(r.status).toBe(201);
    const id = (await one<{ id: string }>('SELECT id FROM orgs WHERE name=?', name))!.id;
    await env.DB.prepare('UPDATE orgs SET sub_status=? WHERE id=?').bind(status, id).run();
    return { id, email, code: codeIn(mailTo(email)) };
  };
  const staffOf = async (o: { code: string }, name: string) => {
    const email = name.toLowerCase() + '@biz.test', r = await call('POST', '/org/members', { code: o.code, body: { name, email } });
    expect(r.status).toBe(201);
    return codeIn(mailTo(email));
  };
  const template = async (code: string, label = 'Beach') => (await call('POST', '/org/templates', { code, body: { label } })).j as { id: string; names: string; date: string };
  const invite = async (code: string, tpl: string, names = 'Ana & Ben', date = day(400)) => {
    const email = names.replace(/\W/g, '').toLowerCase() + '@couple.test', r = await call('POST', '/org/invite', { code, body: { names, date, email, template_id: tpl } });
    return { r, email, code: r.status === 201 ? codeIn(mailTo(email)) : '' };
  };
  const insertEvent = (id: string, org: string | null, date: string, extra = '') => env.DB.prepare(`INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, org_id) VALUES (?, 'A & B', ?, 'a@x', ?, ?, ?, 1, ${now() + 900 * DAY}, 'full', ?)${extra}`)
    .bind(id, date, 'h' + id, ('G' + id).padEnd(8, '0').slice(0, 8).toUpperCase(), now(), org).run();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', RESEND_API_KEY: '', OPERATOR_EMAIL: 'ops@x', SUPPORT_EMAIL: 'h@x', STRIPE_WEBHOOK_SECRET: 'whsec', STRIPE_SECRET_KEY: 'sk',
      STRIPE_PRICE_PLANNER: 'price_p', STRIPE_PRICE_VENUE: 'price_v', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', TURNSTILE_SECRET: 't',
      RL_FAIL: { limit: async () => ({ success: true }) } } as unknown as Env;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      const r = new Request(input, init), u = new URL(r.url);
      if (u.host === 'challenges.cloudflare.com') return new Response('{"success":true}');
      if (u.host.endsWith('r2.cloudflarestorage.com')) {
        if (r.method === 'PUT') { puts.set(u.pathname, new Uint8Array(await r.arrayBuffer())); return new Response(null); }
        const b = puts.get(u.pathname);
        return b ? new Response(b as unknown as BodyInit) : new Response(null, { status: 404 });
      }
      if (u.host === 'api.stripe.com') {
        stripe.push({ path: u.pathname, body: r.method === 'POST' ? new URLSearchParams(await r.text()) : null });
        if (u.pathname.startsWith('/v1/subscriptions/')) return Response.json({ id: 'sub_1', status: sub.status, customer: 'cus_1', items: { data: [{ price: { id: sub.price } }] } });
        return Response.json({ url: u.pathname.includes('portal') ? 'https://portal' : 'https://checkout' });
      }
      return new Response(null, { status: 503 }); // exchange rates
    });
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
  }, 60_000);
  afterAll(() => { spy?.mockRestore(); return proxy?.dispose(); });

  let P: { id: string; email: string; code: string }, staff: string, tpl: { id: string; date: string }, W: { id: string; code: string; email: string }, W2: { id: string; code: string };
  let sup: { id: string; token: string }, mTpl: string[];

  it('AC2 sign-up emails an owner code that opens the business dashboard and is refused by the couple sign-in', async () => {
    expect((await call('POST', '/orgs', { ip: '1.1.1.1', body: { name: 'X', kind: 'hotel', email: 'a@b.co', turnstile: 't' } })).status).toBe(400);
    expect((await call('POST', '/orgs', { ip: '1.1.1.1', body: { name: 'X', kind: 'venue', email: 'nope', turnstile: 't' } })).status).toBe(400);
    P = await newOrg('Palm Planners', 'planner', 'trial');
    expect(mailTo(P.email).subject).toBe('Your Toast Roll business code');
    expect(mailTo('ops@x').subject).toContain('New planner business: Palm Planners');
    const s = await call('POST', '/org/session', { code: P.code });
    expect(s.status).toBe(200);
    expect(s.j).toMatchObject({ org: { name: 'Palm Planners', kind: 'planner', sub_status: 'trial', word: 'Hosted at', white_label: false, logo_url: null }, me: { role: 'owner', email: P.email } });
    expect(JSON.stringify(s.j)).not.toContain(P.code);
    expect((await call('POST', '/org/session', { code: 'ZZZZZZZZZZZZ' })).status).toBe(401);
    expect((await call('GET', '/event', { code: P.code })).status).toBe(401); // the couple's box: not recognized
    expect((await call('GET', '/photos', { code: P.code, ev: 'nope' })).status).toBe(403); // admin() refuses a member code without signing them out
    await env.DB.prepare("UPDATE orgs SET sub_status='active' WHERE id=?").bind(P.id).run();
  });

  it('AC14 owner code recovery by email replaces the old code', async () => {
    const r1 = await call('POST', '/org/recover', { body: { email: 'nobody@x.co' } });
    expect(r1.status).toBe(202);
    const n = sent().length;
    await call('POST', '/org/recover', { body: { email: 'PALMPLANNERS@biz.test' } });
    expect(sent().length).toBe(n + 1);
    // a stranger typing the email changes nothing: the old code works until the link is clicked
    expect((await call('POST', '/org/session', { code: P.code })).status).toBe(200);
    const token = mailTo(P.email).body.match(/\/pro\/recover\?token=(\w+)/)![1];
    expect((await call('POST', '/recover/confirm', { body: { token } })).status).toBe(410); // never a couple's code
    const r = await call('POST', '/org/recover/confirm', { body: { token } });
    expect(r.status).toBe(200);
    const fresh = r.j.code as string;
    expect(fresh).not.toBe(P.code);
    expect((await call('POST', '/org/session', { code: P.code })).status).toBe(401);
    expect((await call('POST', '/org/session', { code: fresh })).status).toBe(200);
    expect((await call('POST', '/org/recover/confirm', { body: { token } })).status).toBe(410); // once only
    P.code = fresh;
    await call('POST', '/org/recover', { body: { email: P.email } }); await call('POST', '/org/recover', { body: { email: P.email } });
    expect((await call('POST', '/org/recover', { body: { email: P.email } })).status).toBe(429); // 3 an hour per email
    expect((await call('POST', '/org/session', { code: P.code })).status).toBe(200);
  });

  it('AC14 staff cannot change brand, members, logo or billing; limits; remove', async () => {
    staff = await staffOf(P, 'Sam');
    const as = { code: staff };
    expect((await call('PATCH', '/org', { ...as, body: { name: 'Mine' } })).status).toBe(403);
    expect((await call('POST', '/org/members', { ...as, body: { name: 'X', email: 'x@y.co' } })).status).toBe(403);
    expect((await call('DELETE', '/org/members/whoever', as)).status).toBe(403);
    expect((await call('POST', '/org/checkout', { ...as, body: {} })).status).toBe(403);
    expect((await call('POST', '/org/portal', { ...as })).status).toBe(403);
    expect((await call('PUT', '/org/logo', { ...as, bytes: png(10, 10) })).status).toBe(403);
    expect((await call('GET', '/org', as)).status).toBe(200); // but they can see the dashboard
    await staffOf(P, 'Tess');
    expect((await call('POST', '/org/members', { code: P.code, body: { name: 'Uma', email: 'uma@biz.test' } })).j.error).toBe('staff_limit'); // Planner: owner + 2
    expect((await call('POST', '/org/members', { code: P.code, body: { name: 'Sam2', email: 'SAM@biz.test' } })).status).toBe(409); // duplicate email
    const me = (await call('GET', '/org', { code: P.code })).j, by = (n: string) => me.members.find((m: any) => m.name === n);
    expect(me.members.map((m: any) => m.name).sort()).toEqual(['Palm Planners', 'Sam', 'Tess']);
    expect(JSON.stringify(me.members)).not.toContain('code_hash');
    expect((await call('DELETE', `/org/members/${by('Palm Planners').id}`, { code: P.code })).j.error).toBe('self');
    expect((await call('DELETE', `/org/members/${by('Tess').id}`, { code: P.code })).status).toBe(200);
    expect((await call('POST', '/org/session', { code: codeIn(mailTo('tess@biz.test')) })).status).toBe(401); // removed: code dead
    expect((await call('POST', '/org/members', { code: P.code, body: { name: 'Uma', email: 'uma@biz.test' } })).status).toBe(201); // a seat is free again
    const V = await newOrg('Villa Venue', 'venue');
    for (const n of ['A', 'B', 'C', 'D', 'E']) await staffOf(V, n + 'x');
    expect((await call('POST', '/org/members', { code: V.code, body: { name: 'F', email: 'f@y.co' } })).j.error).toBe('staff_limit'); // Venue: owner + 5
  });

  it('owner edits brand: three wordings, six contrast-checked colours, white label', async () => {
    const lum = (h: string) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    expect(ORG_COLORS).toHaveLength(6);
    for (const c of ORG_COLORS) expect(1.05 / (lum(c) + 0.05)).toBeGreaterThanOrEqual(4.5);
    const o = { code: P.code };
    expect((await call('PATCH', '/org', { ...o, body: { word: 'Greetings from' } })).status).toBe(400);
    expect((await call('PATCH', '/org', { ...o, body: { color: '#ffff00' } })).status).toBe(400);
    expect((await call('PATCH', '/org', { ...o, body: { name: '  ' } })).status).toBe(400);
    const r = await call('PATCH', '/org', { ...o, body: { name: 'Palm Planners', word: 'Planned by', color: ORG_COLORS[3], white_label: true } });
    expect(r.j.org).toMatchObject({ word: 'Planned by', color: ORG_COLORS[3], white_label: true });
  });

  it('AC10 logo: SVG, over 500 KB, over 1024 px and non-image bytes are refused; PNG and JPEG are served back', async () => {
    const o = { code: P.code }, svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect((await call('PUT', '/org/logo', { ...o, bytes: svg })).status).toBe(415);
    expect((await call('PUT', '/org/logo', { ...o, bytes: new TextEncoder().encode('just some text bytes here, not an image') })).status).toBe(415);
    expect((await call('PUT', '/org/logo', { ...o, bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0]) })).status).toBe(415); // JPEG with no readable size
    const fat = png(100, 100), big = new Uint8Array(500_001); big.set(fat);
    expect((await call('PUT', '/org/logo', { ...o, bytes: big })).status).toBe(413);
    expect((await call('PUT', '/org/logo', { ...o, bytes: png(1025, 100) })).status).toBe(413);
    expect((await call('PUT', '/org/logo', { ...o, bytes: jpg(10, 2000) })).status).toBe(413);
    expect((await call('PUT', '/org/logo', { ...o, bytes: png(0, 0) })).status).toBe(415);
    expect(await orgRow(P.id).then(r => r.logo_key)).toBeNull();
    const ok = await call('PUT', '/org/logo', { ...o, bytes: png(1024, 1024) });
    const key1 = (await orgRow(P.id)).logo_key as string;
    expect(key1).toMatch(new RegExp(`^org/${P.id}/logo-[a-z0-9]+\\.png$`));
    const v1 = key1.slice(key1.lastIndexOf('-') + 1, -4);
    expect(ok).toMatchObject({ status: 200, j: { logo_url: `/api/org/${P.id}/logo?v=${v1}` } });
    const g = await raw('GET', `/org/${P.id}/logo?v=${v1}`);
    expect([g.status, g.headers.get('content-type'), g.headers.get('cache-control')]).toEqual([200, 'image/png', 'public, max-age=31536000, immutable']); // public, fixed type, cached for good
    expect((await raw('GET', `/org/${P.id}/logo?v=old`)).headers.get('cache-control')).toBe('no-cache'); // an old link never pins a stale logo
    expect((await call('PUT', '/org/logo', { ...o, bytes: jpg(300, 200) })).status).toBe(200);
    expect((await raw('GET', `/org/${P.id}/logo`)).headers.get('content-type')).toBe('image/jpeg');
    expect(await one('SELECT not_before FROM pending_deletes WHERE r2_key=?', key1)).toBeTruthy(); // the old file leaves through the 30-day lock
    expect((await raw('GET', '/org/nobody/logo')).status).toBe(404);
  });

  it('AC3 invite copies the house plan in one batch with remapped ids, then emails the couple', async () => {
    const t = await template(P.code, 'Beach');
    tpl = t;
    expect(t.names).toBe('House plan: Beach');
    expect((await one<any>('SELECT plan, paid_at, expires_at, is_template, org_id, email FROM events WHERE id=?', t.id))).toMatchObject({ plan: 'full', is_template: 1, org_id: P.id, email: null, expires_at: 4102444800 });
    const m = { code: staff, ev: t.id }; // a staff member builds it in the day plan editor
    sup = (await call('POST', '/event/day/suppliers', { ...m, body: { name: 'Pat Photo', role: 'photographer', lang: 'en', phone: '+62 811 000', email: 'pat@x.co' } })).j;
    const prev = new Date(Date.parse(t.date) - 864e5).toISOString().slice(0, 10);
    const ids = (await call('POST', '/event/day/moments', { ...m, body: { moments: [{ day: t.date, start_min: 600, len_min: 60, title: 'Ceremony' }, { day: prev, start_min: 1080, len_min: 90, title: 'Welcome dinner', handover_from: sup.id }] } })).j.ids as string[];
    mTpl = ids;
    expect((await call('POST', '/event/day/cues', { ...m, body: { moment_id: ids[0], song: 'Canon' } })).status).toBe(200);
    expect((await call('POST', '/event/day/shots', { ...m, body: { moment_id: ids[0], preset_key: 'rings' } })).status).toBeLessThan(300);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO shots (id, event_id, text) VALUES ('shNull', ?, 'Sunset')").bind(t.id),
      env.DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note, done_at) VALUES (?, ?, 'Be early', 5)").bind(ids[0], sup.id),
      env.DB.prepare('INSERT INTO call_times (supplier_id, event_id, off, arrive_min, ready_min) VALUES (?, ?, 0, 500, 550)').bind(sup.id, t.id),
      env.DB.prepare("INSERT INTO plan_days (event_id, off, name) VALUES (?, -1, 'Welcome night')").bind(t.id),
      env.DB.prepare("INSERT INTO rules (id, event_id, text, roles) VALUES ('rl1', ?, 'No drones', '*')").bind(t.id),
      env.DB.prepare('UPDATE suppliers SET shared_at=1, opened_at=2, seen_at=3 WHERE id=?').bind(sup.id),
      env.DB.prepare('UPDATE cues SET done_at=9 WHERE event_id=?').bind(t.id),
      env.DB.prepare("UPDATE events SET hub_json='{\"stay\":\"Book room 12\"}', hub_published_at=7, venue='Beach Club', tz='Asia/Makassar', lat=-8.4, lon=116.0 WHERE id=?").bind(t.id),
      env.DB.prepare("INSERT INTO budget_lines (id, event_id, title) VALUES ('bl1', ?, 'Secret')").bind(t.id),
    ]);

    // a failing batch leaves no wedding and sends no email
    const mails = sent().length, real = env, db = env.DB;
    let n = 0;
    env = { ...env, DB: new Proxy(db, { get: (t, k) => k === 'batch' ? (s: any) => ++n === 2 ? Promise.reject(new Error('boom')) : db.batch(s) : typeof (t as any)[k] === 'function' ? (t as any)[k].bind(t) : (t as any)[k] }) } as Env; // the second batch is the wedding itself
    try { await expect(call('POST', '/org/invite', { code: P.code, body: { names: 'Fail & Safe', date: day(400), email: 'fail@couple.test', template_id: t.id } })).rejects.toThrow('boom'); } finally { env = real; }
    expect(await one('SELECT 1 FROM events WHERE names=?', 'Fail & Safe')).toBeNull();
    expect(sent().length).toBe(mails);

    expect((await call('POST', '/org/invite', { code: P.code, body: { names: '', date: day(400), email: 'a@b.co', template_id: t.id } })).status).toBe(400);
    expect((await call('POST', '/org/invite', { code: P.code, body: { names: 'A & B', date: day(400), email: 'bad', template_id: t.id } })).status).toBe(400);
    expect((await call('POST', '/org/invite', { code: P.code, body: { names: 'A & B', date: day(400), email: 'a@b.co', template_id: 'nope' } })).j.error).toBe('template');
    const inv = await invite(staff, t.id, 'Ana & Ben', day(400));
    W = { id: inv.r.j.id, code: inv.code, email: inv.email };
    const ev = (await one<Event>('SELECT * FROM events WHERE id=?', W.id))!;
    expect(ev).toMatchObject({ plan: 'full', org_id: P.id, is_template: 0, who: 'couple', hub_published_at: null, venue: 'Beach Club', tz: 'Asia/Makassar', lat: -8.4, lon: 116, hub_json: '{"stay":"Book room 12"}', org_album: 0 });
    expect(ev.expires_at).toBe(expiryFor(ev.paid_at!, ev.date));
    expect(mailTo(W.email).body).toContain('Palm Planners set up your wedding plan');
    const moms = await q<any>('SELECT * FROM moments WHERE event_id=? ORDER BY title', W.id);
    expect(moms.map(x => [x.title, x.day])).toEqual([['Ceremony', day(400)], ['Welcome dinner', new Date(Date.parse(day(400)) - 864e5).toISOString().slice(0, 10)]]); // shifted by the date difference
    expect(moms.every(x => !mTpl.includes(x.id))).toBe(true);
    const [s] = await q<any>('SELECT * FROM suppliers WHERE event_id=?', W.id);
    expect(s).toMatchObject({ name: 'Pat Photo', role: 'photographer', phone: '+62 811 000', email: 'pat@x.co', shared_at: null, opened_at: null, seen_at: null });
    expect(s.id).not.toBe(sup.id); expect(s.token).not.toBe(sup.token);
    expect(moms.find(x => x.title === 'Welcome dinner').handover_from).toBe(s.id);
    expect(await q('SELECT * FROM tasks WHERE moment_id=? AND supplier_id=?', moms[0].id, s.id)).toEqual([{ moment_id: moms[0].id, supplier_id: s.id, note: 'Be early', done_at: null }]);
    expect(await q('SELECT arrive_min FROM call_times WHERE event_id=? AND supplier_id=?', W.id, s.id)).toEqual([{ arrive_min: 500 }]);
    expect((await q<any>('SELECT moment_id, done_at FROM cues WHERE event_id=?', W.id))).toEqual([{ moment_id: moms[0].id, done_at: null }]);
    expect((await q<any>('SELECT moment_id FROM shots WHERE event_id=? ORDER BY rowid', W.id)).map(x => x.moment_id)).toEqual([moms[0].id, null]);
    expect((await q('SELECT text FROM rules WHERE event_id=?', W.id))).toEqual([{ text: 'No drones' }]);
    expect((await q('SELECT name FROM plan_days WHERE event_id=?', W.id))).toEqual([{ name: 'Welcome night' }]);
    for (const t2 of ['budget_lines', 'photos', 'mood']) expect((await one<any>(`SELECT COUNT(*) n FROM ${t2} WHERE event_id=?`, W.id)).n).toBe(0);
    expect((await call('GET', '/event', { code: W.code })).j.org).toEqual({ name: 'Palm Planners' }); // the couple's code works
  });

  it('AC1 a couple with no org sees no change and no first-sign-in write', async () => {
    await insertEvent('solo', null, day(100));
    await env.DB.prepare('UPDATE events SET admin_code_hash=? WHERE id=?').bind(await hmacHex('pep', 'SOLOSOLOSOLO'), 'solo').run();
    const r = await call('GET', '/event', { code: 'SOLOSOLOSOLO' });
    expect(r.status).toBe(200);
    expect(Object.keys(r.j)).not.toContain('org');
    expect((await one<any>("SELECT admin_seen_at FROM events WHERE id='solo'")).admin_seen_at).toBeNull();
    expect(r.j.email).toBe('a@x');
    expect((await call('GET', '/event/album', { code: 'SOLOSOLOSOLO' })).status).toBe(200); // the couple may use it too
    expect((await call('GET', '/e/GSOLO', {})).j.brand).toBeUndefined();
  });

  it('AC5 a member opens only their own wedding; unknown and foreign X-Event are 404, never 401', async () => {
    const Q = await newOrg('Other Org', 'planner');
    const t2 = await template(Q.code, 'Other');
    W2 = { id: (await invite(Q.code, t2.id, 'Cy & Di')).r.j.id, code: '' };
    const m = { code: staff };
    expect((await call('GET', '/event', { ...m, ev: W2.id })).status).toBe(404);
    expect((await call('GET', '/event', { ...m, ev: 'nope' })).status).toBe(404);
    expect((await call('GET', '/event/day', { ...m, ev: W2.id })).status).toBe(404);
    expect((await call('GET', '/event', { code: 'WRONGWRONGWR', ev: W.id })).status).toBe(401); // a bad code is still a bad code
    const own = await call('GET', '/event', { ...m, ev: W.id });
    expect(own.status).toBe(200);
    for (const k of ['email', 'prev_email', 'show_token', 'mcp_on', 'mcp_used_at', 'mcp_calls', 'mcp_first_at', 'refundable']) expect(own.j).not.toHaveProperty(k);
    expect(own.j).toMatchObject({ names: 'Ana & Ben', guest_code: expect.any(String), plan: 'full', member: true, is_template: false, org: { name: 'Palm Planners' } });
    expect(JSON.stringify(own.j)).not.toContain(W.email);
    expect((await call('GET', '/event', { code: W.code })).j.email).toBe(W.email); // the couple still sees theirs
  });

  it('AC5 allowed routes work for a member: guest page, day plan, suppliers, seating, weather; prices are stripped', async () => {
    const m = { code: staff, ev: W.id };
    expect((await call('PATCH', '/event', { ...m, body: { hub: { wear: 'Linen' } } })).j.hub).toMatchObject({ wear: 'Linen' }); // merged: the house plan's other fields stay
    expect((await call('PATCH', '/event', { ...m, body: { hub_published: true } })).j.hub_published).toBe(true);
    for (const body of [{ names: 'Hijack' }, { guests_can_view: false }, { date: day(10) }, { org_album: true }, { hub: { wear: 'x' }, poses_on: true }])
      expect((await call('PATCH', '/event', { ...m, body })).status).toBe(403);
    const sid = (await one<any>('SELECT id FROM suppliers WHERE event_id=?', W.id)).id;
    await env.DB.prepare("INSERT INTO budget_lines (id, event_id, supplier_id, title, actual_c, cur) VALUES ('wl1', ?, ?, 'Pat', 5000, 'USD')").bind(W.id, sid).run();
    const g = (await call('GET', '/event/day', m)).j;
    expect(g.suppliers[0]).not.toHaveProperty('price_c');
    expect(g.suppliers[0]).not.toHaveProperty('price_cur');
    expect(g).toMatchObject({ ai: false, call_draft: null });
    expect((await call('GET', '/event/day', { code: W.code })).j.suppliers[0].price_c).toBe(5000);
    await call('PATCH', `/event/day/suppliers/${sid}`, { ...m, body: { price_c: 1, name: 'Pat P' } });
    expect((await one<any>("SELECT actual_c FROM budget_lines WHERE id='wl1'")).actual_c).toBe(5000); // a member cannot write the price
    expect((await one<any>('SELECT name FROM suppliers WHERE id=?', sid)).name).toBe('Pat P');
    expect((await call('POST', '/event/day/moments', { ...m, body: { day: day(400), start_min: 900, len_min: 30, title: 'Cake' } })).status).toBe(200);
    expect((await call('POST', '/event/day/suppliers', { ...m, body: { name: 'Dee DJ', role: 'dj', lang: 'en' } })).status).toBe(200);
    expect((await call('PUT', '/event/seating', { ...m, body: { tables: [] } })).status).toBe(200);
    expect((await call('GET', '/event/seating', m)).j).toEqual({ tables: [] });
    expect((await call('GET', '/event/weather', m)).status).toBe(200);
    expect((await call('POST', '/event/day/shift', { ...m, body: { moment_id: 'x', mins: 5 } })).status).not.toBe(401);
    expect((await call('GET', '/event/day', { code: staff, ev: W.id })).status).toBe(200);
  });

  it('AC5 everything else refuses a member with 403 and keeps them signed in', async () => {
    const m = { code: staff, ev: W.id };
    const no: [string, string, unknown?][] = [['GET', '/photos'], ['GET', '/event/replay'], ['GET', '/event/replay/day'], ['POST', '/event/show'], ['DELETE', '/event/show'], ['GET', '/event/budget'],
      ['PATCH', '/event/email', { email: 'new@x.co' }], ['POST', '/event/guest-code'], ['DELETE', '/event', { confirm: 'DELETE' }], ['POST', '/checkout'], ['POST', '/event/day/call-draft'], ['POST', '/event/day/call-draft/apply', {}],
      ['DELETE', '/event/day/call-draft'], ['POST', '/event/exported'], ['POST', '/event/connector'], ['PATCH', '/photos/x', { hidden: true }], ['DELETE', '/photos/x'], ['POST', '/event/restore'],
      ['DELETE', '/event/org'], ['PATCH', '/event', { cast: [] }], ['POST', '/event/org/join', { code: 'ABCDEFGH' }], ['POST', '/event/budget/lines', { title: 'x' }]];
    for (const [method, path, body] of no) { const r = await call(method, path, { ...m, body }); expect([method + path, r.status, r.j.error]).toEqual([method + path, 403, 'members_cannot']); }
    expect((await raw('POST', '/event/day/mood', { ...m, bytes: new Uint8Array(20) })).status).not.toBe(401);
    expect(await one<any>('SELECT email, guest_code FROM events WHERE id=?', W.id)).toMatchObject({ email: W.email });
    expect((await call('GET', '/event', { code: staff })).status).toBe(401); // no X-Event: plain couple sign-in, refused
  });

  it('AC5 member preview of the guest and supplier pages', async () => {
    const gc = (await one<any>('SELECT guest_code FROM events WHERE id=?', W.id)).guest_code;
    await call('PATCH', '/event', { code: W.code, body: { hub_published: false } });
    expect((await call('GET', `/e/${gc}?preview=1`, {})).j.hub).toBeUndefined();
    expect((await call('GET', `/e/${gc}?preview=1`, { code: staff, ev: W.id })).j.hub).toBeTruthy();
    expect((await call('GET', `/e/${gc}?preview=1`, { code: staff, ev: W2.id })).j.hub).toBeUndefined(); // another business's wedding id
    const tok = (await one<any>('SELECT token FROM suppliers WHERE event_id=? LIMIT 1', W.id)).token;
    expect((await call('GET', `/s/${tok}`, { code: staff, ev: W.id })).j.preview).toBe(true);
    expect((await call('POST', `/s/${tok}/done`, { code: staff, ev: W.id, body: { kind: 'task', id: 'x', done: true } })).status).toBe(403);
    expect(await one<any>('SELECT opened_at FROM suppliers WHERE token=?', tok)).toMatchObject({ opened_at: null }); // a member's look never counts as the supplier opening it
    expect((await call('GET', `/s/${tok}`, { code: staff })).j.preview).toBe(false); // no X-Event: just a visitor with an odd header
  });

  it('AC6 the album is readable by a member only while the couple shares it, with guest semantics', async () => {
    const m = { code: staff, ev: W.id };
    const ph = (id: string, type: string, hidden: number | null) => env.DB.prepare('INSERT INTO photos (id, event_id, r2_key, uploader_name, content_type, size, created_at, hidden_at) VALUES (?,?,?,?,?,1,0,?)').bind(id, W.id, `events/${W.id}/${id}.x`, 'Zed', type, hidden).run();
    await ph('p1', 'image/jpeg', null); await ph('p2', 'image/jpeg', 5); await ph('p3', 'audio/webm', null);
    expect((await call('GET', '/event/album', m)).j.error).toBe('not_shared');
    expect((await call('GET', '/photos', m)).status).toBe(403);
    expect((await call('PATCH', '/event', { code: W.code, body: { org_album: true } })).j.org_album).toBe(true);
    const r = await call('GET', '/event/album', m);
    expect(r.status).toBe(200);
    expect(r.j.items.map((i: any) => i.id)).toEqual(['p1']); // not the hidden photo, not the voice note
    expect(r.j.items[0].hidden).toBe(false);
    expect((await call('GET', '/event/album', { code: staff, ev: W2.id })).status).toBe(404);
    expect((await call('PATCH', '/event', { code: 'SOLOSOLOSOLO', body: { org_album: true } })).j.error).toBe('no_org');
  });

  it('AC7 Remove ends member access on the next request and keeps the plan', async () => {
    const m = { code: staff, ev: W.id };
    expect((await call('GET', '/event/day', m)).status).toBe(200);
    expect((await call('DELETE', '/event/org', { code: W.code })).status).toBe(200);
    expect((await call('GET', '/event/day', m)).status).toBe(404);
    expect((await call('GET', '/event/album', m)).status).toBe(404);
    const ev = (await one<Event>('SELECT * FROM events WHERE id=?', W.id))!;
    expect([ev.org_id, ev.org_album, ev.plan, stateOf(ev)]).toEqual([null, 0, 'full', 'open']);
    expect((await call('GET', '/event/day', { code: W.code })).j.moments.length).toBe(3); // the plan stays as it is
    expect((await call('GET', '/e/' + ev.guest_code, {})).j.brand).toBeUndefined();
    expect((await call('GET', '/org', { code: P.code })).j.weddings.find((x: any) => x.id === W.id)).toBeUndefined();
  });

  it('AC8 join code: one use, 7 days, same refusals as an invite (a refusal does not spend it)', async () => {
    const mk = async () => (await call('POST', '/org/joins', { code: staff })).j as { code: string; expires_at: number };
    const j1 = await mk();
    expect(j1.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(j1.expires_at - now()).toBeGreaterThan(6.9 * DAY); expect(j1.expires_at - now()).toBeLessThanOrEqual(7 * DAY);
    const solo = { code: 'SOLOSOLOSOLO' };
    expect((await call('POST', '/event/org/join', { ...solo, body: { code: 'ZZZZZZZZ' } })).j.error).toBe('join_invalid');
    // the couple paid on their own, then joins: free plan, payments detached, the operator asked to refund by hand
    await env.DB.prepare("UPDATE events SET plan='photos', stripe_payment_intent='pi_solo', upgrade_pi='pi_up', paid_at=100, expires_at=? WHERE id='solo'").bind(now() + 100 * DAY).run();
    const r = await call('POST', '/event/org/join', { ...solo, body: { code: j1.code.toLowerCase().replace(/(....)/, '$1-') } });
    expect(r).toMatchObject({ status: 200, j: { ok: true, org: { name: 'Palm Planners' } } });
    expect(await one<any>("SELECT org_id, plan, paid_at, stripe_payment_intent pi, upgrade_pi up, refunded_pi, refunded_upgrade_pi FROM events WHERE id='solo'")).toEqual({ org_id: P.id, plan: 'full', paid_at: 100, pi: null, up: null, refunded_pi: 'pi_solo', refunded_upgrade_pi: 'pi_up' });
    expect((await one<any>("SELECT admin_seen_at FROM events WHERE id='solo'")).admin_seen_at).not.toBeNull(); // the couple holds their code: no member resend can take it
    expect(mailTo('ops@x').subject).toBe('[ops] Refund by hand: A & B');
    expect(mailTo('ops@x').body).toContain('pi_solo and pi_up');
    const hook = async (type: string, object: object, created = now()) => {
      const body = JSON.stringify({ type, created, data: { object } }), t = now();
      return webhook(new Request('http://x', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${await hmacHex('whsec', `${t}.${body}`)}` } }), env);
    };
    await hook('charge.refunded', { amount: 3900, amount_refunded: 3900, payment_intent: 'pi_solo' });
    await hook('charge.refunded', { amount: 4000, amount_refunded: 4000, payment_intent: 'pi_up' });
    expect(await one<any>("SELECT plan, paid_at FROM events WHERE id='solo'")).toEqual({ plan: 'full', paid_at: 100 }); // the refund cannot relock a business wedding
    expect((await call('POST', '/event/org/join', { ...solo, body: { code: (await mk()).code } })).j.error).toBe('has_org');
    expect((await call('POST', '/event/org/join', { code: W.code, body: { code: j1.code } })).j.error).toBe('join_invalid'); // used
    // two codes sent at once: one links the wedding, the other is refused and stays good
    await insertEvent('jr', null, day(40)); await env.DB.prepare('UPDATE events SET admin_code_hash=? WHERE id=?').bind(await hmacHex('pep', 'JRACEJRACEJR'), 'jr').run();
    const [ca, cb] = [(await mk()).code, (await mk()).code];
    const both = await Promise.all([ca, cb].map(code => call('POST', '/event/org/join', { code: 'JRACEJRACEJR', body: { code } })));
    expect(both.map(r => r.status).sort()).toEqual([200, 409]);
    const lost = [ca, cb][both.findIndex(r => r.status === 409)];
    expect((await one<any>('SELECT used_at FROM org_joins WHERE code=?', lost)).used_at).toBeNull();
    // expired, trial, cap, canceled
    await insertEvent('j2', null, day(50)); await env.DB.prepare('UPDATE events SET paid_at=NULL, expires_at=NULL, plan=NULL, admin_code_hash=? WHERE id=?').bind(await hmacHex('pep', 'JTWOJTWOJTWO'), 'j2').run();
    const j2 = await mk();
    await env.DB.prepare('UPDATE org_joins SET expires_at=? WHERE code=?').bind(now() - 1, j2.code).run();
    expect((await call('POST', '/event/org/join', { code: 'JTWOJTWOJTWO', body: { code: j2.code } })).j.error).toBe('join_invalid');
    const j3 = await mk();
    await env.DB.prepare("UPDATE orgs SET sub_status='trial' WHERE id=?").bind(P.id).run(); // P already has weddings: the trial allows one
    expect((await call('POST', '/event/org/join', { code: 'JTWOJTWOJTWO', body: { code: j3.code } })).j.error).toBe('trial_limit');
    await env.DB.prepare("UPDATE orgs SET sub_status='active' WHERE id=?").bind(P.id).run();
    await env.DB.prepare("UPDATE events SET date=? WHERE org_id=? AND is_template=0").bind(day(30), P.id).run(); // upcoming
    await env.DB.batch(Array.from({ length: 14 }, (_, i) => env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, org_id) VALUES (?, 'F', ?, 'f@x', ?, ?, 0, ?)").bind('f' + i, day(40 + i), 'fh' + i, 'FILL000' + i, P.id)));
    expect((await call('POST', '/event/org/join', { code: 'JTWOJTWOJTWO', body: { code: j3.code } })).j.error).toBe('plan_limit'); // 16 would be the 16th upcoming
    await env.DB.prepare("DELETE FROM events WHERE id LIKE 'f%' AND id != 'f0'").run();
    await env.DB.prepare("UPDATE orgs SET sub_status='canceled' WHERE id=?").bind(P.id).run();
    expect((await call('POST', '/event/org/join', { code: 'JTWOJTWOJTWO', body: { code: j3.code } })).j.error).toBe('org_canceled');
    expect((await call('POST', '/org/joins', { code: staff })).j.error).toBe('org_canceled');
    await env.DB.prepare("UPDATE orgs SET sub_status='active' WHERE id=?").bind(P.id).run();
    expect((await call('POST', '/event/org/join', { code: 'JTWOJTWOJTWO', body: { code: j3.code } })).status).toBe(200); // the refused code was still good
    expect(await one<any>("SELECT org_id, plan, paid_at IS NOT NULL paid FROM events WHERE id='j2'")).toEqual({ org_id: P.id, plan: 'full', paid: 1 }); // unpaid couple, paying business: unlocked free
    await env.DB.prepare("DELETE FROM events WHERE id IN ('j2','f0','solo')").run();
  });

  it('AC4 trial: one wedding, unpaid, the operator emailed with the unlock command; the second is refused', async () => {
    const T = await newOrg('Trial Co', 'planner', 'trial');
    const t = await template(T.code);
    const r = await invite(T.code, t.id, 'Try & Out');
    expect(r.r.j.plan).toBeNull();
    const ev = (await one<Event>('SELECT * FROM events WHERE id=?', r.r.j.id))!;
    expect([ev.plan, ev.paid_at, stateOf(ev)]).toEqual([null, null, 'unpaid']);
    const ops = mailTo('ops@x');
    expect(ops.subject).toContain('trial wedding: Try & Out');
    expect(ops.body).toContain(`UPDATE events SET plan='full'`); expect(ops.body).toContain(r.r.j.id);
    expect((await invite(T.code, t.id, 'Two & Too')).r.j.error).toBe('trial_limit');
    expect((await call('GET', '/org', { code: T.code })).j.usage).toEqual({ n: 1, limit: 1, per: 'trial' });
    expect(await q("SELECT 1 FROM events WHERE names='Two & Too'")).toEqual([]);
  });

  it('two invites in the same instant at the 15th: one is made, the other refused, never 16', async () => {
    const PL = await newOrg('Race Planners', 'planner'), t = await template(PL.code);
    await env.DB.batch(Array.from({ length: 14 }, (_, i) => env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, org_id) VALUES (?, 'F', ?, 'f@x', ?, ?, 0, ?)")
      .bind(`race${i}`, day(30 + i), `raceh${i}`, `RACE${String(i).padStart(4, '0')}`, PL.id)));
    const rs = await Promise.all([invite(PL.code, t.id, 'Race & One'), invite(PL.code, t.id, 'Race & Two')]);
    expect(rs.map(x => x.r.status).sort()).toEqual([201, 409]);
    expect((await call('GET', '/org', { code: PL.code })).j.usage.n).toBe(15);
    expect(await q('SELECT 1 FROM moments WHERE event_id NOT IN (SELECT id FROM events)')).toEqual([]); // the refused one left no plan copy behind
  });

  it('AC4 Planner refuses the 16th upcoming wedding (past ones do not count); Venue emails the operator at the 51st and locks nothing', async () => {
    const PL = await newOrg('Cap Planners', 'planner'), t = await template(PL.code);
    const add = (n: number, from: number, date: (i: number) => string, org: string) => env.DB.batch(Array.from({ length: n }, (_, i) => env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, org_id) VALUES (?, 'F', ?, 'f@x', ?, ?, 0, ?)")
      .bind(`${org}c${from + i}`, date(i), `${org}h${from + i}`, `${org}G${String(from + i).padStart(3, '0')}`.slice(-8), org)));
    await add(10, 0, () => day(-30), PL.id); // past: not counted
    await add(14, 10, i => day(30 + i), PL.id);
    expect((await invite(PL.code, t.id, 'Fifteen & One')).r.status).toBe(201); // the 15th
    expect((await call('GET', '/org', { code: PL.code })).j.usage).toEqual({ n: 15, limit: 15, per: 'upcoming' });
    const r = await invite(PL.code, t.id, 'Sixteen & Two');
    expect([r.r.status, r.r.j.error]).toEqual([409, 'plan_limit']);
    expect(r.r.j.message).toContain('15 upcoming');
    expect(await q("SELECT 1 FROM events WHERE names='Sixteen & Two'")).toEqual([]);

    const VN = await newOrg('Big Venue', 'venue'), vt = await template(VN.code), year = new Date().getUTCFullYear();
    await add(49, 100, () => `${year}-06-01`, VN.id);
    const mails = () => sent().filter(m => m.subject.startsWith('[ops] Venue over')).length, before = mails();
    expect((await invite(VN.code, vt.id, 'Fifty & One', `${year}-12-30`)).r.status).toBe(201); // the 50th: quiet
    expect(mails()).toBe(before);
    expect((await invite(VN.code, vt.id, 'Fifty & Two', `${year}-12-29`)).r.status).toBe(201); // the 51st: still succeeds
    expect(mails()).toBe(before + 1);
    expect(mailTo('ops@x').body).toContain('51 weddings');
    expect((await call('GET', '/org', { code: VN.code })).j.usage).toEqual({ n: 51, limit: 50, per: 'year' });
    expect((await invite(VN.code, vt.id, 'Fifty & Three', `${year}-12-28`)).r.status).toBe(201); // nothing locks
  });

  it('resend: a corrected email gets a new code until the couple has signed in', async () => {
    const t = await template(P.code, 'Resend'), r = await invite(P.code, t.id, 'Typo & Co');
    const id = r.r.j.id as string;
    expect((await call('POST', `/org/weddings/${id}/resend`, { code: staff, body: { email: 'bad' } })).status).toBe(400);
    expect((await call('POST', `/org/weddings/${W2.id}/resend`, { code: staff, body: { email: 'x@y.co' } })).status).toBe(404); // another business's
    const list = (await call('GET', '/org', { code: staff })).j;
    expect(JSON.stringify(list)).not.toContain(r.email); // members never see the couple's email
    expect(list.weddings.find((w: any) => w.id === id)).toMatchObject({ names: 'Typo & Co', plan: 'full', state: 'open', hub_published: false, shifted_min: 0, signed_in: false, can_open: true });
    expect((await call('POST', `/org/weddings/${id}/resend`, { code: staff, body: { email: 'fixed@couple.test' } })).status).toBe(200);
    const fresh = codeIn(mailTo('fixed@couple.test'));
    expect((await call('GET', '/event', { code: r.code })).status).toBe(401); // the mistyped address's code is dead
    expect((await call('GET', '/event', { code: fresh })).j.email).toBe('fixed@couple.test');
    expect((await call('POST', `/org/weddings/${id}/resend`, { code: staff, body: { email: 'again@couple.test' } })).j.error).toBe('signed_in');
    expect((await call('GET', '/org', { code: staff })).j.weddings.find((w: any) => w.id === id).signed_in).toBe(true);
  });

  it('templates: delete removes the plan and its rows; only the business can', async () => {
    const t = await template(P.code, 'Temp');
    await call('POST', '/event/day/moments', { code: P.code, ev: t.id, body: { day: t.date, start_min: 60, len_min: 30, title: 'X' } });
    const s = (await call('POST', '/event/day/suppliers', { code: P.code, ev: t.id, body: { name: 'S', role: 'dj', lang: 'en' } })).j;
    expect((await call('DELETE', `/org/templates/${t.id}`, { code: 'ZZZZZZZZZZZZ' })).status).toBe(401);
    const O = await newOrg('Nosy Org', 'planner');
    expect((await call('DELETE', `/org/templates/${t.id}`, { code: O.code })).status).toBe(404);
    expect((await call('DELETE', `/org/templates/${W.id}`, { code: P.code })).status).toBe(404); // a wedding is not a template
    expect((await call('DELETE', `/org/templates/${t.id}`, { code: staff })).status).toBe(200);
    for (const [tab, col] of [['events', 'id'], ['moments', 'event_id'], ['suppliers', 'event_id'], ['budget_lines', 'event_id']]) expect([tab, (await one<any>(`SELECT COUNT(*) n FROM ${tab} WHERE ${col}=?`, t.id)).n]).toEqual([tab, 0]);
    expect(s.id).toBeTruthy();
  });

  it('AC13 templates: no cron email, never deleted, 404 on every guest, supplier and show route', async () => {
    const t = await template(P.code, 'Cron');
    // shaped to be hit by every cron step: unpaid and ancient (STALE), expired long ago (deletion, reminders), delete requested long ago
    const ids = { stale: t.id, expired: (await template(P.code, 'Expired')).id, asked: (await template(P.code, 'Asked')).id };
    await env.DB.prepare("UPDATE events SET paid_at=NULL, expires_at=NULL, plan=NULL, created_at=1, date='2019-01-01', email='tpl@x.co' WHERE id=?").bind(ids.stale).run();
    await env.DB.prepare("UPDATE events SET expires_at=?, email='tpl@x.co' WHERE id=?").bind(now() - 400 * DAY, ids.expired).run();
    await env.DB.prepare("UPDATE events SET delete_requested_at=?, email='tpl@x.co' WHERE id=?").bind(now() - 30 * DAY, ids.asked).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('ctl', 'Old', '2019-01-01', 'old@x.co', 'ctlh', 'CTL00000', 1)").run(); // the same shape without is_template
    const before = sent().length;
    await runCron(env);
    for (const id of Object.values(ids)) expect(await one<any>('SELECT deleted_at, deleting_at, names FROM events WHERE id=?', id)).toMatchObject({ deleted_at: null, deleting_at: null, names: expect.stringContaining('House plan') });
    expect(await one<any>("SELECT deleted_at IS NOT NULL d FROM events WHERE id='ctl'")).toEqual({ d: 1 }); // the control is deleted: the filter is the difference
    expect(sent().slice(before).filter(m => m.to === 'tpl@x.co')).toEqual([]);
    expect(await q('SELECT 1 FROM reminders WHERE event_id IN (?,?,?)', ...Object.values(ids))).toEqual([]);
    const digest = sent().slice(before).find(m => m.subject.includes('Daily digest'))!;
    expect(digest).toBeTruthy();

    // guests, suppliers and the show screen
    const tpl2 = await template(P.code, 'Pages');
    const s = (await call('POST', '/event/day/suppliers', { code: P.code, ev: tpl2.id, body: { name: 'S', role: 'dj', lang: 'en' } })).j;
    const g = (await one<any>('SELECT guest_code FROM events WHERE id=?', tpl2.id)).guest_code;
    await env.DB.prepare("UPDATE events SET show_token='SHAWSHAWSHAWSHAWSHAW' WHERE id=?").bind(tpl2.id).run();
    for (const [method, path, body] of [['GET', `/e/${g}`], ['GET', `/e/${g}/photos`], ['POST', `/e/${g}/upload-url`, { name: 'a.jpg', type: 'image/jpeg', size: 5 }], ['POST', `/e/${g}/reports`, { reason: 'other', photo_id: 'x' }],
      ['GET', `/s/${s.token}`], ['POST', `/s/${s.token}/done`, { kind: 'task', id: 'x', done: true }], ['GET', '/show/SHAWSHAWSHAWSHAWSHAW']] as [string, string, unknown?][]) {
      const r = await call(method, path, { body });
      expect([method + path.replace(g, 'G').replace(s.token, 'T'), r.status]).toEqual([method + path.replace(g, 'G').replace(s.token, 'T'), 404]);
    }
    const list = (await call('GET', '/org', { code: P.code })).j;
    expect(list.templates.length).toBeGreaterThan(3);
    expect(list.weddings.every((w: any) => !w.names.startsWith('House plan'))).toBe(true); // templates are not weddings in the list or the usage
  });

  it('AC9 brand rides on the guest and supplier pages; white label flag; off for a couple with no business', async () => {
    const inv = (await invite(P.code, tpl.id, 'Brand & New', day(200))).r;
    expect(inv.j).toMatchObject({ id: expect.any(String) });
    const wid = inv.j.id as string;
    const gc = (await one<any>('SELECT guest_code FROM events WHERE id=?', wid)).guest_code, tok = (await one<any>('SELECT token FROM suppliers WHERE event_id=?', wid)).token;
    const want = { name: 'Palm Planners', word: 'Planned by', color: ORG_COLORS[3], logo_url: expect.stringMatching(new RegExp(`^/api/org/${P.id}/logo\\?v=[a-z0-9]+$`)), white_label: true };
    expect((await call('GET', `/e/${gc}`, {})).j.brand).toEqual(want);
    expect((await call('GET', `/s/${tok}`, {})).j.brand).toEqual(want);
    // the QR table cards: the couple prints them, staff see the same preview
    await env.DB.prepare('UPDATE events SET admin_code_hash=? WHERE id=?').bind(await hmacHex('pep', 'BRANDBRANDBR'), wid).run();
    const couple = async () => (await call('GET', '/event', { code: 'BRANDBRANDBR' })).j.brand;
    expect(await couple()).toEqual(want);
    expect((await call('GET', '/event', { code: P.code, ev: wid })).j.brand).toEqual(want);
    await call('PATCH', '/org', { code: P.code, body: { white_label: false } });
    expect((await call('GET', `/e/${gc}`, {})).j.brand.white_label).toBe(false);
    await env.DB.prepare("UPDATE events SET plan='photos' WHERE id=?").bind(wid).run();
    expect((await call('GET', `/s/${tok}`, {})).j).toMatchObject({ locked: true, brand: { name: 'Palm Planners' } });
    // past_due keeps the brand for 14 days, then it goes; canceled removes it at once
    const set = (s: string, at: number | null) => env.DB.prepare('UPDATE orgs SET sub_status=?, past_due_at=? WHERE id=?').bind(s, at, P.id).run();
    await set('past_due', now() - 13 * DAY);
    expect((await call('GET', `/e/${gc}`, {})).j.brand).toBeTruthy();
    await set('past_due', now() - 15 * DAY);
    expect((await call('GET', `/e/${gc}`, {})).j.brand).toBeUndefined();
    expect(await couple()).toBeUndefined();
    await set('canceled', null);
    expect((await call('GET', `/e/${gc}`, {})).j.brand).toBeUndefined();
    expect(await couple()).toBeUndefined();
    await set('trial', null);
    expect((await call('GET', `/e/${gc}`, {})).j.brand).toBeTruthy();
    await set('active', null);
  });

  it('AC12 canceled: billing and the list, invites stop, access only to weddings dated yesterday to +7 days, brand off', async () => {
    const C = await newOrg('Closing Co', 'planner'), t = await template(C.code);
    const ids: Record<string, string> = {};
    for (const [k, d] of [['yesterday', -1], ['today', 0], ['week', 7], ['far', 40], ['old', -3], ['late', 8]] as const) { ids[k] = 'c_' + k; await insertEvent(ids[k], C.id, day(d)); }
    await env.DB.prepare("UPDATE orgs SET sub_status='canceled' WHERE id=?").bind(C.id).run();
    const open = async (k: string) => (await call('GET', '/event', { code: C.code, ev: ids[k] })).status;
    expect(await Promise.all(['yesterday', 'today', 'week'].map(open))).toEqual([200, 200, 200]);
    expect(await Promise.all(['far', 'old', 'late'].map(open))).toEqual([403, 403, 403]);
    // nor can it point a closed wedding's code at a new address
    expect((await call('POST', `/org/weddings/${ids.far}/resend`, { code: C.code, body: { email: 'me@closing.test' } })).j.error).toBe('org_canceled');
    expect((await call('POST', `/org/weddings/${ids.today}/resend`, { code: C.code, body: { email: 'fix@couple.test' } })).status).toBe(200);
    const l = (await call('GET', '/org', { code: C.code })).j; // billing and the weddings list still work
    expect(l.org.sub_status).toBe('canceled');
    expect(Object.fromEntries(l.weddings.map((w: any) => [w.id, w.can_open]))).toMatchObject({ c_yesterday: true, c_week: true, c_far: false, c_old: false, c_late: false });
    expect((await invite(C.code, t.id, 'No & Way')).r.j.error).toBe('org_canceled');
    expect((await call('POST', '/org/joins', { code: C.code })).j.error).toBe('org_canceled');
    const gc = (await one<any>("SELECT guest_code FROM events WHERE id='c_today'")).guest_code;
    expect((await call('GET', `/e/${gc}`, {})).j.brand).toBeUndefined();
    expect((await call('POST', '/org/checkout', { code: C.code, body: { kind: 'planner' } })).status).toBe(200); // resubscribe
  });

  it('billing: checkout is a subscription for the right price; refused when active; portal needs a customer', async () => {
    const B = await newOrg('Bill Co', 'planner', 'trial');
    stripe.length = 0;
    const r = await call('POST', '/org/checkout', { code: B.code, body: { kind: 'venue' } });
    expect(r.j.url).toBe('https://checkout');
    const f = stripe[0].body!;
    expect(stripe[0].path).toBe('/v1/checkout/sessions');
    expect([f.get('mode'), f.get('line_items[0][price]'), f.get('client_reference_id'), f.get('customer_email'), f.get('subscription_data[metadata][org_id]')]).toEqual(['subscription', 'price_v', B.id, B.email, B.id]);
    await call('POST', '/org/checkout', { code: B.code, body: {} });
    expect(stripe[1].body!.get('line_items[0][price]')).toBe('price_p'); // the signup kind by default
    expect((await call('POST', '/org/portal', { code: B.code })).j.error).toBe('no_subscription');
    const noPrices = { ...env, STRIPE_PRICE_VENUE: undefined } as Env;
    const saved = env; env = noPrices;
    try { expect((await call('POST', '/org/checkout', { code: B.code, body: { kind: 'venue' } })).status).toBe(503); } finally { env = saved; }
    await env.DB.prepare("UPDATE orgs SET sub_status='active', stripe_customer='cus_b' WHERE id=?").bind(B.id).run();
    expect((await call('POST', '/org/checkout', { code: B.code, body: {} })).j.error).toBe('already_active');
    expect((await call('POST', '/org/portal', { code: B.code })).j.url).toBe('https://portal');
    expect(stripe.at(-1)!.body!.get('customer')).toBe('cus_b');
  });

  it('AC11 webhook: subscription checkout activates, kind comes from the price, stale events are ignored, mode=payment is unchanged', async () => {
    const S = await newOrg('Sub Co', 'planner', 'trial'), t0 = now();
    const hook = async (type: string, object: object, created: number) => {
      const body = JSON.stringify({ type, created, data: { object } }), t = now();
      return webhook(new Request('http://x', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${await hmacHex('whsec', `${t}.${body}`)}` } }), env);
    };
    const row = () => orgRow(S.id);
    const subEvt = (status: string, price = 'price_v') => ({ id: 'sub_1', status, customer: 'cus_1', metadata: { org_id: S.id }, items: { data: [{ price: { id: price } }] } });
    sub = { status: 'active', price: 'price_v' };
    expect((await hook('checkout.session.completed', { mode: 'subscription', client_reference_id: S.id, payment_status: 'paid', customer: 'cus_1', subscription: 'sub_1' }, t0)).status).toBe(200);
    expect(await row()).toMatchObject({ sub_status: 'active', kind: 'venue', stripe_customer: 'cus_1', stripe_sub: 'sub_1', stripe_at: t0, past_due_at: null });
    await hook('customer.subscription.deleted', subEvt('canceled'), t0 + 10);
    expect((await row()).sub_status).toBe('canceled');
    await hook('customer.subscription.updated', subEvt('active'), t0 + 5); // older, arrives late
    expect(await row()).toMatchObject({ sub_status: 'canceled', stripe_at: t0 + 10 });
    await hook('customer.subscription.created', subEvt('incomplete'), t0 + 20);
    expect(await row()).toMatchObject({ sub_status: 'canceled', stripe_at: t0 + 10 }); // incomplete: ignored
    await hook('customer.subscription.updated', subEvt('trialing', 'price_p'), t0 + 30);
    expect(await row()).toMatchObject({ sub_status: 'active', kind: 'planner' }); // trialing = active; a price change moves the kind
    await hook('customer.subscription.updated', subEvt('unpaid', 'price_p'), t0 + 40);
    expect(await row()).toMatchObject({ sub_status: 'past_due', past_due_at: t0 + 40 });
    const mails = sent().length;
    await hook('invoice.payment_failed', { customer: 'cus_1', subscription: 'sub_1' }, t0 + 50);
    expect(await row()).toMatchObject({ sub_status: 'past_due', past_due_at: t0 + 40 }); // set once
    expect(sent().slice(mails).map(m => [m.to, m.subject])).toEqual([[S.email, 'Your Toast Roll payment failed']]);
    await hook('invoice.payment_failed', { customer: 'cus_1' }, t0 + 45); // stale: no second email
    expect(sent().length).toBe(mails + 1);
    await hook('invoice.paid', { customer: 'cus_1' }, t0 + 60);
    expect(await row()).toMatchObject({ sub_status: 'active', past_due_at: null });
    await hook('customer.subscription.updated', { ...subEvt('active'), items: { data: [{ price: { id: 'price_other' } }] } }, t0 + 70);
    expect((await row()).kind).toBe('planner'); // an unknown price never changes the kind
    for (const s of ['canceled', 'incomplete_expired', 'paused']) { await hook('customer.subscription.updated', subEvt(s), t0 + 80); expect((await row()).sub_status).toBe('canceled'); await hook('invoice.paid', { customer: 'cus_1' }, t0 + 90); await env.DB.prepare('UPDATE orgs SET stripe_at=0 WHERE id=?').bind(S.id).run(); }
    expect((await hook('customer.subscription.updated', { ...subEvt('active'), id: 'sub_x', customer: 'cus_unknown', metadata: {} }, t0 + 100)).status).toBe(200); // not ours: acknowledged
    // a bill from an older subscription, or any bill once cancelled, never changes the status
    await env.DB.prepare("UPDATE orgs SET sub_status='active', stripe_sub='sub_1', stripe_at=0 WHERE id=?").bind(S.id).run();
    await hook('invoice.payment_failed', { customer: 'cus_1', subscription: 'sub_old' }, t0 + 101);
    expect((await row()).sub_status).toBe('active');
    await env.DB.prepare("UPDATE orgs SET sub_status='canceled', stripe_at=0 WHERE id=?").bind(S.id).run();
    await hook('invoice.paid', { customer: 'cus_1', subscription: 'sub_1' }, t0 + 102);
    expect((await row()).sub_status).toBe('canceled');
    // only the latest subscription counts, and a live one blocks a second checkout (no double billing)
    await env.DB.prepare("UPDATE orgs SET sub_status='active', stripe_at=0 WHERE id=?").bind(S.id).run();
    await hook('customer.subscription.deleted', { ...subEvt('canceled'), id: 'sub_old' }, t0 + 105);
    expect((await row()).sub_status).toBe('active');
    await env.DB.prepare("UPDATE orgs SET sub_status='past_due' WHERE id=?").bind(S.id).run();
    expect((await call('POST', '/org/checkout', { code: S.code, body: {} })).j.error).toBe('already_active');
    // a checkout that is not paid yet does nothing
    await env.DB.prepare("UPDATE orgs SET sub_status='trial', stripe_at=0 WHERE id=?").bind(S.id).run();
    await hook('checkout.session.completed', { mode: 'subscription', client_reference_id: S.id, payment_status: 'unpaid', customer: 'cus_1', subscription: 'sub_1' }, t0 + 110);
    expect((await row()).sub_status).toBe('trial');
    // the one-time payment path is untouched: mode=payment, and old sessions with no mode at all
    for (const [i, mode] of ['payment', undefined].entries()) {
      await insertEvent('pay' + i, null, day(60)); await env.DB.prepare('UPDATE events SET paid_at=NULL, expires_at=NULL, plan=NULL WHERE id=?').bind('pay' + i).run();
      await hook('checkout.session.completed', { ...(mode && { mode }), client_reference_id: 'pay' + i, payment_status: 'paid', payment_intent: 'pi_pay' + i, metadata: { plan: 'full' } }, t0 + 120);
      expect(await one<any>('SELECT plan, stripe_payment_intent pi FROM events WHERE id=?', 'pay' + i)).toEqual({ plan: 'full', pi: 'pi_pay' + i });
    }
  });
});

