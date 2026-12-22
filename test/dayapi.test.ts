import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { LABELS } from '../src/app/supplierText';

// runCron fetches exchange rates (and R2/email in principle): keep it off the network
const noRates = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 503 }));
describe('day plan schema', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
  afterAll(() => proxy?.dispose());

  it('schema: day plan tables exist and old paid events are photos plan', async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    const DB = proxy.env.DB;
    const apply = async (f: string) => {
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await DB.prepare(stmt).run();
    };
    const files = readdirSync('migrations').filter(f => f.endsWith('.sql')).sort();
    for (const f of files.slice(0, 3)) await apply(f);
    await DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES ('p1', 'A & B', '2027-06-12', 'a@x', 'h', 'G1', 0, 1)").run();
    await apply('0004_dayplan.sql');
    expect((await DB.prepare("SELECT plan FROM events WHERE id='p1'").first<{ plan: string }>())!.plan).toBe('photos');
    await DB.prepare("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title) VALUES ('m1', 'p1', '2027-06-12', 1500, 1500, 30, 'Cake')").run();
    expect((await DB.prepare("SELECT outdoor, fixed FROM moments WHERE id='m1'").first())).toEqual({ outdoor: 0, fixed: 0 });
  }, 60_000);
});

describe('day plan admin api', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const A = 'ABCDEFGHJKMN', B = 'PQRSTUVWXYZ2';
  const call = async (code: string, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + code, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', RESEND_API_KEY: '' } as Env; // emails are logged, never sent, whatever .dev.vars holds
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    for (const [id, code] of [['d1', A], ['d2', B]])
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0, 1)").bind(id, await hmacHex('pep', code), 'G' + id).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const mom = (title: string, start_min: number) => ({ day: '2027-06-12', start_min, len_min: 30, title });

  it("creates a template's moments in one call and lists them sorted", async () => {
    const r = await call(A, 'POST', '/event/day/moments', { moments: [mom('Dinner', 1080), mom('Ceremony', 840)] });
    expect(r.status).toBe(200);
    const g = await call(A, 'GET', '/event/day');
    expect(g.j.moments.map((m: any) => m.title)).toEqual(['Ceremony', 'Dinner']);
    expect(g.j.moments[0].planned_min).toBe(840);
    expect(g.j.checklist).toBeTruthy();
  });
  it('rejects a bad time zone', async () => {
    const r = await call(A, 'PATCH', '/event/day', { tz: 'Mars/Base' });
    expect(r.status).toBe(400); expect(r.j.error).toBe('tz');
    expect((await call(A, 'PATCH', '/event/day', { tz: 'Europe/London', venue: 'Hall' })).status).toBe(200);
    expect((await call(A, 'PATCH', '/event/day', { tz: null })).status).toBe(200);
  });
  it("tasks replace per moment and ignore other events' suppliers", async () => {
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    const s1 = (await call(A, 'POST', '/event/day/suppliers', { name: 'DJ Al', role: 'dj', lang: 'en' })).j;
    const s2 = (await call(B, 'POST', '/event/day/suppliers', { name: 'Other', role: 'band', lang: 'en' })).j;
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, { [s1.id]: 'Play', [s2.id]: 'Nope' });
    let g = await call(A, 'GET', '/event/day');
    expect(g.j.tasks).toEqual([{ moment_id: mid, supplier_id: s1.id, note: 'Play', done_at: null }]);
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, {});
    g = await call(A, 'GET', '/event/day');
    expect(g.j.tasks).toEqual([]);
  });
  it("cannot touch another event's moment", async () => {
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    for (const r of [await call(B, 'PATCH', `/event/day/moments/${mid}`, { title: 'x' }), await call(B, 'DELETE', `/event/day/moments/${mid}`), await call(B, 'PUT', `/event/day/moments/${mid}/tasks`, {})]) {
      expect(r.status).toBe(404); expect(r.j.error).toBe('not_found');
    }
  });
  it('sharing needs the Full plan', async () => {
    const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'Cat', role: 'caterer', lang: 'en' })).j;
    const r = await call(A, 'POST', `/event/day/suppliers/${s.id}/shared`, {});
    expect(r.status).toBe(402); expect(r.j.error).toBe('needs_full');
    await env.DB.prepare("UPDATE events SET plan='full' WHERE id='d1'").run();
    expect((await call(A, 'POST', `/event/day/suppliers/${s.id}/shared`, {})).status).toBe(200);
    const g = await call(A, 'GET', '/event/day');
    expect(g.j.suppliers.find((x: any) => x.id === s.id).shared_at).toBeTruthy();
  });
  it('any edit clears undo', async () => {
    await env.DB.prepare("UPDATE events SET undo_json='[]' WHERE id='d1'").run();
    expect((await call(A, 'GET', '/event/day')).j.can_undo).toBe(true);
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    await call(A, 'PATCH', `/event/day/moments/${mid}`, { title: 'Vows' });
    expect((await call(A, 'GET', '/event/day')).j.can_undo).toBe(false);
  });
  it('a new wedding date moves the timeline, keeping day offsets', async () => {
    const C = 'CDEFGHJKMNPQ';
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('dt', 'C & D', '2027-06-12', 'c@x', ?, 'Gdt', 0)").bind(await hmacHex('pep', C)).run();
    await call(C, 'POST', '/event/day/moments', { moments: [{ ...mom('Welcome', 1200), day: '2027-06-11' }, mom('Ceremony', 900)] });
    expect((await call(C, 'PATCH', '/event', { date: '2027-07-01' })).status).toBe(200);
    const days = (await call(C, 'GET', '/event/day')).j.moments.map((m: any) => m.day);
    expect(days).toEqual(['2027-06-30', '2027-07-01']);
  });
  it('new-link replaces the token', async () => {
    const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'Fl', role: 'florist', lang: 'en' })).j;
    const r = await call(A, 'POST', `/event/day/suppliers/${s.id}/new-link`);
    expect(r.j.link).toMatch(/^http:\/\/app\/s\//);
    expect(r.j.link).not.toBe(s.link);
    const g = await call(A, 'GET', '/event/day');
    expect(g.j.suppliers.find((x: any) => x.id === s.id).token).not.toBe(s.token);
    expect(await env.DB.prepare('SELECT 1 FROM suppliers WHERE token=?').bind(s.token).first()).toBeNull();
  });
  it("an MC's note may run to 1000 characters; others stop at 300", async () => {
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    const mc = (await call(A, 'POST', '/event/day/suppliers', { name: 'Mc2', role: 'mc', lang: 'en' })).j;
    const dj = (await call(A, 'POST', '/event/day/suppliers', { name: 'Dj4', role: 'dj', lang: 'en' })).j;
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, { [mc.id]: 'w'.repeat(1200), [dj.id]: 'w'.repeat(1200) });
    const t = (await call(A, 'GET', '/event/day')).j.tasks;
    expect([t.find((x: any) => x.supplier_id === mc.id).note.length, t.find((x: any) => x.supplier_id === dj.id).note.length]).toEqual([1000, 300]);
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, {});
    for (const s of [mc, dj]) await call(A, 'DELETE', '/event/day/suppliers/' + s.id);
  });
  it('task note keeps line breaks', async () => {
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'Nl', role: 'dj', lang: 'en' })).j;
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, { [s.id]: 'Line one\r\nLine <two>\n\n\n\nthree' });
    const g = await call(A, 'GET', '/event/day');
    expect(g.j.tasks.find((t: any) => t.supplier_id === s.id).note).toBe('Line one\nLine <two>\n\nthree');
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, {});
  });
  const pub = async (token: string) => {
    const r = await handleApi(new Request('http://x/api/s/' + token), env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  it('a song on an item assigned to the band skips the unassigned DJ; an unassigned item reaches both', async () => {
    const ids = (await call(A, 'POST', '/event/day/moments', { moments: [
      { day: '2027-06-12', start_min: 1200, len_min: 10, title: 'First dance' }, { day: '2027-06-12', start_min: 1260, len_min: 10, title: 'Cake' }] })).j.ids;
    const dj = (await call(A, 'POST', '/event/day/suppliers', { name: 'Dj2', role: 'dj', lang: 'en' })).j;
    const band = (await call(A, 'POST', '/event/day/suppliers', { name: 'Band2', role: 'band', lang: 'en' })).j;
    await call(A, 'PUT', `/event/day/moments/${ids[0]}/tasks`, { [band.id]: 'Play it live' });
    await call(A, 'POST', '/event/day/cues', { moment_id: ids[0], song: 'Live song', trigger_key: 'dance' });
    await call(A, 'POST', '/event/day/cues', { moment_id: ids[1], song: 'Cake song', trigger_key: 'cake' });
    const songs = async (t: string) => (await pub(t)).j.cues.map((c: any) => c.song).filter((x: string) => x !== 'Song');
    expect(await songs(band.token)).toEqual(['Live song', 'Cake song']);
    expect(await songs(dj.token)).toEqual(['Cake song']);
    expect((await pub(dj.token)).j.moments.map((m: any) => m.title)).not.toContain('First dance');
    for (const s of [dj, band]) await call(A, 'DELETE', '/event/day/suppliers/' + s.id);
    for (const id of ids) await call(A, 'DELETE', '/event/day/moments/' + id);
  });
  it('house rules: only matching roles get them, limits enforced on the server', async () => {
    const mc = (await call(A, 'POST', '/event/day/suppliers', { name: 'Mc1', role: 'mc', lang: 'en' })).j;
    const dj = (await call(A, 'POST', '/event/day/suppliers', { name: 'Dj3', role: 'dj', lang: 'en' })).j;
    const all = (await call(A, 'POST', '/event/day/rules', { text: 'No bouquet toss', roles: '*' })).j;
    const mine = (await call(A, 'POST', '/event/day/rules', { text: 'Sparklers at 5:34 only', roles: ['mc', 'venue'] })).j;
    expect((await pub(mc.token)).j.rules).toEqual(['No bouquet toss', 'Sparklers at 5:34 only']);
    expect((await pub(dj.token)).j.rules).toEqual(['No bouquet toss']);
    expect((await call(A, 'POST', '/event/day/rules', { text: 'x'.repeat(201), roles: '*' })).status).toBe(400);
    expect((await call(A, 'POST', '/event/day/rules', { text: 'Hi', roles: ['bouncer'] })).status).toBe(400);
    expect((await call(A, 'POST', '/event/day/rules', { text: 'Hi', roles: [] })).status).toBe(400);
    expect((await call(B, 'PATCH', '/event/day/rules/' + mine.id, { text: 'Hijack', roles: '*' })).status).toBe(404);
    expect((await call(A, 'PATCH', '/event/day/rules/' + mine.id, { text: 'Sparklers at 5:34', roles: ['dj'] })).status).toBe(200);
    expect((await pub(dj.token)).j.rules).toEqual(['No bouquet toss', 'Sparklers at 5:34']);
    const ids = [];
    for (let i = (await call(A, 'GET', '/event/day')).j.rules.length; i < 20; i++) ids.push((await call(A, 'POST', '/event/day/rules', { text: 'r' + i, roles: '*' })).j.id);
    expect((await call(A, 'POST', '/event/day/rules', { text: 'one too many', roles: '*' })).status).toBe(409);
    for (const id of [all.id, mine.id, ...ids]) expect((await call(A, 'DELETE', '/event/day/rules/' + id)).status).toBe(200);
    for (const s of [mc, dj]) await call(A, 'DELETE', '/event/day/suppliers/' + s.id);
  });
  it('coordinators: call order on every page, the whole plan on theirs, new link when a DJ becomes one, nothing secret leaks', async () => {
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    const dj = (await call(A, 'POST', '/event/day/suppliers', { name: 'Putra', role: 'dj', lang: 'en', email: 'dj@x.com', phone: '+6281234567' })).j;
    const c2 = (await call(A, 'POST', '/event/day/suppliers', { name: 'Aash', role: 'coordinator', lang: 'en', phone: '+447000000002', call_order: 2 })).j;
    const c1 = (await call(A, 'POST', '/event/day/suppliers', { name: 'Saugaat', role: 'coordinator', lang: 'en', phone: '+447000000001', call_order: 1 })).j;
    const c3 = (await call(A, 'POST', '/event/day/suppliers', { name: 'Nophone', role: 'coordinator', lang: 'en', call_order: 3 })).j;
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, { [dj.id]: 'Cue Forever' });
    const page = (await pub(dj.token)).j;
    expect(page.calls.map((x: any) => x.name)).toEqual(['Saugaat', 'Aash']); // no phone: skipped
    expect(page.contacts).toBeUndefined();
    const co = await handleApi(new Request('http://x/api/s/' + c1.token), env);
    const raw = await co.text(), cj = JSON.parse(raw);
    expect(cj.calls.map((x: any) => x.name)).toEqual(['Saugaat', 'Aash']); // themselves too, so they know their place
    expect(cj.moments.map((m: any) => m.id)).toContain(mid);
    expect(cj.notes).toEqual([{ moment_id: mid, name: 'Putra', note: 'Cue Forever' }]);
    expect(cj.contacts.map((x: any) => x.name)).toContain('Putra');
    for (const secret of [dj.token, 'dj@x.com', 'price', 'email', 'token']) expect(raw).not.toContain(secret);
    expect((await call(A, 'POST', '/event/day/suppliers', { name: 'Bad', role: 'coordinator', lang: 'en', call_order: 9 })).status).toBe(400);
    await call(A, 'PATCH', '/event/day/suppliers/' + dj.id, { role: 'coordinator', call_order: 4 });
    expect((await pub(dj.token)).status).toBe(404); // the DJ's old link no longer opens anything
    let g = (await call(A, 'GET', '/event/day')).j.suppliers.find((x: any) => x.id === dj.id);
    expect([g.call_order, g.token === dj.token]).toEqual([4, false]);
    await call(A, 'PATCH', '/event/day/suppliers/' + dj.id, { role: 'dj' });
    g = (await call(A, 'GET', '/event/day')).j.suppliers.find((x: any) => x.id === dj.id);
    expect(g.call_order).toBeNull();
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, {});
    for (const x of [dj, c1, c2, c3]) await call(A, 'DELETE', '/event/day/suppliers/' + x.id);
  });
  it('with no coordinator who has a phone, the call list is empty and the old single number stays', async () => {
    const dj = (await call(A, 'POST', '/event/day/suppliers', { name: 'Dj5', role: 'dj', lang: 'en' })).j;
    const c = (await call(A, 'POST', '/event/day/suppliers', { name: 'NoPh', role: 'coordinator', lang: 'en' })).j;
    const p = (await pub(dj.token)).j;
    expect(p.calls).toEqual([]); expect('coord_phone' in p).toBe(true);
    for (const x of [dj, c]) await call(A, 'DELETE', '/event/day/suppliers/' + x.id);
  });
  it("the couple's preview is not a visit and can't tick; a real visit is", async () => {
    const mid = (await call(A, 'GET', '/event/day')).j.moments[0].id;
    const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'Pv', role: 'dj', lang: 'en' })).j;
    await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, { [s.id]: '' });
    const asCouple = (method: string, path: string, body?: unknown) => handleApi(new Request('http://x/api/s/' + s.token + path, { method, headers: { authorization: 'Bearer ' + A, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env)
      .catch(e => { if (e instanceof HttpError) return json({ error: e.code }, e.status); throw e; });
    const seen = async () => (await call(A, 'GET', '/event/day')).j.suppliers.find((x: any) => x.id === s.id);
    const p = await asCouple('GET', '');
    expect(((await p.json()) as any).preview).toBe(true);
    expect(await seen()).toMatchObject({ opened_at: null, seen_at: null });
    const t = await asCouple('POST', '/done', { kind: 'task', id: mid, done: true });
    expect(t.status).toBe(403);
    // another event's admin code is not the couple of this one
    const other = await handleApi(new Request('http://x/api/s/' + s.token, { headers: { authorization: 'Bearer ' + B } }), env);
    expect(((await other.json()) as any).preview).toBe(false);
    expect(await seen()).toMatchObject({ opened_at: null }); // someone signed in to the wrong wedding is not the supplier either
    expect((await pub(s.token)).j.preview).toBe(false);
    const first = (await seen()).opened_at;
    expect(first).toBeGreaterThan(0); // the supplier's own visit counts
    expect((await pub(s.token)).j.preview).toBe(false);
    expect((await seen()).opened_at).toBe(first);
  });
  it('unpaid plan: locked page, no plan data', async () => {
    const s = (await call(B, 'POST', '/event/day/suppliers', { name: 'Lk', role: 'dj', lang: 'en', email: 'z@x.com' })).j;
    const r = await pub(s.token);
    expect(r.status).toBe(200);
    expect(r.j).toEqual({ locked: true, names: 'A & B' });
  });
  it("full plan shows only this supplier's moments with notes", async () => {
    const ms = (await call(A, 'GET', '/event/day')).j.moments;
    const s1 = (await call(A, 'POST', '/event/day/suppliers', { name: 'Pub1', role: 'dj', lang: 'de', phone: '+4412345678' })).j;
    const s2 = (await call(A, 'POST', '/event/day/suppliers', { name: 'Pub2', role: 'band', lang: 'en' })).j;
    await call(A, 'PUT', `/event/day/moments/${ms[1].id}/tasks`, { [s1.id]: 'Play first dance', [s2.id]: 'Secret' });
    await call(A, 'PUT', `/event/day/moments/${ms[0].id}/tasks`, { [s1.id]: 'Walk-in' });
    await call(A, 'PATCH', '/event/day', { venue: 'Hall', coord_name: 'Sam', coord_phone: '+44 7000 000000' });
    const r = await pub(s1.token);
    expect(r.status).toBe(200);
    expect(r.j).toMatchObject({ locked: false, names: 'A & B', date: '2027-06-12', venue: 'Hall', coord_name: 'Sam', lang: 'de', text_lang: 'en', supplier: { name: 'Pub1', role: 'dj' } });
    expect(r.j.moments.map((m: any) => [m.title, m.note])).toEqual([['Vows', 'Walk-in'], ['Dinner', 'Play first dance']]);
    const txt = JSON.stringify(r.j);
    expect(txt).not.toContain('Secret'); expect(txt).not.toContain('+4412345678'); expect(txt).not.toContain('Pub2'); expect(txt).not.toContain('GABCD');
    expect((await pub(s2.token)).j.moments.map((m: any) => m.note)).toEqual(['Secret']);
  });
  describe('plan B', () => {
    const plan = (v: string | null) => env.DB.prepare('UPDATE events SET plan=? WHERE id=?').bind(v, 'd1').run();
    const row = (id: string) => env.DB.prepare('SELECT outdoor, planb, planb_on FROM moments WHERE id=?').bind(id).first<any>();
    let mid: string, tok: string;
    const place = async () => (await pub(tok)).j.moments.find((m: any) => m.id === mid);
    beforeAll(async () => {
      await plan('full');
      mid = (await call(A, 'POST', '/event/day/moments', { ...mom('Drinks', 700), place: 'Garden' })).j.ids[0];
      const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'PB', role: 'dj', lang: 'en' })).j;
      tok = s.token;
      await call(A, 'PUT', `/event/day/moments/${mid}/tasks`, { [s.id]: 'Set up' });
    });
    const patch = (b: unknown) => call(A, 'PATCH', `/event/day/moments/${mid}`, b);
    it('planb saved and validated', async () => {
      expect((await patch({ outdoor: 1, planb: 'Covered lounge' })).status).toBe(200);
      expect((await row(mid)).planb).toBe('Covered lounge');
      expect((await patch({ planb: 'x'.repeat(81) })).status).toBe(400);
    });
    it('planb_on swaps supplier place', async () => {
      expect((await patch({ planb_on: 1 })).status).toBe(200);
      expect(await place()).toMatchObject({ place: 'Covered lounge', planb_on: 1 });
      await patch({ planb_on: 0 });
      expect(await place()).toMatchObject({ place: 'Garden', planb_on: 0 });
    });
    it('outdoor off forces planb_on 0', async () => {
      await patch({ planb_on: 1 });
      await patch({ outdoor: 0 });
      expect(await row(mid)).toEqual({ outdoor: 0, planb: 'Covered lounge', planb_on: 0 });
      expect((await place()).place).toBe('Garden');
      await patch({ outdoor: 1 });
    });
    it('empty planb forces planb_on 0', async () => {
      await patch({ planb: '', planb_on: 1 });
      expect(await row(mid)).toMatchObject({ planb: null, planb_on: 0 });
    });
    it('planb_on needs Full', async () => {
      for (const p of ['photos', null]) {
        await plan(p);
        const r = await patch({ planb_on: 1 });
        expect(r.status).toBe(402); expect(r.j.error).toBe('needs_full');
        expect((await patch({ planb: 'x' })).status).toBe(200);
      }
      await plan('full');
    });
    it('every language has planB', () => {
      for (const l of Object.values(LABELS)) expect(l.planB).toBeTruthy();
    });
  });
  it('revoked token is 404 link_replaced', async () => {
    const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'Rv', role: 'dj', lang: 'en' })).j;
    await call(A, 'POST', `/event/day/suppliers/${s.id}/new-link`);
    const r = await pub(s.token);
    expect(r.status).toBe(404); expect(r.j.error).toBe('link_replaced');
    expect((await pub('nope')).status).toBe(404);
  });
  it('a malformed token is 404 link_replaced before any rate-limit row is written', async () => {
    const rl = async () => (await env.DB.prepare("SELECT COUNT(*) n FROM rl WHERE key LIKE 's:%'").first<{ n: number }>())!.n;
    const before = await rl();
    for (const t of ['nope', 'abcdefghjkmnpqrstuvw', 'ABCDEFGHJKMNPQRSTUV1', 'ABCDEFGHJKMNPQRSTUVWX', 'ABCDEFGHIJKMNPQRSTUV']) {
      const r = await pub(t);
      expect(r.status).toBe(404); expect(r.j.error).toBe('link_replaced');
    }
    expect(await rl()).toBe(before);
    // well-formed but unknown: no row either (a random token per request would be one database write each); the per-IP limiter still applies
    for (const t of ['ABCDEFGHJKMNPQRSTUVW', 'BBCDEFGHJKMNPQRSTUVW']) expect((await pub(t)).status).toBe(404);
    expect(await rl()).toBe(before);
    const s = (await call(A, 'POST', '/event/day/suppliers', { name: 'Rl', role: 'dj', lang: 'en' })).j;
    await pub(s.token); // a real link is counted
    expect(await rl()).toBe(before + 1);
  });

  describe('buffers', () => {
    const E = 'BBBBBFFFFF22';
    let ids: string[], dj: any;
    const get = async () => Object.fromEntries((await call(E, 'GET', '/event/day')).j.moments.map((m: any) => [m.title, [m.start_min, m.len_min]]));
    beforeAll(async () => {
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES ('d5', 'A & B', '2027-06-12', 'a@x', ?, 'Gd5', 0, 1, 'full', 'Europe/London')").bind(await hmacHex('pep', E)).run();
      ids = (await call(E, 'POST', '/event/day/moments', { moments: [mom('Kecak', 960), { ...mom('Spare', 990), buffer: true, fixed: true }, mom('Sangeet', 1020)] })).j.ids;
      dj = (await call(E, 'POST', '/event/day/suppliers', { name: 'Dj', role: 'dj', lang: 'en', phone: '+34600000000' })).j;
      await call(E, 'PUT', `/event/day/moments/${ids[0]}/tasks`, { [dj.id]: 'x' });
      await call(E, 'PUT', `/event/day/moments/${ids[2]}/tasks`, { [dj.id]: 'y' });
      await call(E, 'POST', `/event/day/suppliers/${dj.id}/shared`, {});
    });
    it('is never fixed and has no suppliers', async () => {
      expect((await call(E, 'GET', '/event/day')).j.moments.find((m: any) => m.id === ids[1]).fixed).toBe(0);
      expect((await call(E, 'PUT', `/event/day/moments/${ids[1]}/tasks`, { [dj.id]: 'z' })).status).toBe(400);
    });
    it('takes the delay; messages carry each item its own minutes; undo restores starts and lengths', async () => {
      const r = await call(E, 'POST', '/event/day/shift', { moment_id: ids[0], mins: 40 });
      expect([r.j.absorbed, r.j.left]).toEqual([[{ title: 'Spare', took: 30 }], 10]);
      expect(await get()).toEqual({ Kecak: [1000, 30], Spare: [1030, 0], Sangeet: [1030, 30] });
      const wa = decodeURIComponent(r.j.notify[0].wa);
      expect(wa).toContain('Kecak (+40 min)'); expect(wa).toContain('Sangeet (+10 min)');
      const u = await call(E, 'POST', '/event/day/undo');
      expect(decodeURIComponent(u.j.notify[0].wa)).toContain('Sangeet (-10 min)');
      expect(await get()).toEqual({ Kecak: [960, 30], Spare: [990, 30], Sangeet: [1020, 30] });
    });
    it('a used-up buffer (0 min) can be saved, and undo from before buffers still works', async () => {
      expect((await call(E, 'PATCH', '/event/day/moments/' + ids[1], { len_min: 0, buffer: true })).status).toBe(200);
      expect((await call(E, 'PATCH', '/event/day/moments/' + ids[0], { len_min: 0 })).status).toBe(400);
      await env.DB.prepare('UPDATE events SET undo_json=? WHERE id=?').bind(JSON.stringify({ starts: { [ids[0]]: 900 }, mins: 60 }), 'd5').run();
      const u = await call(E, 'POST', '/event/day/undo');
      expect(u.status).toBe(200); expect(decodeURIComponent(u.j.notify[0].wa)).toContain('(-60 min)');
      expect((await get()).Kecak).toEqual([900, 30]);
      await call(E, 'PATCH', '/event/day/moments/' + ids[1], { len_min: 30, buffer: true });
      await call(E, 'PATCH', '/event/day/moments/' + ids[0], { start_min: 960 });
    });
    it('turning an item into a buffer drops its notes and songs; buffers never reach a DJ page', async () => {
      await call(E, 'POST', '/event/day/cues', { moment_id: ids[2], song: 'Song', trigger_key: 'start' });
      await call(E, 'PATCH', '/event/day/moments/' + ids[2], { buffer: true });
      const g = (await call(E, 'GET', '/event/day')).j;
      expect([g.tasks.filter((t: any) => t.moment_id === ids[2]), g.cues]).toEqual([[], []]);
      const page = (await pub(dj.token)).j;
      expect(page.moments.map((m: any) => m.title)).toEqual(['Kecak']);
      expect(page.cues).toEqual([]);
    });
  });

  describe('call times and handovers', () => {
    const E = 'HHHHHCCCCC22';
    let ids: string[], band: any, dj: any, cam: any, co: any;
    const page = async (s: any) => (await pub(s.token)).j;
    const row = (p: any, title: string) => p.moments.find((m: any) => m.title === title);
    beforeAll(async () => {
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES ('d6', 'A & B', '2027-06-12', 'a@x', ?, 'Gd6', 0, 1, 'full', 'Europe/London')").bind(await hmacHex('pep', E)).run();
      ids = (await call(E, 'POST', '/event/day/moments', { moments: [mom('Guests', 1050), mom('Entry', 1108), mom('Dinner', 1125)] })).j.ids;
      band = (await call(E, 'POST', '/event/day/suppliers', { name: 'Trio', role: 'band', lang: 'en', phone: '+34600000001', call_times: [{ day: '2027-06-12', arrive_min: 930, ready_min: 1020 }] })).j;
      dj = (await call(E, 'POST', '/event/day/suppliers', { name: 'Putra', role: 'dj', lang: 'es' })).j;
      cam = (await call(E, 'POST', '/event/day/suppliers', { name: 'Cam', role: 'photographer', lang: 'en' })).j;
      co = (await call(E, 'POST', '/event/day/suppliers', { name: 'Aash', role: 'coordinator', lang: 'en' })).j;
      await call(E, 'PUT', `/event/day/moments/${ids[0]}/tasks`, { [band.id]: 'soft set' });
      await call(E, 'PUT', `/event/day/moments/${ids[1]}/tasks`, { [dj.id]: 'entry track' });
      await call(E, 'POST', '/event/day/cues', { moment_id: ids[1], song: 'Secret', trigger_key: 'start' });
      await call(E, 'POST', `/event/day/suppliers/${band.id}/shared`, {});
    });
    it('call times: saved, validated, shown to the supplier and the coordinator; omitted keeps them', async () => {
      const bad = (call_times: unknown) => call(E, 'PATCH', '/event/day/suppliers/' + dj.id, { call_times });
      for (const ct of [[{ day: '2027-06-12', arrive_min: 1000, ready_min: 900 }], [{ day: '2027-06-12', arrive_min: 1440 }], [{ day: '2027-06-20', arrive_min: 60 }],
        [{ day: '2027-06-12', arrive_min: 60 }, { day: '2027-06-12', ready_min: 90 }], [{ day: '2027-06-12' }]]) expect((await bad(ct)).status).toBe(400);
      expect((await bad([{ day: '2027-06-12', arrive_min: 960, ready_min: 1050 }])).status).toBe(200);
      await call(E, 'PATCH', '/event/day/suppliers/' + dj.id, { name: 'Putra' });
      const g = (await call(E, 'GET', '/event/day')).j;
      expect(g.suppliers.find((s: any) => s.id === dj.id).call_times).toEqual([{ day: '2027-06-12', arrive_min: 960, ready_min: 1050 }]);
      expect((await page(dj)).call_times).toEqual([{ day: '2027-06-12', arrive_min: 960, ready_min: 1050 }]);
      const p = await page(co);
      expect(p.arrivals.map((a: any) => [a.name, a.role, a.arrive_min])).toEqual([['Trio', 'band', 930], ['Putra', 'dj', 960]]);
      expect((await page(dj)).arrivals).toBeUndefined();
    });
    it('a call time on a day that no longer exists is hidden; moving the wedding date carries it', async () => {
      await env.DB.prepare("INSERT INTO call_times (supplier_id, event_id, off, arrive_min) VALUES (?, 'd6', -1, 600)").bind(band.id).run();
      expect((await page(band)).call_times.map((c: any) => c.day)).toEqual(['2027-06-12']);
      await env.DB.prepare("UPDATE events SET date='2027-06-13' WHERE id='d6'").run();
      expect((await page(band)).call_times.map((c: any) => c.day)).toEqual(['2027-06-12', '2027-06-13']); // -1 now lands on the items' day
      await env.DB.prepare("UPDATE events SET date='2027-06-12' WHERE id='d6'").run();
      await env.DB.prepare("DELETE FROM call_times WHERE off=-1").run();
    });
    it('handover: both sides see it, the outgoing page gets no songs, others see nothing', async () => {
      expect((await call(E, 'PATCH', '/event/day/moments/' + ids[1], { handover_from: 'nope' })).status).toBe(400);
      expect((await call(E, 'PATCH', '/event/day/moments/' + ids[1], { handover_from: band.id })).status).toBe(200);
      expect((await call(E, 'GET', '/event/day')).j.moments.find((m: any) => m.id === ids[1]).handover_from).toBe(band.id);
      expect(row(await page(dj), 'Entry')).toMatchObject({ task: true, from_name: 'Trio' });
      const b = await page(band);
      expect(row(b, 'Entry')).toMatchObject({ task: false, to_names: ['Putra'], note: null });
      expect(b.cues).toEqual([]);
      expect(row(await page(co), 'Entry')).toMatchObject({ from_name: 'Trio', to_names: ['Putra'] });
      expect(row(await page(cam), 'Entry')).toBeUndefined();
      expect(JSON.stringify(b)).not.toContain(dj.token);
    });
    it('running late messages the supplier handing over too', async () => {
      const r = await call(E, 'POST', '/event/day/shift', { moment_id: ids[1], mins: 10 });
      expect(decodeURIComponent(r.j.notify.find((n: any) => n.supplier_id === band.id).wa)).toContain('Entry (+10 min)');
      await call(E, 'POST', '/event/day/undo');
    });
    it('handover clears when the supplier joins the item, when nobody is left, on buffer and on delete', async () => {
      const h = async () => (await call(E, 'GET', '/event/day')).j.moments.find((m: any) => m.id === ids[1]).handover_from;
      await call(E, 'PUT', `/event/day/moments/${ids[1]}/tasks`, { [dj.id]: 'x', [band.id]: 'y' });
      expect(await h()).toBeNull();
      await call(E, 'PUT', `/event/day/moments/${ids[1]}/tasks`, { [dj.id]: 'x' });
      await call(E, 'PATCH', '/event/day/moments/' + ids[1], { handover_from: band.id });
      await call(E, 'PUT', `/event/day/moments/${ids[1]}/tasks`, {});
      expect(await h()).toBeNull();
      await call(E, 'PUT', `/event/day/moments/${ids[1]}/tasks`, { [dj.id]: 'x' });
      await call(E, 'PATCH', '/event/day/moments/' + ids[1], { handover_from: band.id });
      await call(E, 'PATCH', '/event/day/moments/' + ids[2], { handover_from: band.id, buffer: true });
      expect((await call(E, 'GET', '/event/day')).j.moments.find((m: any) => m.id === ids[2]).handover_from).toBeNull();
      await call(E, 'DELETE', '/event/day/suppliers/' + band.id);
      expect(await h()).toBeNull();
      expect((await env.DB.prepare('SELECT COUNT(*) n FROM call_times WHERE supplier_id=?').bind(band.id).first<{ n: number }>())!.n).toBe(0);
    });
  });

  describe('running late', () => {
    const C = 'CCCCCDDDDD22';
    let ids: string[], sup: any[];
    const sh = (moment_id: string, mins: number) => call(C, 'POST', '/event/day/shift', { moment_id, mins });
    const starts = async () => (await call(C, 'GET', '/event/day')).j.moments.map((m: any) => [m.title, m.start_min, m.planned_min]);
    beforeAll(async () => {
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES ('d3', 'A & B', '2027-06-12', 'a@x', ?, 'Gd3', 0, 1, 'full', 'Europe/London')").bind(await hmacHex('pep', C)).run();
      ids = (await call(C, 'POST', '/event/day/moments', { moments: [mom('Ceremony', 60), mom('Photos', 930), { ...mom('Dinner', 960), fixed: true }, mom('Cake', 1020), mom('Dance', 1080)] })).j.ids;
      sup = [];
      for (const [name, lang, phone, email] of [['Dj', 'es', '+34 600-000 000', 'dj@x.com'], ['Cat', 'en', null, null], ['Cam', 'en', '+44 7000 111111', null]] as const)
        sup.push((await call(C, 'POST', '/event/day/suppliers', { name, role: 'dj', lang, ...(phone && { phone }), ...(email && { email }) })).j);
      await call(C, 'PUT', `/event/day/moments/${ids[3]}/tasks`, { [sup[0].id]: 'x', [sup[1].id]: 'y' }); // Cake: Dj + Cat
      await call(C, 'PUT', `/event/day/moments/${ids[0]}/tasks`, { [sup[2].id]: 'z' }); // Ceremony: Cam, before the shift point
      for (const s of sup.slice(0, 2)) await call(C, 'POST', `/event/day/suppliers/${s.id}/shared`, {}); // Cam never shared
    });

    it('shift moves later moments, keeps planned, reports clash', async () => {
      const r = await sh(ids[1], 20);
      expect(r.status).toBe(200);
      expect(r.j.moved.sort()).toEqual([ids[1], ids[3], ids[4]].sort());
      expect(r.j.clashes).toEqual(['Dinner']);
      expect(await starts()).toEqual([['Ceremony', 60, 60], ['Photos', 950, 930], ['Dinner', 960, 960], ['Cake', 1040, 1020], ['Dance', 1100, 1080]]);
    });
    it('two shifts at once: each one lands whole or is refused, never half of each', async () => {
      const at = async (t: string) => (await starts()).find((m: any) => m[0] === t)[1]; // by title: the list is in time order
      const before = await at('Photos');
      const rs = await Promise.all([sh(ids[1], 10), sh(ids[1], 30)]);
      const ok = rs.filter(r => r.status === 200), mins = [10, 30].filter((_, i) => rs[i].status === 200);
      for (const r of rs.filter(r => r.status !== 200)) expect([r.status, r.j.error]).toEqual([409, 'plan_changed']);
      expect(ok.length).toBeGreaterThan(0);
      expect(await at('Photos')).toBe(before + mins.reduce((a, b) => a + b, 0));
      expect(await at('Cake') - await at('Photos')).toBe(90); // Cake keeps its distance: both moved by the same shifts
      // put the plan back for the tests below
      for (let i = 0; i < ok.length; i++) expect((await call(C, 'POST', '/event/day/undo', {})).status).toBe(i === 0 ? 200 : 409);
      if (ok.length === 2) await sh(ids[1], -mins[0]);
      expect(await at('Photos')).toBe(before);
    });
    it('an edit landing between a shift\'s read and its write is kept, and the shift moves nothing', async () => {
      const at = async (t: string) => (await starts()).find((m: any) => m[0] === t)[1];
      const cake = await at('Cake'), photos = await at('Photos'), real = env.DB;
      let hit = false; // the shift's own batch: the version check plus one statement per moved item (Photos, Cake, Dance)
      env.DB = { prepare: (q: string) => real.prepare(q), batch: async (st: any[]) => {
        if (st.length === 4 && !hit) { hit = true; await real.prepare("UPDATE moments SET start_min=start_min+7 WHERE title='Cake'").run(); }
        return real.batch(st);
      } } as any;
      const r = await sh(ids[1], 10).finally(() => { env.DB = real; });
      expect(hit).toBe(true);
      expect([r.status, r.j.error]).toEqual([409, 'plan_changed']);
      expect([await at('Photos'), await at('Cake')]).toEqual([photos, cake + 7]);
      await env.DB.prepare("UPDATE moments SET start_min=start_min-7 WHERE title='Cake'").run();
    });
    it('a retried shift (same tap id after a timeout) is refused, never applied twice', async () => {
      const at = async (t: string) => (await starts()).find((m: any) => m[0] === t)[1], photos = await at('Photos');
      const go = () => call(C, 'POST', '/event/day/shift', { moment_id: ids[1], mins: 15, req: 'tap-1' });
      expect((await go()).status).toBe(200);
      const again = await go();
      expect([again.status, again.j.error]).toEqual([409, 'already_shifted']);
      expect(await at('Photos')).toBe(photos + 15);
      expect((await call(C, 'POST', '/event/day/undo', {})).status).toBe(200);
      expect(await at('Photos')).toBe(photos);
    });
    it('shift notifies only shared suppliers on moved moments', async () => {
      const spy = vi.spyOn(console, 'log');
      const r = await sh(ids[1], 5);
      const logs = spy.mock.calls.map(c => String(c[0])).join('\n'); spy.mockRestore();
      expect(r.j.notify.map((n: any) => n.name).sort()).toEqual(['Cat', 'Dj']);
      const dj = r.j.notify.find((n: any) => n.name === 'Dj'), cat = r.j.notify.find((n: any) => n.name === 'Cat');
      expect(dj.emailed).toBe(true); expect(cat.emailed).toBe(false); expect(cat.wa).toBe('');
      expect(decodeURIComponent(dj.wa)).toContain('Cake');
      expect(decodeURIComponent(dj.wa)).toContain('(+5 min)'); // Spanish page, same numeric format
      expect(logs).toContain('dev_email'); expect(logs).toContain('http://app/s/' + sup[0].token);
      expect(logs).toContain('Cambio de horario');
    });
    it('wa link uses phone digits only', async () => {
      const r = await sh(ids[1], 5);
      expect(r.j.notify.find((n: any) => n.name === 'Dj').wa.startsWith('https://wa.me/34600000000?text=')).toBe(true);
    });
    it('shift refuses a move before midnight and changes nothing', async () => {
      const before = await starts();
      const r = await sh(ids[0], -120);
      expect(r.status).toBe(400); expect(r.j.error).toBe('too_early'); expect(r.j.message).toBe('That would move an item before midnight.');
      expect(await starts()).toEqual(before);
    });
    it('shift validates mins and needs a real moment', async () => {
      expect((await sh(ids[1], 0)).status).toBe(400);
      expect((await sh(ids[1], 241)).status).toBe(400);
      expect((await sh('nope', 5)).status).toBe(404);
    });
    it('undo restores and is single use', async () => {
      const spy = vi.spyOn(console, 'log');
      const r = await call(C, 'POST', '/event/day/undo');
      const logs = spy.mock.calls.map(c => String(c[0])).join('\n'); spy.mockRestore();
      expect(r.status).toBe(200); expect(r.j.moved.length).toBe(3);
      expect(decodeURIComponent(r.j.notify.find((n: any) => n.name === 'Dj').wa)).toContain('(-5 min)');
      expect(logs).toContain('dev_email');
      expect(await starts()).toEqual([['Ceremony', 60, 60], ['Photos', 955, 930], ['Dinner', 960, 960], ['Cake', 1045, 1020], ['Dance', 1105, 1080]]);
      const again = await call(C, 'POST', '/event/day/undo');
      expect(again.status).toBe(409); expect(again.j.error).toBe('nothing_to_undo');
    });
    it('shift refuses a move past the next day and changes nothing', async () => {
      const before = await starts();
      const late = (await call(C, 'POST', '/event/day/moments', { ...mom('Late', 2870), fixed: false })).j.ids[0];
      const r = await sh(late, 20);
      expect(r.status).toBe(400); expect(r.j.error).toBe('too_late'); expect(r.j.message).toBe('That would move an item too far into the next day.');
      expect((await starts()).find((x: any) => x[0] === 'Late')).toEqual(['Late', 2870, 2870]);
      await call(C, 'DELETE', `/event/day/moments/${late}`);
      expect(await starts()).toEqual(before);
    });
    it('shift needs the Full plan', async () => {
      const m = (await call(A, 'GET', '/event/day')).j.moments[0].id;
      await env.DB.prepare("UPDATE events SET plan='photos' WHERE id='d1'").run();
      const r = await call(A, 'POST', '/event/day/shift', { moment_id: m, mins: 10 });
      await env.DB.prepare("UPDATE events SET plan='full' WHERE id='d1'").run();
      expect(r.status).toBe(402); expect(r.j.error).toBe('needs_full');
    });
    it('sharing with email sends the supplier-language email', async () => {
      const spy = vi.spyOn(console, 'log');
      const r = await call(C, 'POST', `/event/day/suppliers/${sup[0].id}/shared`, { email: true });
      const logs = spy.mock.calls.map(c => String(c[0])).join('\n'); spy.mockRestore();
      expect(r.status).toBe(200);
      expect(logs).toContain('Tu plan para A & B');
      expect(logs).toContain('"reply_to":"a@x"'); // a supplier's reply reaches the couple, not support
    });
    it('supplier email cap is per day: over the cap skips email, keeps wa', async () => {
      const w = Math.floor(Date.now() / 1000); const win = w - (w % 86400);
      await env.DB.prepare("INSERT OR REPLACE INTO rl (key, window_start, count) VALUES ('semail:d3', ?, 150)").bind(win).run();
      const r = await call(C, 'POST', `/event/day/suppliers/${sup[0].id}/shared`, { email: true });
      await env.DB.prepare("DELETE FROM rl WHERE key='semail:d3'").run();
      expect(r.status).toBe(200); expect(r.j.emailed).toBe(false); expect(r.j.wa.startsWith('https://wa.me/34600000000?text=')).toBe(true);
    });
    it('names with $& are not mangled in messages', async () => {
      await env.DB.prepare("UPDATE events SET names='A $& B' WHERE id='d3'").run();
      const r = await call(C, 'POST', `/event/day/suppliers/${sup[0].id}/shared`, { email: true });
      await env.DB.prepare("UPDATE events SET names='A & B' WHERE id='d3'").run();
      expect(decodeURIComponent(r.j.wa)).toContain('A $& B');
    });
    it('a shift that moves nothing keeps the previous undo; an edit then clears it', async () => {
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES ('d4', 'A & B', '2027-06-12', 'a@x', ?, 'Gd4', 0, 1, 'full', 'UTC')").bind(await hmacHex('pep', 'DDDDDEEEEE22')).run();
      const D = 'DDDDDEEEEE22';
      const ids4 = (await call(D, 'POST', '/event/day/moments', { moments: [mom('A', 600), { ...mom('F', 700), fixed: true }] })).j.ids;
      expect((await call(D, 'POST', '/event/day/shift', { moment_id: ids4[0], mins: 10 })).j.moved).toEqual([ids4[0]]);
      const none = await call(D, 'POST', '/event/day/shift', { moment_id: ids4[1], mins: 10 });
      expect(none.status).toBe(409); expect(none.j.error).toBe('nothing_moved');
      expect((await call(D, 'GET', '/event/day')).j.can_undo).toBe(true);
      await call(D, 'PATCH', `/event/day/moments/${ids4[0]}`, { title: 'A2' });
      const u = await call(D, 'POST', '/event/day/undo');
      expect(u.status).toBe(409); expect(u.j.error).toBe('nothing_to_undo');
    });
    it('a shift on a wedding that has already happened says so instead of a silent 200', async () => {
      await env.DB.prepare("UPDATE moments SET day='2020-01-01' WHERE event_id='d4'").run();
      const a = (await env.DB.prepare("SELECT id FROM moments WHERE event_id='d4' AND fixed=0").first<{ id: string }>())!.id;
      const r = await call('DDDDDEEEEE22', 'POST', '/event/day/shift', { moment_id: a, mins: 10 });
      expect(r.status).toBe(409); expect(r.j.error).toBe('nothing_moved');
    });
  });
  it('deletion removes day plan rows and kills links', async () => {
    const { runCron } = await import('../src/worker/cron');
    const DB = env.DB;
    await DB.batch([
      DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, venue, coord_name, coord_phone, undo_json) VALUES ('gone', 'X & Y', '2020-01-01', 'x@x', 'hgone', 'Ggone', 0, 'Barn', 'Sam', '555', '{}')"),
      DB.prepare("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title) VALUES ('gm1', 'gone', '2020-01-01', 600, 600, 30, 'Cake')"),
      DB.prepare("INSERT INTO suppliers (id, event_id, name, role, lang, token, created_at) VALUES ('gs1', 'gone', 'Dj', 'dj', 'en', 'GONETOKEN', 0)"),
      DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES ('gm1', 'gs1', 'x')"),
      DB.prepare("INSERT INTO cues (id, event_id, moment_id, song) VALUES ('gc1','gone','gm1','x')"),
      DB.prepare("INSERT INTO shots (id, event_id) VALUES ('gsh1','gone')"),
    ]);
    const fx = noRates();
    try { await runCron({ ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env); } finally { fx.mockRestore(); }
    const n = async (t: string) => (await DB.prepare(`SELECT COUNT(*) n FROM ${t} WHERE ${t === 'tasks' ? "moment_id='gm1'" : "event_id='gone'"}`).first<{ n: number }>())!.n;
    expect([await n('moments'), await n('suppliers'), await n('tasks'), await n('cues'), await n('shots')]).toEqual([0, 0, 0, 0, 0]);
    expect(await DB.prepare("SELECT deleted_at, venue, coord_name, coord_phone, undo_json FROM events WHERE id='gone'").first()).toMatchObject({ venue: null, coord_name: null, coord_phone: null, undo_json: null });
    expect((await pub('GONETOKEN')).status).toBe(404);
  });
  it("clear timeline removes only the caller's moments and their tasks, and keeps suppliers", async () => {
    const DB = env.DB, code = 'CLEARCODE234', other = 'KEEPCODE2345';
    for (const [id, c] of [['c1', code], ['c2', other]])
      await DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES (?, 'C & D', '2027-06-12', 'c@x', ?, ?, 0, 1)").bind(id, await hmacHex('pep', c), 'G' + id).run();
    await call(other, 'POST', '/event/day/moments', { moments: [mom('Stays', 600)] });
    const ids = (await call(code, 'POST', '/event/day/moments', { moments: [mom('Gone 1', 600), mom('Gone 2', 700)] })).j.ids;
    const s = (await call(code, 'POST', '/event/day/suppliers', { name: 'Tmp', role: 'dj', lang: 'en' })).j;
    await call(code, 'PUT', `/event/day/moments/${ids[0]}/tasks`, { [s.id]: 'x' });
    await DB.prepare("UPDATE events SET undo_json='{}' WHERE id='c1'").run();
    expect((await call('WRONGCODE234', 'DELETE', '/event/day/moments')).status).toBe(401);
    const r = await call(code, 'DELETE', '/event/day/moments');
    expect(r.status).toBe(200); expect(r.j).toEqual({ ok: true, deleted: 2 });
    const g = (await call(code, 'GET', '/event/day')).j;
    expect([g.moments, g.tasks, g.can_undo, g.suppliers.length]).toEqual([[], [], false, 1]);
    expect((await call(other, 'GET', '/event/day')).j.moments.map((m: any) => m.title)).toEqual(['Stays']);
  });
  it("delete all suppliers removes only the caller's suppliers, their tasks and call times, and keeps moments and budget lines", async () => {
    const DB = env.DB, code = 'WIPESUPS2345', other = 'KEEPSUPS2345';
    for (const [id, c] of [['w1', code], ['w2', other]])
      await DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES (?, 'W & X', '2027-06-12', 'w@x', ?, ?, 0, 1)").bind(id, await hmacHex('pep', c), 'G' + id).run();
    const keep = (await call(other, 'POST', '/event/day/suppliers', { name: 'Stays', role: 'dj', lang: 'en' })).j;
    const m = (await call(code, 'POST', '/event/day/moments', { moments: [mom('Dinner', 1140)] })).j.ids[0];
    const a = (await call(code, 'POST', '/event/day/suppliers', { name: 'A', role: 'dj', lang: 'en' })).j;
    await call(code, 'POST', '/event/day/suppliers', { name: 'B', role: 'florist', lang: 'en' });
    await call(code, 'PUT', `/event/day/moments/${m}/tasks`, { [a.id]: 'play' });
    await call(code, 'PATCH', `/event/day/moments/${m}`, { handover_from: a.id });
    await DB.prepare("INSERT INTO call_times (supplier_id, event_id, off, arrive_min) VALUES (?, 'w1', 0, 900)").bind(a.id).run();
    await DB.prepare("UPDATE events SET call_draft_json='{}', call_draft_at=1 WHERE id='w1'").run();
    expect((await call('WRONGCODE234', 'DELETE', '/event/day/suppliers')).status).toBe(401);
    const r = await call(code, 'DELETE', '/event/day/suppliers');
    expect(r.status).toBe(200); expect(r.j).toEqual({ ok: true, deleted: 2 });
    const g = (await call(code, 'GET', '/event/day')).j;
    expect([g.suppliers, g.tasks, g.moments.length, g.moments[0].handover_from ?? null]).toEqual([[], [], 1, null]);
    expect((await DB.prepare("SELECT COUNT(*) n FROM call_times WHERE supplier_id=?").bind(a.id).first<{ n: number }>())!.n).toBe(0);
    const lines = (await call(code, 'GET', '/event/budget')).j.lines;
    expect(lines.length).toBe(2); expect(lines.every((l: any) => !l.supplier_id)).toBe(true);
    expect((await DB.prepare("SELECT call_draft_json FROM events WHERE id='w1'").first<{ call_draft_json: string | null }>())!.call_draft_json).toBeNull();
    expect((await call(other, 'GET', '/event/day')).j.suppliers.map((s: any) => s.id)).toEqual([keep.id]);
    expect((await call(other, 'GET', '/event/budget')).j.lines.map((l: any) => l.supplier_id)).toEqual([keep.id]);
  });
});

