import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, ALPHA, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';

const tok = (n: number) => ALPHA[n % ALPHA.length].repeat(20);
const T = { dj: tok(0), ph: tok(1), cat: tok(2), dj2: tok(3), other: tok(4) };

describe('supplier ticks', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    for (const [id, code, plan] of [['e1', 'TICKCODE2345', 'full'], ['e2', 'TICKCODE5678', 'full'], ['e3', 'TICKCODE8923', 'photos']])
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0, 1, ?)").bind(id, await hmacHex('pep', code), 'G' + id, plan).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const A = 'TICKCODE2345';
  const call = async (code: string, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + code, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const post = async (token: string, body: unknown) => {
    const req = new Request(`http://x/api/s/${token}/done`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const row = (t: string, id: string) => env.DB.prepare(`SELECT * FROM ${t} WHERE id=?`).bind(id).first<any>();
  const run = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).run();
  beforeEach(async () => {
    await env.DB.batch(['cues', 'shots', 'moments', 'tasks', 'suppliers', 'rl'].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
    await run("UPDATE events SET undo_json=NULL");
    for (const [id, ev, name, role, token] of [['sdj', 'e1', 'DJ', 'dj', T.dj], ['sph', 'e1', 'Pho', 'photographer', T.ph], ['scat', 'e1', 'Cat', 'caterer', T.cat], ['sdj2', 'e1', 'DJ2', 'dj', T.dj2], ['sot', 'e2', 'Oth', 'dj', T.other], ['s3', 'e3', 'P', 'dj', tok(5)]])
      await run("INSERT INTO suppliers (id, event_id, name, role, lang, token, created_at) VALUES (?,?,?,?, 'en', ?, 0)", id, ev, name, role, token);
    await run("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title) VALUES ('m1','e1','2027-06-12',600,600,30,'Cer'), ('m2','e2','2027-06-12',600,600,30,'Oth')");
    await run("INSERT INTO cues (id, event_id, moment_id, song) VALUES ('c1','e1','m1','S'), ('c2','e2','m2','S')");
    await run("INSERT INTO shots (id, event_id, preset_key) VALUES ('h1','e1','rings'), ('h2','e2','rings')");
    await run("INSERT INTO tasks (moment_id, supplier_id, note) VALUES ('m1','sdj','n1'), ('m1','sdj2','n2')");
  });
  const nf = { status: 404 };

  it('dj ticks a cue; second tick is idempotent', async () => {
    const r = await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    expect(r.status).toBe(200); expect(typeof r.j.done_at).toBe('number');
    expect(await row('cues', 'c1')).toMatchObject({ done_at: r.j.done_at, done_by: 'sdj' });
    await new Promise(r => setTimeout(r, 1100));
    expect((await post(T.dj, { kind: 'cue', id: 'c1', done: true })).j.done_at).toBe(r.j.done_at);
  });
  it('untick clears; untick again is ok', async () => {
    await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    expect((await post(T.dj, { kind: 'cue', id: 'c1', done: false })).j).toEqual({ done_at: null });
    expect(await row('cues', 'c1')).toMatchObject({ done_at: null, done_by: null });
    expect((await post(T.dj, { kind: 'cue', id: 'c1', done: false })).j).toEqual({ done_at: null });
  });
  it('wrong role is 404', async () => {
    for (const [t, k, id] of [[T.cat, 'cue', 'c1'], [T.ph, 'cue', 'c1'], [T.dj, 'shot', 'h1']]) {
      const r = await post(t, { kind: k, id, done: true });
      expect(r.status).toBe(404); expect(r.j.error).toBe('not_found');
    }
  });
  it("another event's ids are 404", async () => {
    await run("INSERT INTO tasks (moment_id, supplier_id) VALUES ('m2','sdj')");
    for (const [t, k, id] of [[T.dj, 'cue', 'c2'], [T.ph, 'shot', 'h2'], [T.dj, 'task', 'm2']]) expect((await post(t, { kind: k, id, done: true })).j.error).toBe('not_found');
  });
  it('task tick', async () => {
    await run("INSERT INTO tasks (moment_id, supplier_id) VALUES ('m2','sdj')");
    const r = await post(T.dj, { kind: 'task', id: 'm1', done: true });
    expect(r.status).toBe(200); expect(typeof r.j.done_at).toBe('number');
    expect((await post(T.ph, { kind: 'task', id: 'm1', done: true })).status).toBe(404);
    expect((await post(T.dj, { kind: 'task', id: 'm1', done: false })).j).toEqual({ done_at: null });
    await run("INSERT INTO tasks (moment_id, supplier_id) VALUES ('m2','sph')");
    expect((await post(T.ph, { kind: 'task', id: 'm2', done: true })).status).toBe(404);
  });
  it('unticking a missing row is 404', async () => {
    expect((await post(T.dj, { kind: 'cue', id: 'nope', done: false })).j.error).toBe('not_found');
  });
  it('bad body is 404 not 500', async () => {
    for (const b of [null, { kind: 'x', id: 'c1', done: true }, { kind: 'cue', id: 5, done: true }, { kind: 'cue', id: 'c1', done: 'yes' }]) {
      const r = await post(T.dj, b); expect(r.status).toBe(404); expect(r.j.error).toBe('not_found');
    }
  });
  it('bad token: link_replaced, no rl row for malformed', async () => {
    const r = await post('short', { kind: 'cue', id: 'c1', done: true });
    expect(r.status).toBe(404); expect(r.j.error).toBe('link_replaced');
    expect((await env.DB.prepare('SELECT COUNT(*) n FROM rl').first<any>()).n).toBe(0);
    expect((await post(tok(9), { kind: 'cue', id: 'c1', done: true })).j.error).toBe('link_replaced');
  });
  it('non-Full event is 402', async () => {
    const r = await post(tok(5), { kind: 'cue', id: 'c1', done: true });
    expect(r.status).toBe(402); expect(r.j.error).toBe('needs_full');
  });
  it('role change keeps done_by, blocks new ticks', async () => {
    await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    await run("UPDATE suppliers SET role='caterer' WHERE id='sdj'");
    expect((await row('cues', 'c1')).done_by).toBe('sdj');
    const r = await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    expect([r.status, r.j.error]).toEqual([404, 'not_found']);
    expect((await post(T.dj, { kind: 'cue', id: 'c1', done: false })).status).toBe(404);
    expect((await row('cues', 'c1')).done_by).toBe('sdj');
  });
  it('tick does not clear undo_json', async () => {
    await run("UPDATE events SET undo_json='x' WHERE id='e1'");
    await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    expect((await env.DB.prepare("SELECT undo_json u FROM events WHERE id='e1'").first<any>()).u).toBe('x');
  });
  it('supplier GET payload', async () => {
    await post(T.dj, { kind: 'task', id: 'm1', done: true });
    await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    const req = (t: string) => handleApi(new Request(`http://x/api/s/${t}`), env).then(r => r.json()) as Promise<any>;
    const j = await req(T.dj);
    expect(j.moments).toHaveLength(1);
    expect(j.moments[0]).toMatchObject({ id: 'm1', task: true, note: 'n1' }); expect(typeof j.moments[0].done_at).toBe('number');
    expect(JSON.stringify(j)).not.toContain('n2');
    expect(j.cues[0]).toMatchObject({ id: 'c1' }); expect(typeof j.cues[0].done_at).toBe('number'); expect(j.cues[0]).not.toHaveProperty('done_by');
    const p = await req(T.ph);
    expect(p.shots[0]).toMatchObject({ id: 'h1', done_at: null }); expect(p.moments).toEqual([]);
    await run("INSERT INTO shots (id, event_id, moment_id) VALUES ('h3','e1','m1')");
    const p2 = await req(T.ph);
    expect(p2.moments[0]).toMatchObject({ id: 'm1', task: false, done_at: null });
  });
  it('couple GET payload', async () => {
    await post(T.dj, { kind: 'task', id: 'm1', done: true });
    await post(T.dj, { kind: 'cue', id: 'c1', done: true });
    await post(T.ph, { kind: 'shot', id: 'h1', done: true });
    const j = (await call(A, 'GET', '/event/day')).j;
    expect(j.tasks.find((t: any) => t.supplier_id === 'sdj' && t.moment_id === 'm1').done_at).toEqual(expect.any(Number));
    expect(j.tasks.find((t: any) => t.supplier_id === 'sdj2').done_at).toBeNull();
    expect(j.cues[0]).toMatchObject({ done_by: 'sdj' }); expect(j.cues[0].done_at).toEqual(expect.any(Number));
    expect(j.shots[0]).toMatchObject({ done_by: 'sph' });
  });
  it('PUT tasks keeps done_at on note edit, deletes omitted', async () => {
    await post(T.dj, { kind: 'task', id: 'm1', done: true });
    const at = (await post(T.dj, { kind: 'task', id: 'm1', done: true })).j.done_at;
    expect((await call(A, 'PUT', '/event/day/moments/m1/tasks', { sdj: 'new', bogus: 'x' })).status).toBe(200);
    expect(await env.DB.prepare("SELECT supplier_id, note, done_at FROM tasks WHERE moment_id='m1'").all().then(r => r.results)).toEqual([{ supplier_id: 'sdj', note: 'new', done_at: at }]);
    await call(A, 'PUT', '/event/day/moments/m1/tasks', {});
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM tasks WHERE moment_id='m1'").first<any>()).n).toBe(0);
  });
});
