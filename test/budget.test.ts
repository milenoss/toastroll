import { describe, it, expect, afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';

describe('budget api', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', R2_ACCOUNT_ID: 'acct', R2_BUCKET: 'bkt', R2_ACCESS_KEY_ID: 'ak', R2_SECRET_ACCESS_KEY: 'sk' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    // unpaid events: plan and paid_at stay NULL
    for (const [id, code] of [['bu1', 'BUDGETCODE23'], ['bu2', 'BUDGETCODE24']])
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0)").bind(id, await hmacHex('pep', code), 'G' + id).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const A = 'BUDGETCODE23', B = 'BUDGETCODE24';
  const call = async (code: string, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { authorization: 'Bearer ' + code, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const get = async (code = A) => (await call(code, 'GET', '/event/budget')).j;
  const line = async (b: object = {}, code = A) => (await call(code, 'POST', '/event/budget/lines', { title: 'Dress', ...b })).j.id as string;
  // R2 over the S3 API goes through global fetch (aws4fetch): stub it for every test
  let putStatus = 200, puts: string[] = [], onPut: ((r: Request) => Promise<void>) | null = null;
  let spy: ReturnType<typeof vi.spyOn>, fxDown = false, fxCalls = 0;
  beforeEach(() => {
    fxDown = false; fxCalls = 0;
    putStatus = 200; puts = []; onPut = null;
    const real = globalThis.fetch;
    spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      const r = new Request(input, init);
      if (r.url.includes('api.frankfurter.dev')) {
        fxCalls++;
        if (fxDown) throw new Error('down');
        return Response.json({ date: '2026-11-02', rates: { GBP: 0.85 } });
      }
      if (!r.url.includes('.r2.cloudflarestorage.com')) return real(input, init);
      if (r.method === 'PUT') { puts.push(r.url); await onPut?.(r); }
      return new Response(null, { status: putStatus });
    });
  });
  afterEach(() => spy.mockRestore());
  beforeEach(async () => {
    await env.DB.batch([env.DB.prepare('DELETE FROM budget_lines'), env.DB.prepare('DELETE FROM payments'), env.DB.prepare('DELETE FROM receipts'), env.DB.prepare('UPDATE events SET home_cur=NULL, undo_json=NULL')]);
  });

  it('unpaid event can create a line and read it back', async () => {
    const r = await call(A, 'POST', '/event/budget/lines', { title: 'Dress', category: 'attire', cur: 'GBP', planned_c: 220000 });
    expect(r.status).toBe(200);
    const g = await get();
    expect(g.lines).toEqual([{ id: r.j.id, supplier_id: null, title: 'Dress', category: 'attire', cur: 'GBP', planned_c: 220000, actual_c: null, note: null }]);
    expect(g).toMatchObject({ home_cur: null, email: 'a@x', payments: [], receipts: [], rates: expect.anything() });
  });
  it('validation', async () => {
    const bad = async (b: object) => expect((await call(A, 'POST', '/event/budget/lines', { title: 'x', ...b })).status).toBe(400);
    await bad({ title: '' }); await bad({ cur: 'XYZ' }); await bad({ planned_c: 1.5 }); await bad({ planned_c: 1e12 + 1 }); await bad({ category: 'nope' });
    const id = await line();
    for (const b of [{ amount_c: 0 }, { amount_c: 5, due: '2027-02-30' }])
      expect((await call(A, 'POST', '/event/budget/payments', { line_id: id, ...b })).status).toBe(400);
  });
  it('caps', async () => {
    await env.DB.batch(Array.from({ length: 200 }, (_, i) => env.DB.prepare("INSERT INTO budget_lines (id, event_id, title) VALUES (?, 'bu1', 'x')").bind('l' + i)));
    expect((await call(A, 'POST', '/event/budget/lines', { title: 'x' })).status).toBe(409);
    await env.DB.prepare('DELETE FROM budget_lines').run();
    const id = await line();
    for (let i = 0; i < 20; i++) expect((await call(A, 'POST', '/event/budget/payments', { line_id: id, amount_c: 1 })).status).toBe(200);
    expect((await call(A, 'POST', '/event/budget/payments', { line_id: id, amount_c: 1 })).status).toBe(409);
  });
  it('cross-event 404', async () => {
    const id = await line(), p = (await call(A, 'POST', '/event/budget/payments', { line_id: id, amount_c: 1 })).j.id;
    expect((await call(B, 'PATCH', `/event/budget/lines/${id}`, { title: 'y' })).status).toBe(404);
    expect((await call(B, 'DELETE', `/event/budget/lines/${id}`)).status).toBe(404);
    expect((await call(B, 'PATCH', `/event/budget/payments/${p}`, { amount_c: 2 })).status).toBe(404);
    expect((await call(B, 'DELETE', `/event/budget/payments/${p}`)).status).toBe(404);
    expect((await call(B, 'POST', '/event/budget/payments', { line_id: id, amount_c: 1 })).status).toBe(404);
  });
  it('currency change', async () => {
    const id = await line({ cur: 'GBP', planned_c: 100 });
    expect((await call(A, 'PATCH', `/event/budget/lines/${id}`, { cur: 'JPY' })).status).toBe(400);
    expect((await call(A, 'PATCH', `/event/budget/lines/${id}`, { cur: 'JPY', planned_c: 100, actual_c: null })).status).toBe(200);
    expect((await get()).lines[0]).toMatchObject({ cur: 'JPY', planned_c: 100 });
    await call(A, 'POST', '/event/budget/payments', { line_id: id, amount_c: 5 });
    const r = await call(A, 'PATCH', `/event/budget/lines/${id}`, { cur: 'USD', planned_c: 1, actual_c: 1 });
    expect([r.status, r.j.message]).toEqual([409, 'Remove its payments first, or keep the currency.']);
  });
  it('currency change from a null-cur line uses the effective currency', async () => {
    const withPay = await line(), none = await line();
    await call(A, 'POST', '/event/budget/payments', { line_id: withPay, amount_c: 5 });
    expect((await call(A, 'PATCH', `/event/budget/lines/${withPay}`, { cur: 'GBP', planned_c: 1, actual_c: 1 })).status).toBe(409);
    expect((await call(A, 'PATCH', `/event/budget/lines/${none}`, { cur: 'GBP' })).status).toBe(400);
    expect((await call(A, 'PATCH', `/event/budget/lines/${withPay}`, { cur: 'USD' })).status).toBe(200); // same as effective
  });
  it('paid toggle', async () => {
    const id = await line(), p = (await call(A, 'POST', '/event/budget/payments', { line_id: id, label: 'Deposit', amount_c: 5, due: '2027-03-01' })).j.id;
    await call(A, 'PATCH', `/event/budget/payments/${p}`, { paid: true });
    expect(typeof (await get()).payments[0].paid_at).toBe('number');
    await call(A, 'PATCH', `/event/budget/payments/${p}`, { paid: false });
    expect((await get()).payments[0]).toMatchObject({ paid_at: null, label: 'Deposit', due: '2027-03-01' });
  });
  it('home currency', async () => {
    const id = await line();
    expect((await get()).lines[0].cur).toBeNull();
    expect((await call(A, 'PUT', '/event/budget/home', { cur: '??' })).status).toBe(400);
    expect((await call(A, 'PUT', '/event/budget/home', { cur: 'GBP' })).status).toBe(200);
    const g = await get();
    expect([g.home_cur, g.lines.find((l: any) => l.id === id).cur]).toEqual(['GBP', 'GBP']);
  });
  it('line delete removes its payments, queues receipts, keeps undo_json', async () => {
    const id = await line();
    await call(A, 'POST', '/event/budget/payments', { line_id: id, amount_c: 5 });
    await env.DB.batch([
      env.DB.prepare("UPDATE events SET undo_json='U', bytes_reserved=1000 WHERE id='bu1'"),
      env.DB.prepare("INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at) VALUES ('r1','bu1',?,'k1','a.pdf','application/pdf',400,100)").bind(id)]);
    expect((await call(A, 'DELETE', `/event/budget/lines/${id}`)).status).toBe(200);
    const g = await get();
    expect([g.lines, g.payments, g.receipts]).toEqual([[], [], []]);
    expect(await env.DB.prepare("SELECT undo_json, bytes_reserved FROM events WHERE id='bu1'").first()).toEqual({ undo_json: 'U', bytes_reserved: 600 });
    expect(await env.DB.prepare("SELECT not_before FROM pending_deletes WHERE r2_key='k1'").first()).toEqual({ not_before: 100 + 31 * 86400 });
  });
  describe('supplier hooks', () => {
    const sup = async (b: object = {}) => (await call(A, 'POST', '/event/day/suppliers', { name: 'Lumen', role: 'photographer', lang: 'it', ...b })).j;
    const lines = async () => (await get()).lines;
    beforeEach(async () => { await env.DB.batch([env.DB.prepare('DELETE FROM tasks'), env.DB.prepare('DELETE FROM suppliers')]); });
    it('supplier create makes a line', async () => {
      const s = await sup();
      expect(await lines()).toMatchObject([{ supplier_id: s.id, title: 'Lumen', category: 'photo_video' }]);
    });
    it('at 200 lines the supplier is still created without a line', async () => {
      await env.DB.batch(Array.from({ length: 200 }, (_, i) => env.DB.prepare("INSERT INTO budget_lines (id, event_id, title) VALUES (?, 'bu1', 'x')").bind('c' + i)));
      const s = await sup();
      expect(s.id).toBeTruthy();
      expect(await lines()).toHaveLength(200);
      expect((await call(A, 'GET', '/event/day')).j.suppliers).toHaveLength(1);
    });
    it('rename follows only an untouched title', async () => {
      const s = await sup();
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { name: 'Lumen Photo' });
      const l = (await lines())[0];
      expect(l.title).toBe('Lumen Photo');
      await call(A, 'PATCH', `/event/budget/lines/${l.id}`, { title: 'Photos' });
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { name: 'Lumen Studio' });
      expect((await lines())[0].title).toBe('Photos');
    });
    it('supplier delete unlinks', async () => {
      const s = await sup(), l = (await lines())[0];
      await call(A, 'POST', '/event/budget/payments', { line_id: l.id, amount_c: 5 });
      expect((await call(A, 'DELETE', `/event/day/suppliers/${s.id}`)).status).toBe(200);
      const g = await get();
      expect(g.lines).toMatchObject([{ id: l.id, supplier_id: null }]);
      expect(g.payments).toHaveLength(1);
    });
    it('deleted supplier line stays deleted', async () => {
      const s = await sup(), l = (await lines())[0];
      await call(A, 'DELETE', `/event/budget/lines/${l.id}`);
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { name: 'Other' });
      expect(await lines()).toEqual([]);
    });
    it('price field', async () => {
      const s = await sup();
      expect((await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: 340000, price_cur: 'EUR' })).status).toBe(200);
      expect(await lines()).toMatchObject([{ actual_c: 340000, cur: 'EUR' }]);
      expect((await call(A, 'GET', '/event/day')).j.suppliers[0]).toMatchObject({ price_c: 340000, price_cur: 'EUR' });
    });
    it('price: currency change clears planned, blocked by payments, null clears, creates when missing', async () => {
      const s = await sup(), l = (await lines())[0];
      await call(A, 'PATCH', `/event/budget/lines/${l.id}`, { cur: 'GBP', planned_c: 100, actual_c: 90 });
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: 50, price_cur: 'EUR' });
      expect(await lines()).toMatchObject([{ cur: 'EUR', planned_c: null, actual_c: 50 }]);
      await call(A, 'POST', '/event/budget/payments', { line_id: l.id, amount_c: 5 });
      expect((await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: 60, price_cur: 'USD' })).status).toBe(409);
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: null });
      expect((await lines())[0].actual_c).toBeNull();
      await call(A, 'DELETE', `/event/budget/lines/${l.id}`);
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: null });
      expect(await lines()).toEqual([]);
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: 700, price_cur: 'USD' });
      expect(await lines()).toMatchObject([{ supplier_id: s.id, title: 'Lumen', actual_c: 700, cur: 'USD' }]);
    });
    it('price saved before a home currency keeps its currency', async () => {
      await env.DB.prepare("UPDATE events SET home_cur=NULL WHERE id='bu1'").run();
      const s = await sup(), l = (await lines())[0];
      expect(l.cur).toBeNull();
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: 340000, price_cur: 'USD' });
      expect((await lines())[0].cur).toBe('USD');
      await call(A, 'PUT', '/event/budget/home', { cur: 'GBP' });
      expect((await lines()).find((x: any) => x.id === l.id)).toMatchObject({ cur: 'USD', actual_c: 340000 });
    });
    it('supplier page has no budget fields', async () => {
      await env.DB.prepare("UPDATE events SET plan='full' WHERE id='bu1'").run();
      const s = await sup({ name: 'Pub' });
      await call(A, 'PATCH', `/event/day/suppliers/${s.id}`, { price_c: 100, price_cur: 'EUR' });
      const r = await handleApi(new Request('http://x/api/s/' + s.token), env);
      const body = JSON.stringify(await r.json());
      expect(body).toContain('Pub');
      for (const k of ['planned_c', 'actual_c', 'amount_c', 'home_cur', 'budget', 'price']) expect(body).not.toContain(k);
      await env.DB.prepare("UPDATE events SET plan=NULL WHERE id='bu1'").run();
    });
  });
  describe('receipts', () => {
    const PDF = new TextEncoder().encode('%PDF-1.4 hello');
    beforeEach(async () => {
      await env.DB.batch([env.DB.prepare('DELETE FROM rl'), env.DB.prepare('UPDATE events SET bytes_reserved=0')]);
    });
    const up = async (lineId: string, body: BodyInit = PDF, code = A, headers: Record<string, string> = {}) => {
      const req = new Request(`http://x/api/event/budget/lines/${lineId}/receipts`, { method: 'POST', body,
        headers: { authorization: 'Bearer ' + code, 'content-type': 'application/pdf', 'x-file-name': encodeURIComponent('Invoice 1.pdf'), ...headers } });
      const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
      return { status: r.status, j: (await r.json()) as any, req };
    };
    const bytes = async () => (await env.DB.prepare("SELECT bytes_reserved b FROM events WHERE id='bu1'").first<{ b: number }>())!.b;

    it('uploads a PDF', async () => {
      const id = await line(), r = await up(id);
      expect(r.status).toBe(200);
      expect((await get()).receipts).toEqual([expect.objectContaining({ id: r.j.id, line_id: id, name: 'Invoice 1.pdf', content_type: 'application/pdf', size: PDF.length })]);
      expect(await bytes()).toBe(PDF.length);
      expect(puts).toHaveLength(1);
      expect(puts[0]).toMatch(/events\/bu1\/[0-9a-v]{10}\w+\.receipt\.pdf$/);
      const v = await call(A, 'GET', `/event/budget/receipts/${r.j.id}`);
      expect(v.status).toBe(200);
      const u = new URL(v.j.url);
      expect([u.searchParams.get('X-Amz-Expires'), u.searchParams.get('response-content-type'), u.searchParams.get('response-content-disposition')])
        .toEqual(['300', 'application/pdf', 'inline; filename="Invoice 1.pdf"']);
    });
    it('sniffs the type and survives a bad file name', async () => {
      const id = await line();
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
      const heic = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode('ftypheic')]);
      const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
      const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
      for (const b of [png, heic, webp, jpg]) expect((await up(id, b, A, { 'x-file-name': '%E0%A4%A' })).status).toBe(200);
      const rs = (await get()).receipts;
      expect(rs.map((r: any) => r.content_type)).toEqual(['image/png', 'image/heic', 'image/webp', 'image/jpeg']);
      expect(rs.every((r: any) => r.name === 'receipt')).toBe(true);
      expect(puts.map(u => u.split('.').pop())).toEqual(['png', 'heic', 'webp', 'jpg']);
    });
    it('rejects an exe and a big file', async () => {
      const id = await line();
      const exe = await up(id, new TextEncoder().encode('MZ\x90\0'));
      expect([exe.status, exe.j.message]).toEqual([415, 'Add a photo or a PDF.']);
      const big = await up(id, PDF, A, { 'content-length': '12000000' });
      expect([big.status, big.j.message]).toEqual([413, 'Files can be up to 10 MB.']);
      expect(big.req.bodyUsed).toBe(false);
      const huge = await up(id, new Uint8Array(10_000_001).fill(0x25));
      expect(huge.status).toBe(413);
      expect([puts.length, await bytes()]).toEqual([0, 0]);
    });
    it('full storage', async () => {
      const id = await line();
      await env.DB.prepare("UPDATE events SET bytes_reserved=100e9 WHERE id='bu1'").run();
      const r = await up(id);
      expect([r.status, r.j.message, puts.length]).toEqual([413, 'Your storage is full.', 0]);
    });
    it('failed R2 PUT gives the bytes back', async () => {
      const id = await line(); putStatus = 500;
      const r = await up(id);
      expect([r.status, r.j.message]).toEqual([502, "Couldn't save that file. Try again."]);
      expect([await bytes(), (await get()).receipts]).toEqual([0, []]);
    });
    it('delete queues the key and releases bytes', async () => {
      const id = await line(), r = await up(id);
      const row = (await env.DB.prepare('SELECT r2_key, created_at FROM receipts WHERE id=?').bind(r.j.id).first<any>())!;
      expect((await call(B, 'DELETE', `/event/budget/receipts/${r.j.id}`)).status).toBe(404);
      expect((await call(A, 'DELETE', `/event/budget/receipts/${r.j.id}`)).j).toEqual({ ok: true });
      expect((await get()).receipts).toEqual([]);
      expect(await env.DB.prepare('SELECT not_before FROM pending_deletes WHERE r2_key=?').bind(row.r2_key).first()).toEqual({ not_before: row.created_at + 31 * 86400 });
      expect(await bytes()).toBe(0);
      expect((await call(A, 'DELETE', `/event/budget/receipts/${r.j.id}`)).status).toBe(404);
    });
    it('two deletes of one receipt at once give its space back once', async () => {
      const id = await line(), r = await up(id);
      await env.DB.prepare("UPDATE events SET bytes_reserved=bytes_reserved+1000 WHERE id='bu1'").run(); // other files on the album
      await Promise.all([call(A, 'DELETE', `/event/budget/receipts/${r.j.id}`), call(A, 'DELETE', `/event/budget/receipts/${r.j.id}`)]);
      expect(await bytes()).toBe(1000);
    });
    it('line delete releases its receipts', async () => {
      const id = await line(), r = await up(id);
      const row = (await env.DB.prepare('SELECT r2_key, created_at FROM receipts WHERE id=?').bind(r.j.id).first<any>())!;
      expect((await call(A, 'DELETE', `/event/budget/lines/${id}`)).status).toBe(200);
      expect(await env.DB.prepare('SELECT not_before FROM pending_deletes WHERE r2_key=?').bind(row.r2_key).first()).toEqual({ not_before: row.created_at + 31 * 86400 });
      expect([await bytes(), (await get()).receipts]).toEqual([0, []]);
    });
    it('caps', async () => {
      const id = await line(), other = await line();
      await env.DB.batch(Array.from({ length: 10 }, (_, i) => env.DB.prepare("INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at) VALUES (?, 'bu1', ?, ?, 'a', 'application/pdf', 1, 1)").bind('c' + i, id, 'kc' + i)));
      expect((await up(id)).status).toBe(409);
      expect((await up(other)).status).toBe(200);
      await env.DB.batch(Array.from({ length: 89 }, (_, i) => env.DB.prepare("INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at) VALUES (?, 'bu1', ?, ?, 'a', 'application/pdf', 1, 1)").bind('d' + i, 'x' + i, 'kd' + i)));
      expect((await up(other)).status).toBe(409);
      expect(puts).toHaveLength(1);
    });
    it('cross-event', async () => {
      const id = await line(), r = await up(id);
      expect((await up(id, PDF, B)).status).toBe(404);
      expect((await call(B, 'GET', `/event/budget/receipts/${r.j.id}`)).status).toBe(404);
      expect(puts).toHaveLength(1);
    });
    it('insert race: line deleted during the PUT queues the key and gives the bytes back', async () => {
      const id = await line();
      await env.DB.prepare("UPDATE events SET bytes_reserved=777 WHERE id='bu1'").run();
      let createdAt = 0;
      onPut = async r => {
        createdAt = Number(r.headers.get('x-amz-meta-created-at'));
        await env.DB.prepare('DELETE FROM budget_lines WHERE id=?').bind(id).run();
      };
      const r = await up(id);
      expect(r.status).toBe(404);
      expect(puts).toHaveLength(1);
      expect((await env.DB.prepare('SELECT COUNT(*) n FROM receipts').first<{ n: number }>())!.n).toBe(0);
      const key = decodeURIComponent(new URL(puts[0]).pathname.replace('/bkt/', ''));
      expect(createdAt).toBeGreaterThan(0);
      expect(await env.DB.prepare('SELECT not_before FROM pending_deletes WHERE r2_key=?').bind(key).first()).toEqual({ not_before: createdAt + 31 * 86400 });
      expect(await bytes()).toBe(777);
    });
    it('insert race: unknown line is 404 before any PUT', async () => {
      expect((await up('nope')).status).toBe(404);
      expect(puts).toHaveLength(0);
    });
  });
  it('GET budget returns rates', async () => {
    await env.DB.prepare('DELETE FROM fx').run();
    expect((await get()).rates.rates.GBP).toBe(0.85);
    expect((await env.DB.prepare('SELECT day FROM fx WHERE id=1').first<any>()).day).toBe('2026-11-02');
    await get();
    expect(fxCalls).toBe(1);
  });
  it('rates down', async () => {
    await env.DB.prepare('DELETE FROM fx').run();
    fxDown = true;
    const r = await call(A, 'GET', '/event/budget');
    expect(r.status).toBe(200);
    expect(r.j.rates).toBeNull();
  });

  it('cron scrub removes budget rows and reminders; STALE skips events with receipts', async () => {
    const { runCron } = await import('../src/worker/cron');
    const DB = env.DB;
    await DB.batch([
      DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, home_cur) VALUES ('old1', 'X & Y', '2020-01-01', 'x@x', 'h1', 'Gold1', 0, 'EUR')"),
      DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, home_cur) VALUES ('old2', 'X & Y', '2020-01-01', 'x@x', 'h2', 'Gold2', 0, 'EUR')"),
      ...['old1', 'old2'].flatMap(e => [
        DB.prepare('INSERT INTO budget_lines (id, event_id, title) VALUES (?, ?, ?)').bind('l' + e, e, 'x'),
        DB.prepare('INSERT INTO payments (id, event_id, line_id, label, amount_c) VALUES (?, ?, ?, ?, 1)').bind('p' + e, e, 'l' + e, ''),
        DB.prepare("INSERT INTO reminders VALUES (?, 'r30', 1)").bind(e),
      ]),
      DB.prepare("INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at) VALUES ('rc','old2','lold2','k','a','application/pdf',1,1)"),
    ]);
    await runCron({ ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env);
    const n = async (t: string, e: string) => (await DB.prepare(`SELECT COUNT(*) n FROM ${t} WHERE event_id=?`).bind(e).first<{ n: number }>())!.n;
    for (const t of ['budget_lines', 'payments']) expect([t, await n(t, 'old1'), await n(t, 'old2')]).toEqual([t, 0, 1]);
    expect([await n('reminders', 'old1'), await n('reminders', 'old2')]).toEqual([0, 2]); // old2 keeps r30 and gets the u30 warning
    expect(await DB.prepare("SELECT home_cur, deleted_at IS NOT NULL d FROM events WHERE id='old1'").first()).toEqual({ home_cur: null, d: 1 });
    expect(await DB.prepare("SELECT deleted_at FROM events WHERE id='old2'").first()).toEqual({ deleted_at: null });
  });

  describe('payment reminders', () => {
    it('reminderKinds windows', async () => {
      const { reminderKinds } = await import('../src/worker/cron');
      const now = Date.parse('2026-11-02T10:00:00Z') / 1000;
      const k = (due: string, tz: string | null = 'Europe/Rome', t = now) => reminderKinds([{ payment_id: 'p', due, tz }], t).map(r => r.kind);
      expect(k('2026-11-09')).toEqual(['pay:p:2026-11-09:7']);
      expect(k('2026-11-03')).toEqual(['pay:p:2026-11-03:1']);
      expect(k('2026-11-02')).toEqual(['pay:p:2026-11-02:1']);
      expect(k('2026-11-10')).toEqual([]);
      expect(k('2026-11-01')).toEqual([]);
      expect(k('2026-11-03', 'Not/AZone')).toEqual(['pay:p:2026-11-03:1']);
      expect(k('2026-11-03', null)).toEqual(['pay:p:2026-11-03:1']);
    });
    it('tz edge', async () => {
      const { reminderKinds } = await import('../src/worker/cron');
      expect(reminderKinds([{ payment_id: 'p', due: '2026-11-04', tz: 'Asia/Kolkata' }], Date.parse('2026-11-02T23:30:00Z') / 1000)).toEqual([{ payment_id: 'p', kind: 'pay:p:2026-11-04:1' }]);
    });
    it('cron sends once, re-arms on a new date', async () => {
      const { runCron } = await import('../src/worker/cron');
      const cronEnv = { ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env;
      const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
      const pays = async () => (await env.DB.prepare("SELECT kind FROM reminders WHERE event_id='bu1' AND kind LIKE 'pay:%' ORDER BY kind").all<{ kind: string }>()).results.map(r => r.kind);
      await env.DB.prepare("DELETE FROM reminders WHERE kind LIKE 'pay:%'").run();
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const id = await line({ title: 'Florist', cur: 'GBP' });
        const p = (await call(A, 'POST', '/event/budget/payments', { line_id: id, label: 'Deposit', amount_c: 50000, due: day(5) })).j.id;
        await runCron(cronEnv);
        expect(await pays()).toEqual([`pay:${p}:${day(5)}:7`]);
        const mail = log.mock.calls.map(c => String(c[0])).find(c => c.includes('Payment reminder'))!;
        expect(mail).toContain('to Florist (Deposit) due');
        expect(mail).toContain('500.00');
        await runCron(cronEnv);
        expect(await pays()).toHaveLength(1);
        await call(A, 'PATCH', `/event/budget/payments/${p}`, { due: day(6) });
        await runCron(cronEnv);
        expect(await pays()).toEqual([`pay:${p}:${day(5)}:7`, `pay:${p}:${day(6)}:7`].sort());
        await call(A, 'PATCH', `/event/budget/payments/${p}`, { paid: true, due: day(4) });
        await runCron(cronEnv);
        expect(await pays()).toHaveLength(2);
      } finally { log.mockRestore(); }
    });
    it('unpaid event with receipts is marked deleting after a year, outside the breaker', async () => {
      const { runCron } = await import('../src/worker/cron');
      const DB = env.DB;
      const ids = Array.from({ length: 15 }, (_, i) => 'un' + String(i).padStart(2, '0'));
      await DB.batch(ids.flatMap(id => [
        DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES (?, 'U & V', '2020-01-01', 'u@x', ?, ?, 0)").bind(id, 'h' + id, 'G' + id),
        DB.prepare("INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at) VALUES (?, ?, 'x', ?, 'a', 'application/pdf', 1, 1)").bind('rc' + id, id, 'k' + id),
        DB.prepare("INSERT INTO reminders VALUES (?, 'u30', unixepoch() - 31 * 86400)").bind(id), // warned a month ago
      ]));
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        await runCron({ ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env);
        const logs = log.mock.calls.map(c => String(c[0]));
        expect(logs.some(c => c.includes('circuit breaker'))).toBe(false);
        expect(logs.some(c => c.includes('Your Toast Roll wedding plan will be deleted') && c.includes('u@x'))).toBe(false); // already warned
      } finally { log.mockRestore(); }
      const marked = (await DB.prepare("SELECT COUNT(*) n FROM events WHERE id LIKE 'un%' AND deleting_at IS NOT NULL").first<{ n: number }>())!.n;
      expect(marked).toBe(10);
      expect((await DB.prepare("SELECT COUNT(*) n FROM reminders WHERE event_id LIKE 'un%' AND kind='u30'").first<{ n: number }>())!.n).toBe(15);
    });
    it('a busy expiry night marks the oldest share and the rest later; a requested deletion always goes', async () => {
      const { runCron } = await import('../src/worker/cron');
      const DB = env.DB, cronEnv = { ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env;
      const ids = Array.from({ length: 15 }, (_, i) => 'ex' + String(i).padStart(2, '0'));
      await DB.batch([
        ...ids.map((id, i) => DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, expires_at) VALUES (?, 'E & X', '2020-01-01', 'e@x', ?, ?, 0, 1, 'photos', unixepoch() - 40 * 86400 + ?)").bind(id, 'h' + id, 'G' + id, i)),
        DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, plan, expires_at, delete_requested_at) VALUES ('exask', 'E & X', '2020-01-01', 'e@x', 'hexask', 'Gexask', 0, 1, 'photos', unixepoch() + 86400, unixepoch() - 8 * 86400)"),
      ]);
      const marked = async () => (await DB.prepare("SELECT id FROM events WHERE id LIKE 'ex%' AND deleting_at IS NOT NULL ORDER BY id").all<{ id: string }>()).results.map(r => r.id);
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        await runCron(cronEnv);
        expect(log.mock.calls.some(c => String(c[0]).includes('deletions waiting'))).toBe(true);
        const first = await marked();
        expect(first).toContain('exask'); // the couple's request is never held back
        expect(first.filter(id => id !== 'exask')).toEqual(ids.slice(0, first.length - 1)); // oldest first
        expect(first.length - 1).toBeGreaterThanOrEqual(10);
        await runCron(cronEnv);
        expect((await marked()).length).toBe(16); // the rest follow the next night
      } finally { log.mockRestore(); }
    });
    it('an unpaid event is warned first and marked only once the warning is 30 days old', async () => {
      const { runCron } = await import('../src/worker/cron');
      const DB = env.DB, cronEnv = { ...env, OPERATOR_EMAIL: 'ops@x', RESEND_API_KEY: '' } as Env;
      await DB.batch([
        DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('wn1', 'W & N', '2020-01-01', 'w@x', 'hwn1', 'Gwn1', 0)"),
        DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, blocked_at) VALUES ('wn2', 'W & N', '2020-01-01', 'w2@x', 'hwn2', 'Gwn2', 0, 1)"),
        DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, delete_requested_at) VALUES ('wn3', 'W & N', '2020-01-01', 'w3@x', 'hwn3', 'Gwn3', 0, unixepoch())"),
        ...['wn1', 'wn2', 'wn3'].map(e => DB.prepare("INSERT INTO receipts (id, event_id, line_id, r2_key, name, content_type, size, created_at) VALUES (?, ?, 'x', ?, 'a', 'application/pdf', 1, 1)").bind('rc' + e, e, 'k' + e)),
      ]);
      const state = async () => (await DB.prepare("SELECT e.id, e.deleting_at IS NOT NULL marked, (SELECT COUNT(*) FROM reminders r WHERE r.event_id=e.id AND r.kind='u30') u30 FROM events e WHERE e.id LIKE 'wn%' ORDER BY e.id").all()).results;
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        await runCron(cronEnv);
        expect(log.mock.calls.some(c => String(c[0]).includes('w@x') && String(c[0]).includes('Your Toast Roll wedding plan will be deleted'))).toBe(true);
      } finally { log.mockRestore(); }
      expect(await state()).toEqual([{ id: 'wn1', marked: 0, u30: 1 }, { id: 'wn2', marked: 0, u30: 0 }, { id: 'wn3', marked: 0, u30: 0 }]);
      await DB.prepare("UPDATE reminders SET sent_at = unixepoch() - 31 * 86400 WHERE event_id='wn1' AND kind='u30'").run();
      const log2 = vi.spyOn(console, 'log').mockImplementation(() => {});
      try { await runCron(cronEnv); } finally { log2.mockRestore(); }
      expect((await state())[0]).toEqual({ id: 'wn1', marked: 1, u30: 1 });
    });
  });
});