describe('named plans', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const A = 'PLANSCODE234';
  const call = async (method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + A, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan) VALUES ('n1', 'A & B', '2027-06-12', 'a@x', ?, 'GN1', ?, NULL, 'full')").bind(await hmacHex('pep', A), Math.floor(Date.now() / 1000)).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('names a plan, sets a playlist, follows a date change and guards removal', async () => {
    expect((await call('PUT', '/event/day/days/-1', { name: '  Mehendi ', playlist: 'https://open.spotify.com/playlist/x' })).status).toBe(200);
    expect((await call('PUT', '/event/day/days/0', { name: 'Shaadi' })).status).toBe(200);
    expect((await call('PUT', '/event/day/days/8', { name: 'Late' })).status).toBe(400);
    expect((await call('PUT', '/event/day/days/1', { playlist: 'javascript:alert(1)' })).status).toBe(400);
    let d = (await call('GET', '/event/day')).j.days;
    expect(d).toEqual([{ off: -1, day: '2027-06-11', name: 'Mehendi', playlist: 'https://open.spotify.com/playlist/x' }, { off: 0, day: '2027-06-12', name: 'Shaadi', playlist: null }]);
    await call('POST', '/event/day/moments', { day: '2027-06-11', start_min: 1080, len_min: 60, title: 'Mehendi' });
    expect((await call('DELETE', '/event/day/days/-1')).status).toBe(409);
    expect((await call('PATCH', '/event', { date: '2027-06-13' })).status).toBe(200);
    d = (await call('GET', '/event/day')).j;
    expect(d.days.map((x: any) => x.day)).toEqual(['2027-06-12', '2027-06-13']);
    expect(d.moments[0].day).toBe('2027-06-12');
    expect((await call('PUT', '/event/day/days/0', { name: '' })).status).toBe(200); // no name, no playlist: row gone
    expect((await call('GET', '/event/day')).j.days).toHaveLength(1);
  });

  it('deletes a whole plan by day: items, tasks, songs and playlist go, photos stay, undo cleared', async () => {
    const DB = env.DB, date = (await DB.prepare("SELECT date FROM events WHERE id='n1'").first<{ date: string }>())!.date;
    await call('PUT', '/event/day/days/-2', { name: 'Haldi', playlist: 'https://open.spotify.com/playlist/h' });
    const ids = (await call('POST', '/event/day/moments', { moments: [
      { day: '2027-06-11', start_min: 600, len_min: 30, title: 'Haldi' }, { day: date, start_min: 900, len_min: 30, title: 'Vows' }] })).j.ids;
    const s = (await call('POST', '/event/day/suppliers', { name: 'Dj', role: 'dj', lang: 'en' })).j;
    await call('PUT', `/event/day/moments/${ids[0]}/tasks`, { [s.id]: 'x' });
    await call('POST', '/event/day/cues', { moment_id: ids[0], song: 'Song', trigger_key: 'start' });
    const shot = (await call('POST', '/event/day/shots', { moment_id: ids[0], text: 'Turmeric', people: '' })).j;
    await DB.prepare("UPDATE events SET undo_json='{}' WHERE id='n1'").run();
    expect((await call('DELETE', '/event/day/plan/nope')).status).toBe(404);
    const r = await call('DELETE', '/event/day/plan/2027-06-11');
    expect(r.status).toBe(200); expect(r.j.deleted).toBe(1);
    const g = (await call('GET', '/event/day')).j;
    expect(g.moments.map((m: any) => m.title)).toEqual(['Mehendi', 'Vows']); // other days untouched
    expect([g.tasks, g.cues, g.can_undo]).toEqual([[], [], false]);
    expect(g.days.map((d: any) => d.day)).not.toContain('2027-06-11');
    expect(g.shots.map((x: any) => x.moment_id)).toEqual([null]); expect(shot.ids).toHaveLength(1);
    // a day far outside -14..+7 of the wedding date can still go
    await call('POST', '/event/day/moments', { day: '2027-01-01', start_min: 600, len_min: 30, title: 'Far' });
    expect((await call('DELETE', '/event/day/plan/2027-01-01')).j.deleted).toBe(1);
  });
});

