import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { handleMcp } from '../src/worker/mcp';
import { revOf } from '../src/app/Planner';
import worker from '../src/worker/index';

// AI assistant connector: acceptance criteria 1-11
const TOOLS = ['get_wedding', 'get_day_plan', 'add_moments', 'update_moment', 'delete_moment', 'shift_plan', 'undo_shift', 'add_supplier', 'update_supplier', 'delete_supplier',
  'get_budget', 'add_budget_line', 'update_budget_line', 'delete_budget_line', 'add_payment', 'update_payment', 'delete_payment', 'get_rsvps', 'get_seating', 'update_seating', 'get_replay', 'get_moment_media'];
const SECRET_KEYS = ['token', 'link', 'wa', 'email', 'url', 'thumb', 'r2_key', 'show_token', 'guest_code'];
const keysDeep = (v: any, out = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach(x => keysDeep(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
  return out;
};

describe('ai connector (mcp)', { timeout: 30_000 }, () => { // each test chains several handler calls through Miniflare; CI runners are slow
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const FULL = 'ABCDEFGHJKMN', PHOTOS = 'PQRSTUVWXYZ2';
  const call = async (method: string, path: string, opts: { code?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const req = new Request('http://app/api' + path, { method, headers: { ...(opts.code && { authorization: 'Bearer ' + opts.code }), 'content-type': 'application/json', ...opts.headers }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  let seq = 0;
  const rpc = async (token: string, body: unknown, headers: Record<string, string> = {}) => {
    const r = await handleMcp(new Request('http://app/mcp/' + token, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env);
    const t = await r.text();
    return { status: r.status, j: t ? JSON.parse(t) : null, allow: r.headers.get('allow') };
  };
  const msg = (method: string, params?: unknown, id: string | number = ++seq) => ({ jsonrpc: '2.0', id, method, ...(params !== undefined && { params }) });
  const tool = (token: string, name: string, args?: unknown) => rpc(token, msg('tools/call', { name, ...(args !== undefined && { arguments: args }) }));
  const out = (r: { j: any }) => JSON.parse(r.j.result.content[0].text);
  let token = '', m1 = '', sup = '';

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz, venue, home_cur) VALUES ('f1', 'Tim & Kylie', '2027-06-12', 'a@x', ?, 'ABCDEFGH', 0, 1, ?, 'full', 'Europe/Rome', 'Villa Rosa', 'EUR')").bind(await hmacHex('pep', FULL), now() + 86400 * 400).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan) VALUES ('p1', 'A & B', '2027-06-12', 'b@x', ?, 'JKMNPQRS', 0, 1, ?, 'photos')").bind(await hmacHex('pep', PHOTOS), now() + 86400 * 400).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('health: Worker and D1 answer for the uptime monitor', async () => {
    expect(await call('GET', '/health')).toEqual({ status: 200, j: { ok: true } });
    expect((await handleApi(new Request('http://app/api/health', { method: 'HEAD' }), env)).status).toBe(200);
  });

  it('AC1: only Full can create a link; the hash is stored, never the token', async () => {
    expect((await call('POST', '/event/connector', { code: PHOTOS, body: {} })).status).toBe(402);
    const r = await call('POST', '/event/connector', { code: FULL, body: {} });
    expect(r.status).toBe(200);
    expect(r.j.url).toMatch(/^http:\/\/app\/mcp\/[A-Z2-9]{24}$/);
    token = r.j.url.split('/mcp/')[1];
    const row = await env.DB.prepare("SELECT mcp_hash, mcp_used_at FROM events WHERE id='f1'").first<any>();
    expect(row.mcp_hash).toBe(await hmacHex('pep', token));
    expect(row.mcp_used_at).toBeNull();
    expect((await call('GET', '/event', { code: FULL })).j).toMatchObject({ mcp_on: true, mcp_used_at: null });
  });

  it('AC2: initialize answers 2025-06-18 with instructions; notifications get 202; ping', async () => {
    const r = await rpc(token, msg('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } }, 'abc'));
    expect(r.status).toBe(200);
    expect(r.j.id).toBe('abc');
    expect(r.j.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'toastroll' } });
    expect(r.j.result.instructions).toContain('Tim & Kylie');
    expect(r.j.result.instructions).toContain('minutes from midnight');
    const n = await rpc(token, { jsonrpc: '2.0', method: 'notifications/initialized' });
    expect([n.status, n.j]).toEqual([202, null]);
    const p = await rpc(token, msg('ping'));
    expect([p.j.id, p.j.result]).toEqual([seq, {}]);
  });

  it('AC3: transport edges', async () => {
    const g = await handleMcp(new Request('http://app/mcp/' + token), env);
    expect([g.status, g.headers.get('allow')]).toEqual([405, 'POST']);
    expect((await rpc(token, '{')).j.error.code).toBe(-32700);
    expect((await rpc(token, [msg('ping')])).j.error.code).toBe(-32600);
    expect((await rpc(token, msg('resources/list'))).j.error.code).toBe(-32601);
    expect((await tool(token, 'nope')).j.error.code).toBe(-32602);
    expect((await tool(token, 'get_wedding')).j.result.content[0].type).toBe('text'); // no arguments at all
  });

  it('AC4: tools/list is exactly the 22 tools, with no email or supplier_id inputs', async () => {
    const { tools } = (await rpc(token, msg('tools/list'))).j.result;
    expect(tools.map((t: any) => t.name)).toEqual(TOOLS);
    for (const t of tools) { expect(t.description.length).toBeGreaterThan(10); expect(t.inputSchema.type).toBe('object'); }
    const props = (n: string) => Object.keys(tools.find((t: any) => t.name === n).inputSchema.properties);
    expect(props('add_supplier')).not.toContain('email'); expect(props('update_supplier')).not.toContain('email');
    expect(props('add_budget_line')).not.toContain('supplier_id'); expect(props('update_budget_line')).not.toContain('supplier_id');
    for (const n of ['shift_plan', 'undo_shift']) expect(tools.find((t: any) => t.name === n).description, n).toContain('Make the second call only after the couple says yes.');
  });

  it('every tool has cls and annotations', async () => {
    const { TOOLS: T } = await import('../src/worker/mcp');
    const n = (c: string) => T.filter(t => t.cls === c).length;
    expect([n('read'), n('write'), n('sensitive')]).toEqual([7, 13, 2]);
    for (const t of T as any[]) {
      expect(Object.keys(t.annotations).sort(), t.name).toEqual(['destructiveHint', 'idempotentHint', 'openWorldHint', 'readOnlyHint']);
      expect(t.annotations.readOnlyHint, t.name).toBe(t.cls === 'read');
      expect(t.annotations.destructiveHint, t.name).toBe(t.name === 'update_seating' || t.name.startsWith('delete_'));
      expect(t.annotations.openWorldHint, t.name).toBe(t.cls === 'sensitive');
    }
    const { tools } = (await rpc(token, msg('tools/list'))).j.result;
    expect(tools.find((t: any) => t.name === 'update_seating').annotations).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    expect(tools.find((t: any) => t.name === 'get_budget').annotations.readOnlyHint).toBe(true);
    expect(Object.keys(tools.find((t: any) => t.name === 'add_supplier').inputSchema.properties)).toEqual(expect.arrayContaining(['price_c', 'price_cur']));
  });

  it('add_supplier with price_c sets line actual', async () => {
    const r = out(await tool(token, 'add_supplier', { name: 'Florist Ana', role: 'florist', lang: 'it', price_c: 250000, price_cur: 'EUR' }));
    const line = await env.DB.prepare('SELECT actual_c, cur FROM budget_lines WHERE supplier_id=?').bind(r.id).first<any>();
    expect(line).toEqual({ actual_c: 250000, cur: 'EUR' });
    const bad = await tool(token, 'add_supplier', { name: 'X', role: 'florist', lang: 'it', price_c: -5 });
    expect(bad.j.result.isError).toBe(true);
    await env.DB.batch([env.DB.prepare('DELETE FROM budget_lines WHERE supplier_id=?').bind(r.id), env.DB.prepare('DELETE FROM suppliers WHERE id=?').bind(r.id)]); // later tests count on a clean plan
  });

  it('AC5: reads parse as JSON and carry no secrets', async () => {
    const ms = await call('POST', '/event/day/moments', { code: FULL, body: { moments: [{ day: '2027-06-12', start_min: 900, len_min: 30, title: 'Ceremony' }, { day: '2027-06-12', start_min: 600, len_min: 60, title: 'Hair' }] } });
    m1 = ms.j.ids[0];
    const s = await call('POST', '/event/day/suppliers', { code: FULL, body: { name: 'DJ Mike', role: 'dj', lang: 'it', phone: '+39 333 1234567' } });
    sup = s.j.id;
    await env.DB.prepare('UPDATE suppliers SET shared_at=1 WHERE id=?').bind(sup).run();
    await env.DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?, ?, '')").bind(m1, sup).run();
    const day = out(await tool(token, 'get_day_plan'));
    expect(day.moments.map((m: any) => m.title)).toEqual(['Hair', 'Ceremony']);
    expect(day.suppliers[0]).toMatchObject({ name: 'DJ Mike', role: 'dj' });
    expect(day).not.toHaveProperty('mood');
    expect(day).not.toHaveProperty('call_draft'); expect(day).not.toHaveProperty('ai');
    for (const k of SECRET_KEYS) expect(keysDeep(day).has(k)).toBe(false);
    const w = out(await tool(token, 'get_wedding'));
    expect(w).toMatchObject({ names: 'Tim & Kylie', venue: 'Villa Rosa', plan: 'full', state: 'open' });
    for (const k of SECRET_KEYS) expect(keysDeep(w).has(k)).toBe(false);
    for (const k of SECRET_KEYS) expect(keysDeep(out(await tool(token, 'get_budget'))).has(k)).toBe(false);
  });

  it('AC6: writes go through the real handlers and persist', async () => {
    const a = out(await tool(token, 'add_moments', { moments: [{ day: '2027-06-12', start_min: 960, len_min: 15, title: 'First dance' }, { day: '2027-06-12', start_min: 1000, len_min: 60, title: 'Dinner' }] }));
    expect(a.ids).toHaveLength(2);
    expect((await call('GET', '/event/day', { code: FULL })).j.moments).toHaveLength(4);
    expect(out(await tool(token, 'update_moment', { id: a.ids[0], title: 'First dance!' }))).toEqual({ ok: true });
    const after = (await call('GET', '/event/day', { code: FULL })).j.moments.find((m: any) => m.id === a.ids[0]);
    expect([after.title, after.start_min]).toEqual(['First dance!', 960]);
    const line = out(await tool(token, 'add_budget_line', { title: 'Florist', category: 'flowers_decor', planned_c: 120000 }));
    const pay = out(await tool(token, 'add_payment', { line_id: line.id, amount_c: 40000, label: 'Deposit', due: '2027-03-01' }));
    const b = out(await tool(token, 'get_budget'));
    expect(b.lines.find((l: any) => l.id === line.id)).toMatchObject({ title: 'Florist', planned_c: 120000 });
    expect(b.payments.find((p: any) => p.id === pay.id)).toMatchObject({ amount_c: 40000, due: '2027-03-01', paid_at: null });
    out(await tool(token, 'update_payment', { id: pay.id, paid: true }));
    expect(out(await tool(token, 'get_budget')).payments.find((p: any) => p.id === pay.id).paid_at).toBeGreaterThan(0);
  });

  it('the delete tools remove one row each, ask for consent in their description, and refuse ids from another wedding', async () => {
    const { tools } = (await rpc(token, msg('tools/list'))).j.result;
    for (const n of ['delete_moment', 'delete_supplier', 'delete_budget_line', 'delete_payment']) {
      const t = tools.find((t: any) => t.name === n);
      expect(t.description, n).toContain('only after they say yes');
      expect(t.annotations, n).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    }
    const m = out(await tool(token, 'add_moments', { moments: [{ day: '2027-06-12', start_min: 1300, len_min: 10, title: 'Gone soon' }] })).ids[0];
    const s = out(await tool(token, 'add_supplier', { name: 'Temp DJ', role: 'dj', lang: 'en' })).id;
    const line = out(await tool(token, 'add_budget_line', { title: 'Temp line' })).id;
    const pay = out(await tool(token, 'add_payment', { line_id: line, amount_c: 500 })).id;
    // two steps: the first call deletes nothing and returns a one-time confirm bound to these arguments
    const del = async (n: string, id: string) => { const p = out(await tool(token, n, { id })); expect(p.preview).toEqual({ will_delete: n.slice(7), id }); return tool(token, n, { id, confirm: p.confirm }); };
    const first = out(await tool(token, 'delete_payment', { id: pay }));
    expect(out(await tool(token, 'get_budget')).payments.some((x: any) => x.id === pay)).toBe(true);
    expect((await tool(token, 'delete_budget_line', { id: line, confirm: first.confirm })).j.result.content[0].text).toContain('plan_changed'); // another tool or id: refused
    expect(out(await del('delete_payment', pay))).toEqual({ ok: true });
    expect(out(await del('delete_budget_line', line))).toEqual({ ok: true });
    expect(out(await del('delete_moment', m))).toEqual({ ok: true });
    expect(out(await del('delete_supplier', s))).toEqual({ ok: true });
    const day = (await call('GET', '/event/day', { code: FULL })).j, bud = out(await tool(token, 'get_budget'));
    expect(day.moments.some((x: any) => x.id === m)).toBe(false);
    expect(day.suppliers.some((x: any) => x.id === s)).toBe(false);
    expect(bud.lines.some((x: any) => x.id === line)).toBe(false);
    // ids owned by another wedding (p1) are refused and stay
    const P = { code: PHOTOS };
    const fm = (await call('POST', '/event/day/moments', { ...P, body: { moments: [{ day: '2027-06-12', start_min: 600, len_min: 10, title: 'Theirs' }] } })).j.ids[0];
    const fs_ = (await call('POST', '/event/day/suppliers', { ...P, body: { name: 'Their DJ', role: 'dj', lang: 'en' } })).j.id;
    const fl = (await call('POST', '/event/budget/lines', { ...P, body: { title: 'Theirs' } })).j.id;
    const fp = (await call('POST', '/event/budget/payments', { ...P, body: { line_id: fl, amount_c: 100 } })).j.id;
    for (const [n, id] of [['delete_moment', fm], ['delete_supplier', fs_], ['delete_budget_line', fl], ['delete_payment', fp]]) {
      const r = await del(n, id);
      expect(r.j.result.isError, n).toBe(true); expect(r.j.result.content[0].text, n).toContain('HTTP 404');
    }
    const theirs = (await call('GET', '/event/day', P)).j, theirBud = (await call('GET', '/event/budget', P)).j;
    expect([theirs.moments.some((x: any) => x.id === fm), theirs.suppliers.some((x: any) => x.id === fs_), theirBud.lines.some((x: any) => x.id === fl), theirBud.payments.some((x: any) => x.id === fp)]).toEqual([true, true, true, true]);
    const again = await del('delete_moment', m);
    expect(again.j.result.isError).toBe(true);
    expect(again.j.result.content[0].text).toContain('HTTP 404');
  });

  it('AC7: a validation error comes back readable and inserts nothing', async () => {
    const before = (await call('GET', '/event/day', { code: FULL })).j.moments.length;
    const r = await tool(token, 'add_moments', { moments: [{ day: '2027-06-12', start_min: 5000, len_min: 15, title: 'Late' }] });
    expect(r.j.result.isError).toBe(true);
    expect(r.j.result.content[0].text).toContain('start_min');
    expect(r.j.result.content[0].text).toContain('valid start time');
    expect((await call('GET', '/event/day', { code: FULL })).j.moments).toHaveLength(before);
  });

  it('AC8: shift notifies without leaking, undo restores, second undo is a readable error; supplier email is never set', async () => {
    const pre = out(await tool(token, 'shift_plan', { moment_id: m1, mins: 15 }));
    for (const k of SECRET_KEYS) expect(keysDeep(pre).has(k)).toBe(false);
    const s = out(await tool(token, 'shift_plan', { moment_id: m1, mins: 15, confirm: pre.confirm }));
    expect(s.moved).toContain(m1);
    expect(s.notify).toHaveLength(1);
    expect(Object.keys(s.notify[0]).sort()).toEqual(['emailed', 'name', 'supplier_id']);
    for (const k of SECRET_KEYS) expect(keysDeep(s).has(k)).toBe(false);
    expect((await call('GET', '/event/day', { code: FULL })).j.moments.find((m: any) => m.id === m1).start_min).toBe(915);
    const u = out(await tool(token, 'undo_shift', { confirm: out(await tool(token, 'undo_shift')).confirm }));
    expect(Object.keys(u.notify[0]).sort()).toEqual(['emailed', 'name', 'supplier_id']);
    expect((await call('GET', '/event/day', { code: FULL })).j.moments.find((m: any) => m.id === m1).start_min).toBe(900);
    const again = await tool(token, 'undo_shift');
    expect(again.j.result.isError).toBe(true);
    expect(again.j.result.content[0].text).toContain('nothing_to_undo');
    expect(out(await tool(token, 'update_supplier', { id: sup, email: 'evil@x.com', phone: '+39 333 7654321' }))).toEqual({ ok: true });
    expect(await env.DB.prepare('SELECT email, phone FROM suppliers WHERE id=?').bind(sup).first()).toEqual({ email: null, phone: '+39 333 7654321' });
  });

  it('AC12: executed tool calls are counted, dated once, and logged without secrets; refused calls are not', async () => {
    const lines: any[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((x: unknown) => { try { lines.push(JSON.parse(String(x))); } catch { /* not JSON */ } });
    try {
      const row = async () => (await env.DB.prepare("SELECT mcp_calls, mcp_first_at FROM events WHERE id='f1'").first<any>())!;
      const before = await row(); // earlier tests already made calls on f1, so first_at may be set: it must never move
      out(await tool(token, 'get_wedding'));
      const first = (await row()).mcp_first_at;
      expect(first).toBe(before.mcp_first_at ?? first); expect(first).toBeGreaterThan(0);
      out(await tool(token, 'add_budget_line', { title: 'Cake', category: 'flowers_decor', planned_c: 50000 }));
      expect((await tool(token, 'add_moments', { moments: [{ day: '2027-06-12', start_min: 5000, len_min: 15, title: 'Late' }] })).j.result.isError).toBe(true);
      expect((await tool(token, 'no_such_tool')).j.error.code).toBe(-32602);
      await env.DB.prepare("UPDATE events SET plan='photos' WHERE id='f1'").run();
      expect((await tool(token, 'get_wedding')).j.result.isError).toBe(true);
      await env.DB.prepare("UPDATE events SET plan='full' WHERE id='f1'").run();
      const after = await row();
      expect([after.mcp_calls - before.mcp_calls, after.mcp_first_at]).toEqual([3, first]);
      const mcp = lines.filter(l => l.mcp);
      expect(mcp.map(l => [l.tool, l.ok])).toEqual([['get_wedding', true], ['add_budget_line', true], ['add_moments', false]]);
      for (const l of mcp) { expect(Object.keys(l).sort()).toEqual(['mcp', 'ms', 'ok', 'tool']); expect(l.mcp).toBe('f1'); expect(typeof l.ms).toBe('number'); }
      expect(JSON.stringify(lines)).not.toMatch(new RegExp(token + '|Cake|50000|Late'));
      // rotating the link keeps the wedding's history
      token = (await call('POST', '/event/connector', { code: FULL, body: {} })).j.url.split('/mcp/')[1];
      expect(await row()).toEqual(after);
      expect((await call('GET', '/event', { code: FULL })).j).toMatchObject({ mcp_calls: after.mcp_calls, mcp_first_at: first, mcp_used_at: null });
    } finally { spy.mockRestore(); }
  });

  it('AC9: a Photos plan keeps initialize and tools/list but every call is a readable error', async () => {
    await env.DB.prepare("UPDATE events SET plan='photos' WHERE id='f1'").run();
    try {
      expect((await rpc(token, msg('initialize', { protocolVersion: '2025-06-18' }))).status).toBe(200);
      expect((await rpc(token, msg('tools/list'))).j.result.tools).toHaveLength(22);
      const r = await tool(token, 'get_wedding');
      expect([r.status, r.j.result.isError]).toEqual([200, true]);
      expect(r.j.result.content[0].text).toContain('Full wedding');
    } finally { await env.DB.prepare("UPDATE events SET plan='full' WHERE id='f1'").run(); }
  });

  it('AC10: last used is recorded', async () => {
    const used = (await call('GET', '/event', { code: FULL })).j.mcp_used_at;
    expect(Math.abs(now() - used)).toBeLessThan(120); // written at most once a minute, and the file may run slowly;
  });

  // Seating tools
  it('seating: read with rev, move one guest, summary, backup kept, allowed fields only', async () => {
    const LONG = 'severe nut allergy, sits near the exit, needs a high chair for her toddler, arrives late';
    await call('PUT', '/event/seating', { code: FULL, body: { guests: [{ id: 'g1', name: 'Aunt May', note: '', table: 't1' }, { id: 'g2', name: 'Mum', note: LONG, table: 't2' }], tables: [{ id: 't1', name: 'Table 1', seats: 8 }, { id: 't2', name: 'Top table', seats: 4 }] } });
    const s = out(await tool(token, 'get_seating'));
    expect(s.tables.map((x: any) => x.seated)).toEqual([1, 1]);
    expect(s.rev).toMatch(/^[0-9a-f]{64}$/);
    // moving May next to Mum passes although Mum's existing note is over 80 characters
    const r = await tool(token, 'update_seating', { rev: s.rev, tables: s.tables, guests: [{ ...s.guests[0], table: 't2', seat_no: 3 }, s.guests[1]] });
    expect(r.j.result.isError).toBeUndefined();
    expect(out(r).summary.moved).toEqual(['Aunt May → Top table']);
    const row = await env.DB.prepare("SELECT seating_json, seating_prev FROM events WHERE id='f1'").first<any>();
    expect(JSON.parse(row.seating_json).guests[0]).toEqual({ id: 'g1', name: 'Aunt May', note: '', table: 't2' }); // no seat_no, no seated
    expect(JSON.parse(row.seating_json).tables[0]).toEqual({ id: 't1', name: 'Table 1', seats: 8 });
    expect(JSON.parse(row.seating_prev).guests[0].table).toBe('t1');
  });
  it('the planner: its version matches the server version, and a save from before the AI change is refused', async () => {
    const seen = (await call('GET', '/event/seating', { code: FULL })).j, mine = await revOf(seen); // the tab loads the plan
    expect(mine).toBe(out(await tool(token, 'get_seating')).rev);
    const s = out(await tool(token, 'get_seating'));
    expect(out(await tool(token, 'update_seating', { rev: s.rev, tables: s.tables, guests: [{ ...s.guests[0], table: 't1' }, s.guests[1]] })).summary.moved).toEqual(['Aunt May → Table 1']);
    const stale = { ...seen, guests: [...seen.guests, { id: 'g3', name: 'Dad', note: '', table: null }] };
    const r = await call('PUT', '/event/seating', { code: FULL, body: stale, headers: { 'if-match': mine } });
    expect([r.status, r.j.error]).toEqual([409, 'seating_changed']);
    const now2 = (await call('GET', '/event/seating', { code: FULL })).j;
    expect(now2.guests[0].table).toBe('t1'); // the AI's move survives
    expect((await call('PUT', '/event/seating', { code: FULL, body: stale, headers: { 'if-match': await revOf(now2) } })).status).toBe(200); // with the fresh version it saves
    expect((await call('PUT', '/event/seating', { code: FULL, body: seen, headers: { 'if-match': await revOf(stale) } })).status).toBe(200); // back as it was, for the tests below
  });

  it('seating: refuses a stale rev, a missing guest, overfull tables and unknown tables; the plan stays as it was', async () => {
    const s = out(await tool(token, 'get_seating'));
    const before = (await env.DB.prepare("SELECT seating_json FROM events WHERE id='f1'").first<any>()).seating_json;
    const refuse = async (args: unknown, words: string) => {
      const r = await tool(token, 'update_seating', args);
      expect(r.j.result.isError).toBe(true);
      expect(r.j.result.content[0].text).toContain(words);
    };
    await refuse({ rev: 'x'.repeat(64), tables: s.tables, guests: s.guests }, 'changed since you read it');
    await refuse({ rev: s.rev, tables: s.tables, guests: [s.guests[0]] }, 'Mum (id g2) is missing');
    await refuse({ rev: s.rev, tables: s.tables, guests: [...s.guests, { name: 'A', table: 't2' }, { name: 'B', table: 't2' }, { name: 'C', table: 't2' }] }, 'Top table has 5 guests but 4 seats');
    await refuse({ rev: s.rev, tables: s.tables, guests: [...s.guests, { name: 'Ghost', table: 't9' }] }, 'isn\'t in the plan');
    await refuse({ rev: s.rev, tables: s.tables, guests: [...s.guests, { id: 'g1', name: 'Twin' }] }, 'used twice');
    await refuse({ rev: s.rev, tables: s.tables, guests: s.guests, remove_ids: ['g1'] }, 'in remove_ids but still in the plan');
    expect((await env.DB.prepare("SELECT seating_json FROM events WHERE id='f1'").first<any>()).seating_json).toBe(before);
  });

  it('seating: a new table and its guests in one call, and a removal', async () => {
    const s = out(await tool(token, 'get_seating'));
    const r = await tool(token, 'update_seating', { rev: s.rev, tables: [...s.tables, { id: 'kids', name: 'Kids', seats: 6 }],
      guests: [s.guests[0], { name: 'Leo', table: 'kids' }, { name: 'Ava', table: 'kids' }], remove_ids: ['g2'] });
    expect(out(r).summary).toMatchObject({ added: ['Leo (Kids)', 'Ava (Kids)'], removed: ['Mum'] });
    const after = out(await tool(token, 'get_seating'));
    expect(after.tables.find((x: any) => x.id === 'kids').seated).toBe(2);
    expect(after.guests.map((g: any) => g.name)).toEqual(['Aunt May', 'Leo', 'Ava']);
  });

  it('seating: the planner\'s own PUT still saves without a rev', async () => {
    expect((await call('PUT', '/event/seating', { code: FULL, body: { guests: [], tables: [] } })).j).toEqual({ ok: true });
  });

  it('Replay: groups and media for the assistant, with no media links (Replay AC13)', async () => {
    const t = Date.parse('2027-06-12T10:00:00Z') / 1000;
    await env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, thumb_key, uploader_name, content_type, size, created_at, taken_at, taken_src) VALUES ('rp1', 'f1', 'events/f1/rp1.jpg', 'events/f1/rp1.thumb.jpg', 'Sam', 'image/jpeg', 1, ?, ?, 'exif')").bind(t + 86400, t).run();
    const before = (await env.DB.prepare("SELECT mcp_calls FROM events WHERE id='f1'").first<any>()).mcp_calls;
    const g = out(await tool(token, 'get_replay'));
    expect(g.groups.length).toBeGreaterThan(0);
    const key = g.groups.find((x: any) => x.counts.photos > 0).key;
    const m = out(await tool(token, 'get_moment_media', { key }));
    expect(m.items).toContainEqual({ id: 'rp1', kind: 'photo', taken_at: t, src: 'exif' });
    expect(JSON.stringify([g, m])).not.toMatch(/url|thumb|http/);
    expect((await env.DB.prepare("SELECT mcp_calls FROM events WHERE id='f1'").first<any>()).mcp_calls).toBe(before + 2);
  });

  it('AC11: rotate and disconnect kill the old link; a bad link is 404 in JSON-RPC shape', async () => {
    const r2 = await call('POST', '/event/connector', { code: FULL, body: {} });
    const t2 = r2.j.url.split('/mcp/')[1];
    expect(t2).not.toBe(token);
    const old = await rpc(token, msg('ping'));
    expect([old.status, old.j.jsonrpc, old.j.id, old.j.error.code]).toEqual([404, '2.0', null, -32001]);
    expect((await rpc(t2, msg('ping'))).status).toBe(200);
    // a delete request stops the link at once; restoring brings it back
    expect((await call('DELETE', '/event', { code: FULL, body: { confirm: 'DELETE' } })).status).toBe(200);
    expect((await rpc(t2, msg('ping'))).status).toBe(404);
    expect((await call('POST', '/event/restore', { code: FULL, body: {} })).status).toBe(200);
    expect((await rpc(t2, msg('ping'))).status).toBe(200);
    expect((await call('DELETE', '/event/connector', { code: FULL })).j).toEqual({ ok: true });
    expect((await call('GET', '/event', { code: FULL })).j.mcp_on).toBe(false);
    const gone = await rpc(t2, msg('ping'));
    expect([gone.status, gone.j.error.message]).toEqual([404, 'Link not recognized. Create a new one in your Toast Roll dashboard.']);
    expect((await rpc('SHORT', msg('ping'))).status).toBe(404);
    token = (await call('POST', '/event/connector', { code: FULL, body: {} })).j.url.split('/mcp/')[1];
  });

  it('AC11: twenty-one misses from one IP in a minute hit the failed-code limit', async () => {
    const miss = () => rpc('ABCDEFGHJKMNPQRSTUVWXYZ2', msg('ping'), { 'cf-connecting-ip': '10.9.9.9' });
    for (let i = 0; i < 20; i++) expect((await miss()).status).toBe(404);
    const r = await miss();
    expect([r.status, r.j.error.message]).toEqual([429, 'Too many attempts. Wait a minute and try again.']);
  });

  it('AC3: the Worker, not the asset handler, answers /mcp/*, and exception logs never carry the token', async () => {
    const e = { ASSETS: { fetch: async () => new Response('<html></html>') } } as unknown as Env; // no DB: a POST throws inside handleMcp
    const g = await worker.fetch(new Request('http://x/mcp/ABCDEFGHJKMNPQRSTUVWXYZ2'), e);
    expect([g.status, g.headers.get('x-frame-options'), g.headers.get('cache-control')]).toEqual([405, 'DENY', 'no-store']);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const p = await worker.fetch(new Request('http://x/mcp/ABCDEFGHJKMNPQRSTUVWXYZ2', { method: 'POST', body: '{}' }), e);
      expect(p.status).toBe(500);
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0][0]).toContain('/mcp/*');
      expect(log.mock.calls[0][0]).not.toContain('ABCDEFGHJKMNPQRSTUVWXYZ2');
    } finally { log.mockRestore(); }
  });
});

// Two-step shift_plan and undo_shift: plan 2026-11-24-connector-oauth-muse, Task 6
describe('two-step shift and undo', { timeout: 60_000 }, () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const CODE = 'ABCDEFGHJKMN', STALE = 'The plan changed since the preview, or this confirm was already used or expired. Preview again.';
  const NEXT = 'Nothing has changed yet. Show the couple this preview, then call again with the same arguments and confirm. Make the second call only after the couple says yes.';
  const call = async (method: string, path: string, body?: unknown) => {
    const req = new Request('http://app/api' + path, { method, headers: { authorization: 'Bearer ' + CODE, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  let seq = 0, token = '', m1 = '', m2 = '', sup = '';
  const tool = async (name: string, args?: unknown) => {
    const r = await handleMcp(new Request('http://app/mcp/' + token, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, ...(args !== undefined && { arguments: args }) } }) }), env);
    return (await r.json() as any).result as { isError?: boolean; content: { text: string }[] };
  };
  const out = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text);
  const start = async (id: string) => (await env.DB.prepare('SELECT start_min FROM moments WHERE id=?').bind(id).first<any>()).start_min;
  const undoJson = async () => (await env.DB.prepare("SELECT undo_json FROM events WHERE id='s6'").first<any>()).undo_json;
  const rl = async (key: string) => (await env.DB.prepare('SELECT count FROM rl WHERE key=?').bind(key).first<any>())?.count ?? 0;
  const refused = (r: { isError?: boolean; content: { text: string }[] }) => { expect(r.isError).toBe(true); expect(r.content[0].text).toContain(STALE); };
  const ARGS = () => ({ moment_id: m1, mins: 15 });
  const reset = async () => {
    await env.DB.batch([
      env.DB.prepare('UPDATE moments SET start_min=900 WHERE id=?').bind(m1), env.DB.prepare('UPDATE moments SET start_min=1000 WHERE id=?').bind(m2),
      env.DB.prepare("UPDATE events SET undo_json=NULL WHERE id='s6'"), env.DB.prepare("DELETE FROM rl WHERE key LIKE 'shift:%' OR key LIKE 'semail:%'"),
    ]);
  };

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz, venue, home_cur) VALUES ('s6', 'Tim & Kylie', '2027-06-12', 'a@x', ?, 'ABCDEFGH', 0, 1, ?, 'full', 'Europe/Rome', 'Villa Rosa', 'EUR')").bind(await hmacHex('pep', CODE), now() + 86400 * 400).run();
    token = (await call('POST', '/event/connector', {})).j.url.split('/mcp/')[1];
    [m1, m2] = (await call('POST', '/event/day/moments', { moments: [{ day: '2027-06-12', start_min: 900, len_min: 30, title: 'Ceremony' }, { day: '2027-06-12', start_min: 1000, len_min: 60, title: 'Dinner' }] })).j.ids;
    sup = (await call('POST', '/event/day/suppliers', { name: 'DJ Mike', role: 'dj', lang: 'en', phone: '+39 333 1234567' })).j.id;
    await env.DB.prepare("UPDATE suppliers SET shared_at=1, email='dj@x.co' WHERE id=?").bind(sup).run();
    await env.DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?, ?, '')").bind(m1, sup).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('link path preview first', async () => {
    await reset();
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((x: unknown) => { lines.push(String(x)); });
    try {
      const r = await tool('shift_plan', ARGS());
      expect(r.isError).toBeUndefined();
      const o = out(r);
      expect(Object.keys(o).sort()).toEqual(['confirm', 'next', 'preview']);
      expect(o.next).toBe(NEXT);
      expect(typeof o.confirm).toBe('string');
      expect(o.preview.moves).toEqual([{ id: m1, title: 'Ceremony', from_min: 900, to_min: 915 }, { id: m2, title: 'Dinner', from_min: 1000, to_min: 1015 }]);
      expect(o.preview.emails).toEqual([{ supplier_id: sup, name: 'DJ Mike' }]);
      expect([await start(m1), await start(m2), await undoJson()]).toEqual([900, 1000, null]);
      expect([await rl('semail:s6'), await rl('shift:s6')]).toEqual([0, 0]);
      expect(lines.join('\n')).not.toContain('dev_email');
      expect(lines.join('\n')).not.toContain(o.confirm);
      // only the hash of the confirm is stored
      const row = await env.DB.prepare("SELECT * FROM confirms WHERE event_id='s6' AND used_at IS NULL").first<any>();
      expect(row).toMatchObject({ tool: 'shift_plan' });
      expect(JSON.stringify(row)).not.toContain(o.confirm);
      expect(row.expires_at - now()).toBeGreaterThan(590); expect(row.expires_at - now()).toBeLessThanOrEqual(600);
    } finally { spy.mockRestore(); }
  });

  it('confirm runs shift', async () => {
    await reset();
    const { confirm } = out(await tool('shift_plan', ARGS()));
    const r = await tool('shift_plan', { ...ARGS(), confirm });
    expect(r.isError).toBeUndefined();
    const o = out(r);
    expect(o.moved).toEqual([m1, m2]);
    expect(o.notify).toEqual([{ supplier_id: sup, name: 'DJ Mike', emailed: true }]);
    expect([await start(m1), await start(m2)]).toEqual([915, 1015]);
    expect([await rl('semail:s6'), await rl('shift:s6')]).toEqual([1, 1]);
  });

  it('confirm with changed args refused', async () => {
    await reset();
    const { confirm } = out(await tool('shift_plan', ARGS()));
    refused(await tool('shift_plan', { ...ARGS(), mins: 20, confirm }));
    refused(await tool('shift_plan', { ...ARGS(), confirm })); // a refused confirm is used up
    const c2 = out(await tool('shift_plan', ARGS())).confirm;
    refused(await tool('undo_shift', { confirm: c2 })); // another tool's confirm
    refused(await tool('shift_plan', { ...ARGS(), confirm: 'not-a-real-confirm' }));
    refused(await tool('shift_plan', { ...ARGS(), confirm: 42 }));
    expect([await start(m1), await start(m2), await rl('semail:s6')]).toEqual([900, 1000, 0]);
  });

  it('confirm after plan change refused', async () => {
    await reset();
    const { confirm } = out(await tool('shift_plan', ARGS()));
    expect((await call('PATCH', '/event/day/moments/' + m2, { start_min: 1010 })).status).toBe(200);
    refused(await tool('shift_plan', { ...ARGS(), confirm }));
    expect([await start(m1), await start(m2), await rl('semail:s6')]).toEqual([900, 1010, 0]);
    // a change to who would be emailed counts too
    await call('PATCH', '/event/day/moments/' + m2, { start_min: 1000 });
    const c2 = out(await tool('shift_plan', ARGS())).confirm;
    await env.DB.prepare("UPDATE suppliers SET email=NULL WHERE id=?").bind(sup).run();
    try { refused(await tool('shift_plan', { ...ARGS(), confirm: c2 })); }
    finally { await env.DB.prepare("UPDATE suppliers SET email='dj@x.co' WHERE id=?").bind(sup).run(); }
    expect(await start(m1)).toBe(900);
  });

  it('confirm reused refused', async () => {
    await reset();
    const { confirm } = out(await tool('shift_plan', ARGS()));
    expect((await tool('shift_plan', { ...ARGS(), confirm })).isError).toBeUndefined();
    refused(await tool('shift_plan', { ...ARGS(), confirm }));
    expect([await start(m1), await rl('semail:s6')]).toEqual([915, 1]);
  });

  it('confirm reused after undo refused', async () => {
    await reset();
    const { confirm } = out(await tool('shift_plan', ARGS()));
    expect((await tool('shift_plan', { ...ARGS(), confirm })).isError).toBeUndefined();
    const u = out(await tool('undo_shift'));
    expect((await tool('undo_shift', { confirm: u.confirm })).isError).toBeUndefined();
    expect([await start(m1), await undoJson()]).toEqual([900, null]); // the plan is back to what the first preview saw
    refused(await tool('shift_plan', { ...ARGS(), confirm }));
    expect([await start(m1), await rl('semail:s6')]).toEqual([900, 2]);
  });

  it('expired confirm refused', async () => {
    await reset();
    const { confirm } = out(await tool('shift_plan', ARGS()));
    await env.DB.prepare("UPDATE confirms SET expires_at=? WHERE event_id='s6' AND used_at IS NULL").bind(now() - 1).run();
    refused(await tool('shift_plan', { ...ARGS(), confirm }));
    expect([await start(m1), await rl('semail:s6')]).toEqual([900, 0]);
  });

  it('preview does not count toward shift limit', async () => {
    await reset();
    for (let i = 0; i < 31; i++) expect((await tool('shift_plan', ARGS())).isError).toBeUndefined();
    expect(await rl('shift:s6')).toBe(0);
    expect((await tool('undo_shift')).content[0].text).toContain('nothing_to_undo'); // undo preview still says when there is nothing
  });

  it('undo_shift two-step', async () => {
    await reset();
    await tool('shift_plan', { ...ARGS(), confirm: out(await tool('shift_plan', ARGS())).confirm });
    const before = await undoJson();
    const p = out(await tool('undo_shift'));
    expect(p.next).toBe(NEXT);
    expect(p.preview).toEqual({ moves: [{ id: m1, title: 'Ceremony', from_min: 915, to_min: 900 }, { id: m2, title: 'Dinner', from_min: 1015, to_min: 1000 }], emails: [{ supplier_id: sup, name: 'DJ Mike' }] });
    expect([await start(m1), await undoJson(), await rl('semail:s6')]).toEqual([915, before, 1]);
    const r = out(await tool('undo_shift', { confirm: p.confirm }));
    expect(r.notify).toEqual([{ supplier_id: sup, name: 'DJ Mike', emailed: true }]);
    expect([await start(m1), await start(m2), await undoJson(), await rl('semail:s6')]).toEqual([900, 1000, null, 2]);
  });

  it('dashboard shift route unchanged without dry', async () => {
    await reset();
    const s = await call('POST', '/event/day/shift', { moment_id: m1, mins: 15 });
    expect(s.status).toBe(200);
    expect(s.j.moved).toEqual([m1, m2]);
    expect(s.j.notify).toHaveLength(1);
    expect(s.j).toHaveProperty('clashes'); expect(s.j).toHaveProperty('absorbed'); expect(s.j).toHaveProperty('left');
    expect([await start(m1), await rl('shift:s6'), await rl('semail:s6')]).toEqual([915, 1, 1]);
    const u = await call('POST', '/event/day/undo', {});
    expect([u.status, u.j.moved, u.j.clashes]).toEqual([200, [m1, m2], []]);
    expect([await start(m1), await undoJson()]).toEqual([900, null]);
    // dry on the API writes nothing and returns the preview with its fingerprint
    const d = await call('POST', '/event/day/shift', { moment_id: m1, mins: 15, dry: true });
    expect(d.j.preview.moves).toHaveLength(2);
    expect(d.j.fp).toMatch(/^[0-9a-f]{64}$/);
    expect([await start(m1), await rl('shift:s6'), await rl('semail:s6')]).toEqual([900, 1, 2]);
  });
});
