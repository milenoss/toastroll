import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { SHOT_KEYS } from '../src/app/supplierText';

describe('music cues and shot list', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    for (const [id, code] of [['ms1', 'MUSICCODE234'], ['ms2', 'SHOTSCODE234']])
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0, 1)").bind(id, await hmacHex('pep', code), 'G' + id).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const A = 'MUSICCODE234', B = 'SHOTSCODE234';
  const call = async (code: string, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + code, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  let m1: string, m2: string;
  beforeEach(async () => {
    await env.DB.batch([env.DB.prepare('DELETE FROM cues'), env.DB.prepare('DELETE FROM shots'), env.DB.prepare('DELETE FROM moments')]);
    const mk = async (code: string) => (await call(code, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 600, len_min: 30, title: 'Ceremony' })).j.ids[0] as string;
    m1 = await mk(A); m2 = await mk(B);
  });
  const get = async (code = A) => (await call(code, 'GET', '/event/day')).j;
  const fill = (n: number, table: 'cues' | 'shots', ev: string, moment: string) => env.DB.batch(Array.from({ length: n }, (_, i) => table === 'cues'
    ? env.DB.prepare("INSERT INTO cues (id, event_id, moment_id, song) VALUES (?,?,?,'S')").bind(`${ev}c${i}`, ev, moment)
    : env.DB.prepare('INSERT INTO shots (id, event_id, preset_key) VALUES (?,?,?)').bind(`${ev}s${i}`, ev, 'rings')));

  it('cues and shots tables exist', async () => {
    await env.DB.prepare("INSERT INTO cues (id, event_id, moment_id, song) VALUES ('c', 'ms1', 'm', 'S')").run();
    await env.DB.prepare("INSERT INTO shots (id, event_id) VALUES ('s', 'ms1')").run();
    expect(await env.DB.prepare("SELECT must, moment_id FROM shots WHERE id='s'").first()).toEqual({ must: 0, moment_id: null });
    await env.DB.batch([env.DB.prepare("DELETE FROM cues"), env.DB.prepare("DELETE FROM shots")]);
  });
  it('every language has every preset', async () => {
    const { LABELS, CUE_KEYS, SHOT_KEYS } = await import('../src/app/supplierText');
    for (const L of Object.values(LABELS)) {
      for (const k of CUE_KEYS) expect(L.cue[k]).toBeTruthy();
      for (const k of SHOT_KEYS) expect(L.shot[k]).toBeTruthy();
      expect(L.signal).toContain('{name}');
    }
    expect(LABELS.en.cue.kiss).toBe('After the kiss'); expect(LABELS.en.shot.kiss).toBe('First kiss');
  });

  it('adds, edits, lists and deletes a cue', async () => {
    const r = await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'A', trigger_key: 'kiss', trigger_text: 'x' });
    expect(r.status).toBe(200);
    expect((await get()).cues).toEqual([{ id: r.j.id, moment_id: m1, song: 'A', artist: null, trigger_key: 'kiss', trigger_text: null, signal_by: null, link: null, done_at: null, done_by: null }]);
    expect((await call(A, 'PATCH', `/event/day/cues/${r.j.id}`, { song: 'B', link: 'https://x.test/a' })).status).toBe(200);
    expect((await get()).cues[0]).toMatchObject({ song: 'B', link: 'https://x.test/a', trigger_key: 'kiss' });
    expect((await call(A, 'DELETE', `/event/day/cues/${r.j.id}`)).j).toEqual({ ok: true });
    expect((await get()).cues).toEqual([]);
  });
  it('a null body is a 400, not a 500', async () => {
    for (const path of ['/event/day/cues', '/event/day/shots']) expect((await call(A, 'POST', path, null)).status).toBe(400);
  });
  it('defaults the trigger and rejects bad input', async () => {
    const post = (b: object) => call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'A', ...b });
    await post({});
    expect((await get()).cues[0].trigger_key).toBe('start');
    for (const [b, code] of [[{ song: '' }, 'song'], [{ trigger_key: 'nope' }, 'trigger'], [{ link: 'javascript:alert(1)' }, 'link'], [{ link: 'data:text/html,x' }, 'link'], [{ link: 'vbscript:x' }, 'link'], [{ link: 'https://a b' }, 'link'], [{ link: 'https://a"b' }, 'link']] as const) {
      const r = await post(b);
      expect([r.status, r.j.error]).toEqual([400, code]);
    }
    expect((await post({ link: '' })).status).toBe(200);
  });
  it('caps cues per item and per event', async () => {
    for (let i = 0; i < 10; i++) expect((await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'S' + i })).status).toBe(200);
    const r = await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'x' });
    expect([r.status, r.j.error, r.j.message]).toEqual([409, 'too_many_cues', "That's 10 songs for this item already."]);
    await env.DB.prepare('DELETE FROM cues').run();
    await fill(100, 'cues', 'ms1', 'elsewhere');
    const r2 = await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'x' });
    expect([r2.status, r2.j.error, r2.j.message]).toEqual([409, 'too_many_cues', 'That is too many songs for one day plan.']);
  });
  it('adds a batch of preset shots in order and rejects an over-cap batch atomically', async () => {
    const keys = SHOT_KEYS.slice(0, 10);
    const r = await call(A, 'POST', '/event/day/shots', { shots: keys.map(k => ({ preset_key: k })) });
    expect(r.j.ids).toHaveLength(10);
    expect((await get()).shots.map((s: any) => s.preset_key)).toEqual(keys);
    await call(A, 'POST', '/event/day/shots', { preset_key: 'rings', text: 'zz' });
    expect((await get()).shots.at(-1)).toMatchObject({ preset_key: 'rings', text: null });
    for (const shots of [[], [null], ['x'], Array(51).fill({ preset_key: 'rings' })]) {
      const e = await call(A, 'POST', '/event/day/shots', { shots });
      expect([e.status, e.j.error]).toEqual([400, 'shots']);
    }
    await env.DB.prepare('DELETE FROM shots').run();
    await fill(195, 'shots', 'ms1', m1);
    const e = await call(A, 'POST', '/event/day/shots', { shots: Array(10).fill({ preset_key: 'rings' }) });
    expect([e.status, e.j.error]).toEqual([409, 'too_many_shots']);
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM shots WHERE event_id='ms1'").first<{ n: number }>())!.n).toBe(195);
  });
  it('custom shot needs text; unknown preset rejected', async () => {
    const a = await call(A, 'POST', '/event/day/shots', { text: '  ' });
    expect([a.status, a.j.error, a.j.message]).toEqual([400, 'text', 'Describe the shot.']);
    const b = await call(A, 'POST', '/event/day/shots', { preset_key: 'nope', text: 'x' });
    expect([b.status, b.j.error, b.j.message]).toEqual([400, 'preset', 'Pick a shot from the list.']);
    expect((await call(A, 'POST', '/event/day/shots', { text: 'Dog in a tux', people: 'Rex', must: true })).status).toBe(200);
    expect((await get()).shots[0]).toMatchObject({ preset_key: null, text: 'Dog in a tux', people: 'Rex', must: 1, moment_id: null });
  });
  it('stores long text, artist and trigger text cut to their limits', async () => {
    await call(A, 'POST', '/event/day/shots', { text: 'x'.repeat(161) });
    expect((await get()).shots[0].text).toHaveLength(160);
    await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'S', artist: 'a'.repeat(81), trigger_text: 't'.repeat(161) });
    const q = (await get()).cues[0];
    expect([q.artist.length, q.trigger_text.length]).toEqual([80, 160]);
  });
  it('partial shot edits keep the preset', async () => {
    const id = (await call(A, 'POST', '/event/day/shots', { preset_key: 'kiss', moment_id: m1 })).j.ids[0];
    for (const b of [{ people: 'Mum' }, { must: true }, { moment_id: null }]) expect((await call(A, 'PATCH', `/event/day/shots/${id}`, b)).status).toBe(200);
    expect((await get()).shots[0]).toMatchObject({ preset_key: 'kiss', text: null, people: 'Mum', must: 1, moment_id: null });
  });
  it("cannot touch another event's cues, shots or moments", async () => {
    const c = (await call(B, 'POST', '/event/day/cues', { moment_id: m2, song: 'S' })).j.id;
    const s = (await call(B, 'POST', '/event/day/shots', { preset_key: 'rings' })).j.ids[0];
    const mine = (await call(A, 'POST', '/event/day/shots', { preset_key: 'rings', moment_id: m1 })).j.ids[0];
    for (const [m, p] of [['PATCH', `cues/${c}`], ['DELETE', `cues/${c}`], ['PATCH', `shots/${s}`], ['DELETE', `shots/${s}`]])
      expect((await call(A, m, `/event/day/${p}`, { song: 'x' })).status).toBe(404);
    expect((await call(A, 'POST', '/event/day/cues', { moment_id: m2, song: 'S' })).status).toBe(404);
    expect((await call(A, 'PATCH', `/event/day/shots/${mine}`, { moment_id: m2 })).status).toBe(404);
    expect((await call(A, 'PATCH', `/event/day/shots/${mine}`, { moment_id: null })).status).toBe(200);
    expect((await get()).shots[0].moment_id).toBeNull();
  });
  it('cue and shot writes keep the running-late undo', async () => {
    await env.DB.prepare("UPDATE events SET undo_json='{}' WHERE id='ms1'").run();
    await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'S' });
    await call(A, 'POST', '/event/day/shots', { preset_key: 'rings' });
    expect((await get()).can_undo).toBe(true);
  });
  it('deleting an item drops its cues and moves its shots to any time', async () => {
    const m3 = (await call(A, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 700, len_min: 30, title: 'Dinner' })).j.ids[0];
    await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'Gone' });
    await call(A, 'POST', '/event/day/cues', { moment_id: m3, song: 'Kept' });
    await call(A, 'POST', '/event/day/shots', { shots: [{ preset_key: 'rings', moment_id: m1 }, { preset_key: 'kiss', moment_id: m1 }] });
    expect((await call(A, 'DELETE', `/event/day/moments/${m1}`)).status).toBe(200);
    const d = await get();
    expect(d.cues.map((q: any) => q.song)).toEqual(['Kept']);
    expect(d.shots).toHaveLength(2);
    expect(d.shots.every((x: any) => x.moment_id === null)).toBe(true);
  });
  it('clear timeline drops all cues, keeps all shots at any time, and counts moments', async () => {
    await call(A, 'POST', '/event/day/cues', { moment_id: m1, song: 'A' });
    await call(A, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: 700, len_min: 30, title: 'Dinner' });
    const m3 = (await get()).moments.find((m: any) => m.title === 'Dinner').id;
    await call(A, 'POST', '/event/day/cues', { moment_id: m3, song: 'B' });
    await call(A, 'POST', '/event/day/shots', { preset_key: 'rings', moment_id: m1 });
    expect((await call(A, 'DELETE', '/event/day/moments')).j).toEqual({ ok: true, deleted: 2 });
    const d = await get();
    expect(d.cues).toEqual([]);
    expect(d.shots).toHaveLength(1);
    expect(d.shots[0].moment_id).toBeNull();
  });

  describe('supplier page', () => {
    const pub = async (token: string) => {
      const r = await handleApi(new Request('http://x/api/s/' + token), env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
      return { status: r.status, j: (await r.json()) as any };
    };
    let dj: any, ph: any, cat: any, a: string, b: string, c: string;
    beforeEach(async () => {
      await env.DB.prepare("UPDATE events SET plan='full' WHERE id='ms1'").run();
      const mk = async (start: number, title: string) => (await call(A, 'POST', '/event/day/moments', { day: '2027-06-12', start_min: start, len_min: 30, title })).j.ids[0] as string;
      a = await mk(700, 'A'); b = await mk(800, 'B'); c = await mk(900, 'C');
      const sup = async (name: string, role: string) => (await call(A, 'POST', '/event/day/suppliers', { name, role, lang: 'en' })).j;
      dj = await sup('DJ', 'dj'); ph = await sup('Ph', 'photographer'); cat = await sup('Cat', 'caterer');
      await call(A, 'PUT', `/event/day/moments/${a}/tasks`, { [dj.id]: 'Play' });
      await call(A, 'PUT', `/event/day/moments/${b}/tasks`, { [cat.id]: 'Secret plate' });
      await call(A, 'POST', '/event/day/cues', { moment_id: b, song: 'Song' });
      await call(A, 'POST', '/event/day/shots', { moment_id: c, preset_key: 'rings' });
      await call(A, 'POST', '/event/day/shots', { preset_key: 'kiss' });
    });
    afterAll(() => env.DB.batch([env.DB.prepare("DELETE FROM tasks"), env.DB.prepare('DELETE FROM suppliers'), env.DB.prepare("UPDATE events SET plan=NULL WHERE id='ms1'")]));
    const ids = (j: any) => j.moments.map((m: any) => [m.id, m.note]);
    it('a DJ sees cues on every cued item, never other notes', async () => {
      const j = (await pub(dj.token)).j;
      expect(ids(j)).toEqual([[a, 'Play'], [b, null]]);
      expect(j.cues).toHaveLength(1);
      expect(j.cues[0]).toEqual({ id: expect.any(String), done_at: null, moment_id: b, song: 'Song', artist: null, trigger_key: 'start', trigger_text: null, signal_by: null, link: null });
      expect(j.shots).toEqual([]);
      expect(JSON.stringify(j)).not.toContain('Secret plate');
    });
    it('a photographer sees shots including any time', async () => {
      const j = (await pub(ph.token)).j;
      expect(ids(j)).toEqual([[c, null]]);
      expect(j.shots).toHaveLength(2);
      expect(j.shots.some((s: any) => s.moment_id === null)).toBe(true);
      expect(j.cues).toEqual([]);
    });
    it('a caterer sees neither', async () => {
      const j = (await pub(cat.token)).j;
      expect(j.cues).toEqual([]); expect(j.shots).toEqual([]);
      expect(ids(j)).toEqual([[b, 'Secret plate']]);
    });
    it('a DJ assigned to a cued item gets it once, with its note', async () => {
      await call(A, 'POST', '/event/day/cues', { moment_id: a, song: 'Mine' });
      const j = (await pub(dj.token)).j;
      expect(ids(j)).toEqual([[a, 'Play'], [b, null]]);
      expect(j.cues).toHaveLength(2);
    });
    it('locked response has no cues or shots', async () => {
      await env.DB.prepare("UPDATE events SET plan=NULL WHERE id='ms1'").run();
      const j = (await pub(dj.token)).j;
      expect(j.locked).toBe(true);
      expect(j).not.toHaveProperty('cues'); expect(j).not.toHaveProperty('shots');
    });
    it('role change applies on the next load', async () => {
      await call(A, 'PATCH', `/event/day/suppliers/${dj.id}`, { role: 'caterer' });
      const j = (await pub(dj.token)).j;
      expect(j.cues).toEqual([]);
      expect(ids(j)).toEqual([[a, 'Play']]);
    });
  });
});

describe('common photos land on their moment', async () => {
  const { guess } = await import('../src/app/MusicShots');
  const ms = [{ id: 'gr', title: 'Getting ready' }, { id: 'c', title: 'Ceremony' }, { id: 'd', title: 'Drinks & photos' }, { id: 'fd', title: 'First dance' }] as any[];
  it('matches by moment title, else any time', () => {
    expect(guess('rings', ms)).toBe('gr');
    expect(guess('vows', ms)).toBe('c');
    expect(guess('family_both', ms)).toBe('d');
    expect(guess('first_dance', ms)).toBe('fd');
    expect(guess('fireworks', ms)).toBe('');
  });
});