describe('mood board', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env, spy: ReturnType<typeof vi.spyOn>;
  const A = 'MOODSCODE234', jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const req = (method: string, path: string, body?: BodyInit, json_ = true) => new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + A, ...(json_ && { 'content-type': 'application/json' }) }, body });
  const call = async (r: Request) => {
    const res = await handleApi(r, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: res.status, j: (await res.json()) as any };
  };
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan) VALUES ('mb1', 'A & B', '2027-06-12', 'a@x', ?, 'GMB1', 0, 1, 'full')").bind(await hmacHex('pep', A)).run();
    await env.DB.prepare("INSERT INTO suppliers (id, event_id, name, role, lang, token, created_at) VALUES ('ph', 'mb1', 'Putu', 'photographer', 'en', 'PHTTKNPHTTKN2345678A', 0), ('dj', 'mb1', 'Komang', 'dj', 'en', 'DJTKNDJTKNXX2345678A', 0)").run();
    const real = globalThis.fetch;
    spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (i: any, init?: any) => new Request(i, init).url.includes('.r2.cloudflarestorage.com') ? new Response(null, { status: 200 }) : real(i, init));
  }, 60_000);
  afterAll(() => { spy?.mockRestore(); return proxy?.dispose(); });

  it('uploads photos, shows them to the photographer only, and deletes them', async () => {
    expect((await call(req('POST', '/event/day/mood', new Uint8Array([1, 2, 3, 4]), false))).status).toBe(415);
    const { j } = await call(req('POST', '/event/day/mood', jpg, false));
    expect((await call(req('PATCH', '/event/day/mood/' + j.id, JSON.stringify({ caption: 'This pose at the beach' })))).status).toBe(200);
    expect((await call(req('PUT', '/event/day/mood-link', JSON.stringify({ link: 'https://pin.it/abc' })))).status).toBe(200);
    const ph = (await call(new Request('http://x/api/s/PHTTKNPHTTKN2345678A'))).j;
    expect(ph.mood).toHaveLength(1); expect(ph.mood[0].caption).toBe('This pose at the beach'); expect(ph.mood[0].url).toContain('X-Amz-Signature');
    expect(ph.mood_link).toBe('https://pin.it/abc');
    expect((await call(new Request('http://x/api/s/DJTKNDJTKNXX2345678A'))).j.mood).toBeUndefined();
    expect((await call(req('DELETE', '/event/day/mood/' + j.id))).status).toBe(200);
    expect((await call(req('GET', '/event/day'))).j.mood).toEqual([]);
    expect((await env.DB.prepare("SELECT bytes_reserved b FROM events WHERE id='mb1'").first<{ b: number }>())!.b).toBe(0);
  });
});

