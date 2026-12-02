import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, type Env, type Event } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { draftCallTimes, MODEL } from '../src/worker/draft';
import '../src/worker/index'; // the Worker entry: an import cycle at module load fails here, not in production

// Draft call times with AI
const keysDeep = (v: any, out = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach(x => keysDeep(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
  return out;
};
// strict tool use: every object closed and every property required, at every level
const strictOk = (s: any): boolean => {
  if (!s || typeof s !== 'object') return true;
  if (s.type === 'object') {
    const props = Object.keys(s.properties ?? {});
    if (s.additionalProperties !== false || !Array.isArray(s.required) || !props.every(k => s.required.includes(k))) return false;
    return Object.values(s.properties ?? {}).every(strictOk);
  }
  if (s.type === 'array') return strictOk(s.items);
  return true;
};
const USAGE = (input_tokens: number, output_tokens: number, cache_creation_input_tokens = 0, cache_read_input_tokens = 0) => ({ input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens });
const asst = (content: unknown[], stop_reason = 'tool_use', usage = USAGE(1000, 200)) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: MODEL, content, stop_reason, stop_sequence: null, usage });
let tid = 0;
const tu = (name: string, input: unknown = {}) => ({ type: 'tool_use', id: 'toolu_' + ++tid, name, input });
const think = { type: 'thinking', thinking: 'Let me read the plan first.', signature: 'sig_abc' };