// audit 2026-11-25: big shifts, time zone, real dates, the shift limit, plan call times, mood double delete, buffer rules, undo of a delete
describe('day plan edges', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const Z = 'ZZZZZAAAAA22', N = 'NNNNNTTTTT22';
  const call = async (code: string, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + code, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const one = <T = any>(sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).first<T>();
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', RESEND_API_KEY: '' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ins = "INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, tz) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0, 1, 'full', ?)";
    await env.DB.prepare(ins).bind('z1', await hmacHex('pep', Z), 'GZ1', 'Asia/Makassar').run();
    await env.DB.prepare(ins).bind('z2', await hmacHex('pep', N), 'GZ2', null).run();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  }, 60_000);
  afterAll(() => { vi.restoreAllMocks(); return proxy?.dispose(); });

  it('a shift that moves 60 items, all on one shared supplier, runs and tells them once', async () => {
    const ids = (await call(Z, 'POST', '/event/day/moments', { moments: Array.from({ length: 60 }, (_, i) => ({ day: '2027-06-12', start_min: 600 + i * 10, len_min: 10, title: 'Item ' + i })) })).j.ids as string[];
    const s = (await call(Z, 'POST', '/event/day/suppliers', { name: 'Cam', role: 'photographer', lang: 'en', phone: '+44 7000 111111' })).j;
    for (const id of ids) await env.DB.prepare('INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?,?,?)').bind(id, s.id, '').run();
    await call(Z, 'POST', `/event/day/suppliers/${s.id}/shared`, {});
    const dry = await call(Z, 'POST', '/event/day/shift', { moment_id: ids[0], mins: 5, dry: true });
    expect(dry.status).toBe(200); expect(dry.j.preview.moves).toHaveLength(60);
    const r = await call(Z, 'POST', '/event/day/shift', { moment_id: ids[0], mins: 5 });
    expect(r.status).toBe(200); expect(r.j.moved).toHaveLength(60); expect(r.j.notify).toHaveLength(1);
    expect((await call(Z, 'POST', '/event/day/undo', {})).status).toBe(200);
    await call(Z, 'DELETE', '/event/day/moments');
    await call(Z, 'DELETE', '/event/day/suppliers');
  });

  it('a shift needs the venue time zone', async () => {
    const [id] = (await call(N, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 600, len_min: 30, title: 'Lunch' })).j.ids;
    const r = await call(N, 'POST', '/event/day/shift', { moment_id: id, mins: 10 });
    expect([r.status, r.j.error]).toEqual([400, 'needs_tz']);
  });

  it('a day that is not on the calendar is refused', async () => {
    expect((await call(Z, 'POST', '/event/day/moments', { day: '2027-02-31', start_min: 600, len_min: 30, title: 'X' })).j.error).toBe('day');
    expect((await call(Z, 'POST', '/event/day/moments', { day: '2027-02-28', start_min: 600, len_min: 30, title: 'X' })).status).toBe(200);
    await call(Z, 'DELETE', '/event/day/moments');
  });

  it('refused shifts never use up the hourly limit', async () => {
    const [a, f] = (await call(Z, 'POST', '/event/day/moments', { moments: [{ day: '2027-06-12', start_min: 600, len_min: 30, title: 'A' }, { day: '2027-06-12', start_min: 700, len_min: 30, title: 'F', fixed: true }] })).j.ids;
    for (let i = 0; i < 31; i++) expect((await call(Z, 'POST', '/event/day/shift', { moment_id: f, mins: 10 })).j.error).toBe('nothing_moved');
    expect((await call(Z, 'POST', '/event/day/shift', { moment_id: a, mins: 10 })).status).toBe(200);
    await call(Z, 'DELETE', '/event/day/moments');
  });

  it('deleting a named plan takes its call times, so re-adding it starts clean', async () => {
    await call(Z, 'PUT', '/event/day/days/-1', { name: 'Welcome' });
    const s = (await call(Z, 'POST', '/event/day/suppliers', { name: 'Dj', role: 'dj', lang: 'en', call_times: [{ day: '2027-06-11', arrive_min: 1000 }] })).j;
    expect((await call(Z, 'DELETE', '/event/day/days/-1')).status).toBe(200);
    expect(await one('SELECT 1 FROM call_times WHERE supplier_id=?', s.id)).toBeNull();
    await call(Z, 'PUT', '/event/day/days/-1', { name: 'Welcome' });
    expect((await call(Z, 'GET', '/event/day')).j.suppliers.find((x: any) => x.id === s.id).call_times).toEqual([]);
    await call(Z, 'DELETE', '/event/day/suppliers');
  });

  it('two deletes of one mood photo give its space back once', async () => {
    await env.DB.batch([env.DB.prepare("UPDATE events SET bytes_reserved=100 WHERE id='z1'"), env.DB.prepare("INSERT INTO mood (id, event_id, r2_key, content_type, size, created_at) VALUES ('md1', 'z1', 'events/z1/md1.mood.jpg', 'image/jpeg', 5, 1)")]);
    const rs = await Promise.all([call(Z, 'DELETE', '/event/day/mood/md1'), call(Z, 'DELETE', '/event/day/mood/md1')]);
    expect(rs.map(r => r.status).sort()).toEqual([200, 404]);
    expect((await one<{ b: number }>("SELECT bytes_reserved b FROM events WHERE id='z1'"))!.b).toBe(95);
  });

  it('only a buffer may be 0 minutes, judged on the saved item', async () => {
    const [b] = (await call(Z, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 600, len_min: 15, title: 'Spare', buffer: true })).j.ids;
    expect((await call(Z, 'PATCH', `/event/day/moments/${b}`, { len_min: 0 })).status).toBe(200); // a used-up buffer
    expect((await call(Z, 'PATCH', `/event/day/moments/${b}`, { buffer: false })).j.error).toBe('len_min'); // a normal item can't be 0
    const [n] = (await call(Z, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 700, len_min: 15, title: 'Toast' })).j.ids;
    expect((await call(Z, 'PATCH', `/event/day/moments/${n}`, { len_min: 0 })).j.error).toBe('len_min');
    await call(Z, 'DELETE', '/event/day/moments');
  });

  it('re-creating a deleted item (undo) keeps buffer, guest flag and its original plan time', async () => {
    const r = await call(Z, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 620, planned_min: 600, len_min: 0, title: 'Spare', buffer: true, guest: true });
    expect(r.status).toBe(200);
    const m = (await call(Z, 'GET', '/event/day')).j.moments.find((x: any) => x.id === r.j.ids[0]);
    expect([m.buffer, m.guest, m.planned_min, m.start_min, m.len_min]).toEqual([1, 1, 600, 620, 0]);
  });
});