describe('draft call times (agent)', { timeout: 60_000 }, () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const FULL = 'ABCDEFGHJKMN', PHOTOS = 'PQRSTUVWXYZ2', DAY = '2027-06-12', EVE = '2027-06-11';
  let florist = '', dj = '', photo = '', ceremony = '', dinner = '', party = '';
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown } = {}) => {
    const req = new Request('http://app/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json' }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  // scripted Anthropic: each entry is a response body, or a function returning a Response (or throwing)
  let script: (unknown | (() => Response | Promise<Response>))[] = [], bodies: any[] = [], headers: Record<string, string>[] = [], logs: any[] = [];
  const stub = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://api.anthropic.com/v1/messages')) {
      bodies.push(JSON.parse(init.body)); headers.push(init.headers);
      const next = script.shift();
      if (next === undefined) throw new Error('script exhausted');
      return typeof next === 'function' ? await next() : new Response(JSON.stringify(next), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(null, { status: 503 }); // met.no, R2, rates: off the network
  });
  const draftLogs = () => logs.filter(l => l.draft), doneLog = () => logs.find(l => l.draft_done);
  const resetRl = () => env.DB.prepare("DELETE FROM rl WHERE key LIKE 'draft%'").run();
  const run = async (s: typeof script, code = FULL) => { await resetRl(); script = s; bodies = []; headers = []; logs = []; return call('POST', '/event/day/call-draft', { code, body: {} }); };
  const stored = async () => { const r = await env.DB.prepare("SELECT call_draft_json, call_draft_at FROM events WHERE id='f1'").first<any>(); return { json: r.call_draft_json ? JSON.parse(r.call_draft_json) : null, at: r.call_draft_at }; };
  const toolResults = (body: any, i: number) => body.messages[i].content as { type: string; tool_use_id: string; content: string; is_error?: boolean }[];
  const proposal = (extra: Record<string, unknown> = {}) => ({
    proposals: [
      { supplier_id: florist, day: DAY, arrive_min: 780, ready_min: 870, reason: 'Ready 30 min before the ceremony she decorates.' },
      { supplier_id: dj, day: DAY, arrive_min: 1200, ready_min: 1260, reason: 'An hour to set up before the party.' },
    ],
    flags: [{ kind: 'no_moments', text: 'The photographer has nothing assigned yet.', supplier_id: photo, moment_id: null }],
    summary: 'Two suppliers set; one needs items.', ...extra,
  });
  const happy = () => [
    asst([think, tu('get_day_plan')], 'tool_use', USAGE(3000, 400, 1200, 0)),
    asst([tu('get_weather'), tu('get_sun')], 'tool_use', USAGE(2000, 300, 0, 1200)),
    asst([tu('propose_call_times', proposal())], 'tool_use', USAGE(2500, 600, 0, 1200)),
  ];

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', SUPPORT_EMAIL: 'h@x', ANTHROPIC_API_KEY: '' } as Env; // never the real key from .dev.vars: assertions print values
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz, venue, home_cur, lat, lon) VALUES ('f1', 'Tim & Kylie', ?, 'a@x', ?, 'ABCDEFGH', 0, 1, ?, 'full', 'Europe/Rome', 'Villa Rosa', 'EUR', 41.9, 12.5)").bind(DAY, await hmacHex('pep', FULL), now() + 86400 * 400).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan) VALUES ('p1', 'A & B', ?, 'b@x', ?, 'JKMNPQRS', 0, 1, ?, 'photos')").bind(DAY, await hmacHex('pep', PHOTOS), now() + 86400 * 400).run();
    const ms = await call('POST', '/event/day/moments', { code: FULL, body: { moments: [
      { day: DAY, start_min: 900, len_min: 30, title: 'Ceremony', outdoor: true, place: 'Garden' },
      { day: DAY, start_min: 1080, len_min: 90, title: 'Dinner' },
      { day: DAY, start_min: 1260, len_min: 120, title: 'Party' },
      { day: EVE, start_min: 1140, len_min: 90, title: 'Rehearsal dinner' },
    ] } });
    const byTitle = Object.fromEntries((await call('GET', '/event/day', { code: FULL })).j.moments.map((m: any) => [m.title, m.id]));
    [ceremony, dinner, party] = [byTitle.Ceremony, byTitle.Dinner, byTitle.Party];
    expect(ms.j.ids).toHaveLength(4);
    const add = async (name: string, role: string) => (await call('POST', '/event/day/suppliers', { code: FULL, body: { name, role, lang: 'en', phone: '+39 333 1234567', email: name.toLowerCase().replace(/\s/g, '') + '@x.it' } })).j.id as string;
    florist = await add('Rosa', 'florist'); dj = await add('DJ Mike', 'dj'); photo = await add('Lens', 'photographer');
    await env.DB.batch([
      env.DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?, ?, 'arch of white roses')").bind(ceremony, florist),
      env.DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?, ?, '')").bind(party, dj),
      env.DB.prepare('UPDATE moments SET handover_from=? WHERE id=?').bind(florist, dinner),
      env.DB.prepare("INSERT INTO rules (id, event_id, text, roles) VALUES ('r1', 'f1', 'No confetti indoors', '*')"),
    ]);
  }, 60_000);
  afterAll(() => proxy?.dispose());
  beforeEach(() => {
    stub();
    vi.spyOn(console, 'log').mockImplementation((s: unknown) => { try { logs.push(JSON.parse(String(s))); } catch { /* not a JSON line */ } });
  });
  afterEach(() => vi.restoreAllMocks());

  it('7a: Photos plan gets 402 on run and apply; no key gets 503 and ai: false', async () => {
    expect((await call('POST', '/event/day/call-draft', { code: PHOTOS, body: {} })).status).toBe(402);
    expect((await call('POST', '/event/day/call-draft/apply', { code: PHOTOS, body: { supplier_ids: [] } })).status).toBe(402);
    const r = await call('POST', '/event/day/call-draft', { code: FULL, body: {} });
    expect([r.status, r.j.error]).toEqual([503, 'ai_off']);
    const day = (await call('GET', '/event/day', { code: FULL })).j;
    expect([day.ai, day.call_draft]).toEqual([false, null]);
    expect(bodies).toHaveLength(0);
    env.ANTHROPIC_API_KEY = 'sk-test';
    expect((await call('GET', '/event/day', { code: FULL })).j.ai).toBe(true);
  });

  it('1: the loop runs the scripted turns, stores the draft and shapes every request as the spec says', async () => {
    const s = happy(), turn1 = s[0] as any, turn2Ids = (s[1] as any).content.map((b: any) => b.id).sort(); // the stub consumes the script as it runs
    const r = await run(s);
    expect(r.status).toBe(200);
    expect(r.j.proposals).toHaveLength(2);
    expect(r.j.proposals[0]).toEqual({ supplier_id: florist, day: DAY, arrive_min: 780, ready_min: 870, reason: 'Ready 30 min before the ceremony she decorates.' });
    expect(r.j.flags).toEqual([{ kind: 'no_moments', text: 'The photographer has nothing assigned yet.', supplier_id: photo, moment_id: null }]);
    expect(r.j.made_at).toBeGreaterThan(0);
    const db = await stored();
    expect(db.json.proposals).toEqual(r.j.proposals);
    expect(db.json.usage).toMatchObject({ turns: 3, tool_calls: 3, input_tokens: 7500, output_tokens: 1300, cache_creation_input_tokens: 1200, cache_read_input_tokens: 2400 });
    expect(doneLog().model).toBe(MODEL); // the served model, from the response
    expect(db.at).toBe(r.j.made_at);
    const day = (await call('GET', '/event/day', { code: FULL })).j;
    expect(day.call_draft.proposals).toEqual(r.j.proposals);
    expect(day.suppliers.find((x: any) => x.id === florist).call_times).toEqual([]); // nothing written until Apply

    expect(bodies).toHaveLength(3);
    const b0 = bodies[0];
    expect(b0).toMatchObject({ model: MODEL, max_tokens: 16000, tool_choice: { type: 'auto' }, output_config: { effort: 'medium' }, fallbacks: 'default' });
    expect(b0).not.toHaveProperty('thinking');
    expect(b0.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(b0.system[0].text).toMatch(/MC, coordinator and venue .* whole day/); // day-wide roles get a call time even with nothing assigned
    expect(b0.tools.map((t: any) => t.name)).toEqual(['get_day_plan', 'get_weather', 'get_sun', 'propose_call_times']);
    for (const t of b0.tools) { expect(t.strict).toBe(true); expect(t.input_schema.type).toBe('object'); expect(strictOk(t.input_schema)).toBe(true); }
    expect(b0.messages).toHaveLength(1);
    expect(b0.messages[0].content).toContain('Tim & Kylie');
    expect(headers[0]).toMatchObject({ 'x-api-key': 'sk-test', 'anthropic-version': '2023-06-01' });
    expect(headers[0]['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    // the assistant turn goes back verbatim, thinking block and signature included
    expect(bodies[1].messages[1]).toEqual({ role: 'assistant', content: turn1.content });
    // both tool results of turn 2 in one user message
    const tr = toolResults(bodies[2], 4);
    expect(tr.map(x => x.type)).toEqual(['tool_result', 'tool_result']);
    expect(tr.map(x => x.tool_use_id).sort()).toEqual(turn2Ids);
    expect(bodies[2].messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
  });

  it('2: reads are trimmed to what decides a call time', async () => {
    await run(happy());
    const plan = JSON.parse(toolResults(bodies[1], 2)[0].content);
    expect(Object.keys(plan).sort()).toEqual(['days', 'moments', 'rules', 'suppliers', 'tasks']);
    expect(plan.days).toEqual([EVE, DAY]);
    expect(plan.suppliers.find((x: any) => x.id === florist)).toEqual({ id: florist, name: 'Rosa', role: 'florist', call_times: [] });
    expect(plan.moments.find((m: any) => m.id === dinner)).toMatchObject({ day: DAY, start_min: 1080, len_min: 90, title: 'Dinner', handover_from: florist, outdoor: 0 });
    expect(plan.tasks).toContainEqual({ moment_id: ceremony, supplier_id: florist, note: 'arch of white roses' });
    expect(plan.rules).toEqual(['No confetti indoors']);
    for (const k of ['phone', 'coord_phone', 'price_c', 'price_cur', 'lat', 'lon', 'email', 'token', 'link', 'url', 'cues', 'shots', 'checklist', 'mood', 'call_draft', 'ai', 'can_undo']) expect(keysDeep(plan).has(k)).toBe(false);
    const vals = toolResults(bodies[2], 4).map(x => JSON.parse(x.content)), wx = vals.find(v => !Array.isArray(v)), sun = vals.find(v => Array.isArray(v)) as any[];
    expect(wx).toMatchObject({ status: 'later' }); // the wedding is more than nine days out, so no forecast yet
    expect(wx).not.toHaveProperty('units');
    expect(sun.map((d: any) => d.day)).toEqual([EVE, DAY]);
    expect(sun[1]).toMatchObject({ day: DAY });
    expect(sun[1].sunset_min).toBeGreaterThan(sun[1].golden_start_min);
    for (const b of bodies) for (const k of ['token', 'link', 'email', 'phone', 'url']) expect(keysDeep(b).has(k)).toBe(false);
  });

  it('3: validation drops what the plan does not allow and keeps the rest', async () => {
    const bad = proposal({ proposals: [
      { supplier_id: florist, day: DAY, arrive_min: 780, ready_min: 870, reason: 'x'.repeat(300) },
      { supplier_id: florist, day: DAY, arrive_min: 600, ready_min: 660, reason: 'duplicate pair, dropped' },
      { supplier_id: dj, day: DAY, arrive_min: 1500, ready_min: 1260, reason: 'bad minutes' },
      { supplier_id: dj, day: '2027-07-01', arrive_min: 600, ready_min: 660, reason: 'not a live day' },
      { supplier_id: 'zzz', day: DAY, arrive_min: 600, ready_min: 660, reason: 'unknown supplier' },
      { supplier_id: dj, day: EVE, arrive_min: 1100, ready_min: 1140, reason: 'fine' },
    ], flags: [{ kind: 'made_up', text: 'odd <b>kind</b>', supplier_id: 'nope', moment_id: ceremony }] });
    const r = await run([asst([tu('get_day_plan')]), asst([tu('propose_call_times', bad)])]);
    expect(r.status).toBe(200);
    expect(r.j.proposals).toEqual([
      { supplier_id: florist, day: DAY, arrive_min: 780, ready_min: 870, reason: 'x'.repeat(120) },
      { supplier_id: dj, day: EVE, arrive_min: 1100, ready_min: 1140, reason: 'fine' },
    ]);
    expect(r.j.flags).toEqual([
      { kind: 'other', text: 'odd bkind/b', supplier_id: null, moment_id: ceremony },
      { kind: 'other', text: "Skipped a proposal the plan didn't allow.", supplier_id: null, moment_id: null },
    ]);
  });

  it('4: turn and call caps end the run with 502 and nothing stored', async () => {
    await env.DB.prepare("UPDATE events SET call_draft_json=NULL, call_draft_at=NULL WHERE id='f1'").run();
    const forever = Array.from({ length: 9 }, () => asst([tu('get_day_plan')]));
    let r = await run(forever);
    expect([r.status, r.j.error]).toEqual([502, 'draft_failed']);
    expect(bodies).toHaveLength(8);
    expect(doneLog()).toMatchObject({ ok: false, turns: 8, reason: 'turns' });
    expect((await stored()).json).toBeNull();

    r = await run([asst([{ type: 'text', text: 'Here is what I think.' }], 'end_turn'), asst([{ type: 'text', text: 'Still prose.' }], 'end_turn'), asst([tu('get_day_plan')])]);
    expect(r.status).toBe(502);
    expect(bodies).toHaveLength(2);
    expect(bodies[1].messages[2]).toEqual({ role: 'user', content: 'Finish with propose_call_times.' });
    expect(doneLog()).toMatchObject({ ok: false, turns: 2, reason: 'prose' });

    r = await run([asst(Array.from({ length: 13 }, () => tu('get_sun'))), asst([tu('get_day_plan')])]);
    expect(r.status).toBe(502);
    expect(bodies).toHaveLength(1);
    expect(doneLog()).toMatchObject({ ok: false, reason: 'calls' });
  });

  it('5: failure paths retry once, then stop with a logged reason', async () => {
    let r = await run([() => new Response('{"type":"error"}', { status: 529 }), ...happy()]);
    expect(r.status).toBe(200);
    expect(bodies).toHaveLength(4);
    expect(doneLog()).toMatchObject({ ok: true, turns: 3 });

    for (const [s, reason] of [[asst([], 'refusal'), 'refusal'], [asst([{ type: 'text', text: 'cut' }], 'max_tokens'), 'max_tokens']] as const) {
      r = await run([s]);
      expect([r.status, r.j.message]).toEqual([502, "Couldn't finish the draft. Try again later."]);
      expect(doneLog()).toMatchObject({ ok: false, reason });
    }
    expect((await stored()).json.proposals).toHaveLength(2); // the earlier good draft survives a failed run

    r = await run([() => { throw new TypeError('fetch failed'); }, () => { throw new TypeError('fetch failed'); }, ...happy()]);
    expect(r.status).toBe(502);
    expect(bodies).toHaveLength(2);
    expect(doneLog()).toMatchObject({ ok: false, reason: 'network' });

    const ev = (await env.DB.prepare("SELECT * FROM events WHERE id='f1'").first<Event>())!;
    script = [asst([tu('get_day_plan')]), asst([tu('get_day_plan')])]; logs = [];
    await expect(draftCallTimes(env, ev, 1)).rejects.toMatchObject({ status: 502, code: 'draft_failed' });
    expect(doneLog()).toMatchObject({ ok: false, reason: 'deadline' });
  });

  it('6: Apply writes only ticked suppliers through the existing helper, in one batch', async () => {
    await run(happy());
    await env.DB.batch([
      env.DB.prepare("INSERT INTO call_times (supplier_id, event_id, off, arrive_min, ready_min) VALUES (?, 'f1', -1, 600, 630)").bind(florist),
      env.DB.prepare("UPDATE events SET undo_json='{}' WHERE id='f1'"),
    ]);
    let r = await call('POST', '/event/day/call-draft/apply', { code: FULL, body: { supplier_ids: [florist, 'ignored'] } });
    expect(r.status).toBe(200);
    let day = (await call('GET', '/event/day', { code: FULL })).j;
    expect(day.suppliers.find((x: any) => x.id === florist).call_times).toEqual([{ day: EVE, arrive_min: 600, ready_min: 630 }, { day: DAY, arrive_min: 780, ready_min: 870 }]);
    expect(day.suppliers.find((x: any) => x.id === dj).call_times).toEqual([]);
    expect([day.call_draft, day.can_undo]).toEqual([null, false]);
    expect((await call('POST', '/event/day/call-draft/apply', { code: FULL, body: { supplier_ids: [dj] } })).status).toBe(404);

    // a bad second supplier: the helper's sentence and zero rows for both
    await env.DB.prepare('DELETE FROM call_times WHERE supplier_id IN (?, ?)').bind(florist, dj).run();
    await run(happy());
    const j = (await stored()).json;
    j.proposals[1].ready_min = 100;
    await env.DB.prepare("UPDATE events SET call_draft_json=? WHERE id='f1'").bind(JSON.stringify(j)).run();
    r = await call('POST', '/event/day/call-draft/apply', { code: FULL, body: { supplier_ids: [florist, dj] } });
    expect([r.status, r.j.message]).toEqual([400, "Ready by can't be before they arrive."]);
    expect((await env.DB.prepare('SELECT COUNT(*) n FROM call_times WHERE supplier_id IN (?, ?)').bind(florist, dj).first<any>()).n).toBe(0);
    expect((await stored()).json).not.toBeNull();

    // a supplier removed since the draft
    const band = (await call('POST', '/event/day/suppliers', { code: FULL, body: { name: 'Trio', role: 'band', lang: 'en' } })).j.id;
    await run([asst([tu('propose_call_times', proposal({ proposals: [{ supplier_id: band, day: DAY, arrive_min: 1000, ready_min: 1060, reason: 'ok' }] }))])]);
    await call('DELETE', '/event/day/suppliers/' + band, { code: FULL });
    r = await call('POST', '/event/day/call-draft/apply', { code: FULL, body: { supplier_ids: [band] } });
    expect([r.status, r.j.error]).toEqual([400, 'stale']);
  });

  it('7b: five an hour and twenty ever, failed runs included', async () => {
    await resetRl();
    await env.DB.prepare("INSERT INTO rl (key, window_start, count) VALUES ('draft:f1', ?, 5)").bind(now() - (now() % 3600)).run();
    script = [...happy()]; bodies = [];
    let r = await call('POST', '/event/day/call-draft', { code: FULL, body: {} });
    expect([r.status, bodies.length]).toEqual([429, 0]);
    await resetRl();
    await env.DB.prepare("INSERT INTO rl (key, window_start, count) VALUES ('draft-total:f1', 0, 20)").run();
    r = await call('POST', '/event/day/call-draft', { code: FULL, body: {} });
    expect([r.status, bodies.length]).toEqual([429, 0]);
    await resetRl();
    await run([asst([], 'refusal')]);
    expect((await env.DB.prepare("SELECT count FROM rl WHERE key='draft:f1'").first<any>()).count).toBe(1);
    expect((await env.DB.prepare("SELECT count FROM rl WHERE key='draft-total:f1'").first<any>()).count).toBe(1);
  });

  it('8: the cost log prices all four usage fields and names every tool call', async () => {
    await run(happy());
    const d = doneLog();
    expect(d).toMatchObject({ draft_done: 'f1', ok: true, turns: 3, tool_calls: 3, input_tokens: 7500, output_tokens: 1300, cache_creation_input_tokens: 1200, cache_read_input_tokens: 2400 });
    expect(d.cost_usd).toBeCloseTo((7500 * 4 + 1300 * 20 + 1200 * 5 + 2400 * 0.2) / 1e6, 6);
    expect(d.ms).toBeGreaterThanOrEqual(0);
    expect(draftLogs().map(l => [l.turn, l.tool, l.ok]).sort()).toEqual([[1, 'get_day_plan', true], [2, 'get_sun', true], [2, 'get_weather', true]]); // turn-2 tools run in parallel
    for (const l of logs) expect(JSON.stringify(l)).not.toContain('Rosa'); // no plan text in logs
  });

  it('9: Dismiss, deleting a plan day, and the cron scrub clear the draft', async () => {
    expect((await stored()).json).not.toBeNull();
    expect((await call('DELETE', '/event/day/call-draft', { code: FULL })).status).toBe(200);
    expect(await stored()).toEqual({ json: null, at: null });

    await run(happy());
    await call('DELETE', '/event/day/plan/' + EVE, { code: FULL });
    expect(await stored()).toEqual({ json: null, at: null });

    const { runCron } = await import('../src/worker/cron');
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, call_draft_json, call_draft_at) VALUES ('gone', 'X & Y', '2020-01-01', 'x@x', 'hgone', 'Ggone', 0, '{}', 1)").run();
    await runCron({ ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env);
    expect(await env.DB.prepare("SELECT call_draft_json, call_draft_at, deleted_at FROM events WHERE id='gone'").first()).toMatchObject({ call_draft_json: null, call_draft_at: null });
  });
  it('11: ANTHROPIC_MODEL picks the model and its prices; the served model is logged', async () => {
    env.ANTHROPIC_MODEL = 'claude-sonnet-5-5';
    const s = happy(); (s[2] as any).model = 'claude-sonnet-5-5';
    const r = await run(s);
    expect(r.status).toBe(200);
    expect(bodies[0].model).toBe('claude-sonnet-5-5');
    // 7500 in × $2 + 1300 out × $10 + 1200 write × $2.5 + 2400 read × $0.10, per million
    expect(doneLog()).toMatchObject({ model: 'claude-sonnet-5-5', cost_usd: 0.03124 });
    delete env.ANTHROPIC_MODEL;
  });

  it('12: an unknown model fails before any call', async () => {
    env.ANTHROPIC_MODEL = 'not-a-model';
    const r = await run(happy());
    expect([r.status, r.j.error]).toEqual([502, 'draft_failed']);
    expect(bodies).toHaveLength(0);
    expect(doneLog()).toMatchObject({ ok: false, reason: 'price' });
    delete env.ANTHROPIC_MODEL;
  });
});
