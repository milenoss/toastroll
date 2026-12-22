import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, now, sha256, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { runCron } from '../src/worker/cron';
import { parseScope, claim, mintConfirm, tokenStmt, secretHash, getClient, revokeGrants, grantAndCode, ISSUER, RESOURCE } from '../src/worker/oauth';
import worker from '../src/worker/index';

describe('oauth store primitives', { timeout: 30_000 }, () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const grant = (id: string, event: string, client = 'c1') =>
    env.DB.prepare('INSERT INTO oauth_grants (id, event_id, client_id, scope, created_at, expires_at) VALUES (?,?,?,?,?,?)').bind(id, event, client, 'wedding:read', now(), now() + 1000).run();

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', OPERATOR_EMAIL: 'ops@x' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const mint = async (g: string, kind: 'code' | 'refresh', ttl: number, extra?: Record<string, unknown>) => { const raw = 'R'.repeat(32 - String(++n).length) + n; await (await tokenStmt(env, raw, g, kind, ttl, extra)).run(); return raw; };
  let n = 0;

  it('claim is single use under concurrency', async () => {
    await grant('g1', 'e1');
    const raw = await mint('g1', 'code', 300, { redirect_uri: 'https://x/cb' });
    expect(raw).toHaveLength(32);
    const h = await secretHash(env, raw);
    expect(h).toBe(await hmacHex('pep', 'oauth:' + raw));
    const rs = await Promise.all([claim(env, h, 'code'), claim(env, h, 'code')]);
    expect(rs.filter(Boolean)).toHaveLength(1);
    expect(rs.find(Boolean)).toMatchObject({ grant_id: 'g1', kind: 'code' });
  });

  it('claim checks the kind', async () => {
    const raw = await mint('g1', 'refresh', 300);
    expect(await claim(env, await secretHash(env, raw), 'code')).toBeNull();
    expect(await claim(env, await secretHash(env, raw), 'refresh')).not.toBeNull();
  });

  it('expired token cannot be claimed', async () => {
    const raw = await mint('g1', 'code', -1);
    expect(await claim(env, await secretHash(env, raw), 'code')).toBeNull();
  });

  it('confirm is single use and stored under its own prefix', async () => {
    const raw = await mintConfirm(env, 600, { event_id: 'e1', tool: 'shift_plan', args_hash: 'a', fp: 'f' });
    const h = await secretHash(env, 'confirm:' + raw);
    const rs = await Promise.all([claim(env, h, 'confirm'), claim(env, h, 'confirm')]);
    expect(rs.filter(Boolean)).toHaveLength(1);
    expect(rs.find(Boolean)).toMatchObject({ event_id: 'e1', tool: 'shift_plan', args_hash: 'a', fp: 'f' });
  });

  it('parseScope', () => {
    expect(parseScope(undefined)).toBe('wedding:read');
    expect(parseScope('')).toBe('wedding:read');
    expect(parseScope('wedding:read wedding:write')).toBe('wedding:write');
    expect(parseScope('admin')).toBeNull();
    expect(parseScope('wedding:read admin')).toBeNull();
  });

  it('getClient hides disabled clients and parses redirect URIs', async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('c1','Muse','sh','[\"https://m/cb\"]',1,NULL)"),
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('c2','Off','sh','[]',1,5)"),
    ]);
    expect(await getClient(env, 'c1')).toEqual({ id: 'c1', name: 'Muse', redirect_uris: ['https://m/cb'], secret_hash: 'sh' });
    expect(await getClient(env, 'c2')).toBeNull();
    expect(await getClient(env, 'nope')).toBeNull();
  });

  it('revokeGrants by event, grant and client', async () => {
    await grant('r1', 'ev1', 'cA'); await grant('r2', 'ev1', 'cB'); await grant('r3', 'ev2', 'cA'); await grant('r4', 'ev3', 'cC');
    await revokeGrants(env, { eventId: 'ev1' });
    await revokeGrants(env, { grantId: 'r3' });
    const rev = async (id: string) => (await env.DB.prepare('SELECT revoked_at FROM oauth_grants WHERE id=?').bind(id).first<any>()).revoked_at;
    expect([await rev('r1'), await rev('r2'), await rev('r3')].every(Boolean)).toBe(true);
    expect(await rev('r4')).toBeNull();
    await revokeGrants(env, { clientId: 'cC' });
    expect(await rev('r4')).not.toBeNull();
  });

  it('scrub removes grants, tokens and confirms', async () => {
    const DB = env.DB;
    await DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('old9', 'X & Y', '2020-01-01', 'x@x', 'h9', 'Gold9', 0)").run();
    await grant('gs', 'old9');
    await mint('gs', 'refresh', 1000);
    await mintConfirm(env, 1000, { event_id: 'old9', tool: 't', args_hash: 'a', fp: 'f' });
    await runCron({ ...env } as Env);
    const n = async (sql: string) => (await DB.prepare(sql).first<{ n: number }>())!.n;
    expect(await n("SELECT COUNT(*) n FROM oauth_grants WHERE event_id='old9'")).toBe(0);
    expect(await n("SELECT COUNT(*) n FROM oauth_tokens WHERE grant_id='gs'")).toBe(0);
    expect(await n("SELECT COUNT(*) n FROM confirms WHERE event_id='old9'")).toBe(0);
  });

  it('housekeeping purges confirms and tokens a day after they expire, keeping used refresh rows until then', async () => {
    const DB = env.DB, t = now();
    await grant('gp', 'e1');
    const tok = (hash: string, kind: string, exp: number, used: number | null) =>
      DB.prepare('INSERT INTO oauth_tokens (hash, grant_id, kind, expires_at, used_at) VALUES (?,?,?,?,?)').bind(hash, 'gp', kind, exp, used);
    const cf = (hash: string, exp: number) => DB.prepare("INSERT INTO confirms (hash, event_id, tool, args_hash, fp, expires_at) VALUES (?, 'e1', 't', 'a', 'f', ?)").bind(hash, exp);
    await DB.batch([
      tok('p-old-access', 'access', t - 86400 - 60, null), tok('p-old-code', 'code', t - 86400 - 60, t - 90000), tok('p-old-refresh', 'refresh', t - 86400 - 60, t - 90000),
      tok('p-recent-access', 'access', t - 3600, null), tok('p-used-refresh', 'refresh', t + 1000, t - 10), tok('p-live', 'refresh', t + 1000, null),
      cf('p-old-confirm', t - 86400 - 60), cf('p-recent-confirm', t - 60), cf('p-live-confirm', t + 600),
    ]);
    await runCron({ ...env } as Env);
    const left = async (table: string) => (await DB.prepare(`SELECT hash FROM ${table} WHERE hash LIKE 'p-%' ORDER BY hash`).all<{ hash: string }>()).results.map(r => r.hash);
    expect(await left('oauth_tokens')).toEqual(['p-live', 'p-recent-access', 'p-used-refresh']);
    expect(await left('confirms')).toEqual(['p-live-confirm', 'p-recent-confirm']);
  });

  it('migration indexes confirms by wedding and grants by client', async () => {
    const { results } = await env.DB.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type='index' AND name IN ('confirms_event', 'oauth_grants_client') ORDER BY name").all();
    expect(results).toEqual([{ name: 'confirms_event', tbl_name: 'confirms' }, { name: 'oauth_grants_client', tbl_name: 'oauth_grants' }]);
  });

  it('recover confirm revokes grants and keeps the private link', async () => {
    const DB = env.DB;
    await DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, mcp_hash) VALUES ('rc1', 'A & B', '2027-01-01', 'a@x', 'h', 'GoldR', 0, 'mh')").run();
    await grant('rg', 'rc1');
    const { sha256 } = await import('../src/worker/lib');
    await DB.prepare('INSERT INTO recovery_tokens (token_hash, event_id, expires_at) VALUES (?,?,?)').bind(await sha256('tok'), 'rc1', now() + 3600).run();
    const r = await handleApi(new Request('http://app/api/recover/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'tok' }) }), env)
      .catch(e => { if (e instanceof HttpError) return json({ error: e.code }, e.status); throw e; });
    expect(r.status).toBe(200);
    expect((await DB.prepare("SELECT revoked_at FROM oauth_grants WHERE id='rg'").first<any>()).revoked_at).not.toBeNull();
    expect(await DB.prepare("SELECT admin_code_hash, mcp_hash FROM events WHERE id='rc1'").first<any>()).toEqual({ admin_code_hash: await hmacHex('pep', (await r.json() as any).admin_code), mcp_hash: 'mh' });
  });
});

describe('oauth routing and metadata', () => {
  const env = { DB: {}, PEPPER: 'pep', APP_URL: 'http://app' } as unknown as Env;
  const get = (path: string, init?: RequestInit) => worker.fetch(new Request('http://app' + path, init), env);

  it('protected resource metadata', async () => {
    for (const p of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
      const r = await get(p);
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toBe('public, max-age=3600');
      expect(r.headers.get('access-control-allow-origin')).toBe('*');
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
      const j = await r.json() as any;
      expect(j.resource).toBe(RESOURCE);
      expect(j.authorization_servers).toEqual([ISSUER]);
      expect(j.scopes_supported).toEqual(['wedding:read', 'wedding:write']);
      expect(j.bearer_methods_supported).toEqual(['header']);
    }
  });

  it('AS metadata', async () => {
    const r = await get('/.well-known/oauth-authorization-server');
    expect(r.status).toBe(200);
    const j = await r.json() as any;
    expect(j.issuer).toBe(ISSUER);
    expect(j.authorization_endpoint).toBe(ISSUER + '/oauth/authorize');
    expect(j.token_endpoint).toBe(ISSUER + '/oauth/token');
    expect(j.revocation_endpoint).toBe(ISSUER + '/oauth/revoke');
    expect(j.code_challenge_methods_supported).toEqual(['S256']);
    expect('registration_endpoint' in j).toBe(false);
    expect(j.authorization_response_iss_parameter_supported).toBe(true);
    expect(j.token_endpoint_auth_methods_supported).toEqual(['client_secret_basic', 'client_secret_post']);
    expect(j.grant_types_supported).toEqual(['authorization_code', 'refresh_token']);
    expect(j.response_types_supported).toEqual(['code']);
  });

  it('OPTIONS on metadata and /mcp', async () => {
    for (const p of ['/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource/mcp', '/mcp']) {
      const r = await get(p, { method: 'OPTIONS' });
      expect(r.status).toBe(204);
      expect(r.headers.get('access-control-allow-origin')).toBe('*');
    }
  });

  it('POST /mcp without token', async () => {
    const r = await get('/mcp', { method: 'POST', body: '{}' });
    expect(r.status).toBe(401);
    const h = r.headers.get('www-authenticate')!;
    expect(h).toContain('resource_metadata="https://toastroll.com/.well-known/oauth-protected-resource/mcp"');
    expect(h).toContain('scope="wedding:read"');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toMatchObject({ error: 'invalid_token' });
  });

  it('unknown /oauth/x', async () => {
    const r = await get('/oauth/x');
    expect(r.status).toBe(404);
    expect(r.headers.get('content-type')).toContain('application/json');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toMatchObject({ error: 'not_found' });
  });
});

describe('oauth authorize, consent and grants', { timeout: 30_000 }, () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const FULL = 'FULLCODE2345', FULL2 = 'FULLCODE6789', PHOTOS = 'PHOTOCODE234', MEMBER = 'MEMBERCODE23';
  const CB = 'https://muse.example/cb', CH = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const q = (o: Record<string, string | undefined> = {}) => {
    const base: Record<string, string | undefined> = { response_type: 'code', client_id: 'muse', redirect_uri: CB, state: 'st1', code_challenge: CH, code_challenge_method: 'S256', scope: 'wedding:read', resource: RESOURCE, ...o };
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(base)) if (v !== undefined) u.set(k, v);
    return u.toString();
  };
  const authorize = (o?: Record<string, string | undefined>) => worker.fetch(new Request('http://app/oauth/authorize?' + q(o)), env);
  const body = (o: Record<string, unknown> = {}) => ({ client_id: 'muse', redirect_uri: CB, state: 'st1', code_challenge: CH, code_challenge_method: 'S256', scope: 'wedding:read', requested_scope: 'wedding:read', resource: RESOURCE, ...o });
  const approve = (code: string, o: Record<string, unknown> = {}, ip = '10.0.0.1') => worker.fetch(new Request('http://app/api/oauth/approve', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + code, 'cf-connecting-ip': ip }, body: JSON.stringify(body(o)),
  }), env);
  const api = (method: string, path: string, code: string) => worker.fetch(new Request('http://app' + path, { method, headers: { authorization: 'Bearer ' + code } }), env);
  const live = (ev: string) => env.DB.prepare('SELECT * FROM oauth_grants WHERE event_id=? AND revoked_at IS NULL ORDER BY created_at').bind(ev).all<any>().then(r => r.results);
  const loc = (r: Response) => new URL(r.headers.get('location')!);

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', OPERATOR_EMAIL: 'ops@x',
      ASSETS: { fetch: async () => new Response('<html>shell</html>', { headers: { 'content-type': 'text/html' } }) } } as unknown as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ev = (id: string, code: string, plan: string, names: string) => env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan) VALUES (?, ?, '2027-06-12', 'a@x', ?, ?, 0, 1, ?, ?)")
      .bind(id, names, code, 'G' + id.padEnd(7, 'X'), now() + 86400 * 400, plan);
    await env.DB.batch([
      ev('wa', await hmacHex('pep', FULL), 'full', 'Tim & Kylie'),
      ev('wb', await hmacHex('pep', FULL2), 'full', 'Ana & Ben'),
      ev('wp', await hmacHex('pep', PHOTOS), 'photos', 'Pia & Rob'),
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('muse','Muse','sh',?,1,NULL)").bind(JSON.stringify([CB])),
      env.DB.prepare("INSERT INTO orgs (id, name, kind, email, created_at) VALUES ('o1','Planner Co','planner','p@x',0)"),
      env.DB.prepare('INSERT INTO org_members (id, org_id, name, email, role, code_hash, created_at) VALUES (?,?,?,?,?,?,0)').bind('m1', 'o1', 'Pat', 'p@x', 'owner', await hmacHex('pep', MEMBER)),
    ]);
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('authorize serves the shell for a valid request', async () => {
    const r = await authorize();
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('shell');
    expect(r.headers.get('x-robots-tag')).toBe('noindex');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('authorize rejects unknown client without redirect', async () => {
    const r = await authorize({ client_id: 'nope' });
    expect(r.status).toBe(400);
    expect(r.headers.get('location')).toBeNull();
    expect(r.headers.get('content-type')).toContain('text/html');
  });

  it('authorize rejects mismatched redirect_uri without redirect', async () => {
    for (const redirect_uri of ['https://evil.example/cb', CB + '/', CB + '?x=1', undefined]) {
      const r = await authorize({ redirect_uri });
      expect(r.status).toBe(400);
      expect(r.headers.get('location')).toBeNull();
    }
  });

  it('authorize redirects missing code_challenge with invalid_request', async () => {
    const r = await authorize({ code_challenge: undefined });
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toContain('iss=https%3A%2F%2Ftoastroll.com');
    const u = loc(r);
    expect(u.origin + u.pathname).toBe(CB);
    expect(u.searchParams.get('error')).toBe('invalid_request');
    expect(u.searchParams.get('state')).toBe('st1');
    expect(u.searchParams.get('iss')).toBe(ISSUER);
  });

  it('plain method rejected', async () => {
    for (const code_challenge_method of ['plain', undefined]) {
      const r = await authorize({ code_challenge_method });
      expect(r.status).toBe(302);
      expect(loc(r).searchParams.get('error')).toBe('invalid_request');
    }
  });

  it('resource mismatch → invalid_target', async () => {
    const r = await authorize({ resource: 'https://toastroll.com/mcp/' });
    expect(loc(r).searchParams.get('error')).toBe('invalid_target');
    expect((await authorize({ resource: undefined })).status).toBe(200); // absent is fine
  });

  it('bad scope and response_type redirect with the RFC error', async () => {
    expect(loc(await authorize({ scope: 'admin' })).searchParams.get('error')).toBe('invalid_scope');
    expect(loc(await authorize({ response_type: 'token' })).searchParams.get('error')).toBe('unsupported_response_type');
  });

  it('client info', async () => {
    const r = await worker.fetch(new Request('http://app/api/oauth/client?' + new URLSearchParams({ client_id: 'muse', redirect_uri: CB })), env);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ name: 'Muse', redirect_host: 'muse.example' });
    const bad = await worker.fetch(new Request('http://app/api/oauth/client?' + new URLSearchParams({ client_id: 'muse', redirect_uri: 'https://evil.example/cb' })), env);
    expect(bad.status).toBe(400);
    expect((await worker.fetch(new Request('http://app/api/oauth/client?client_id=nope'), env)).status).toBe(400);
  });

  it('approve check returns names and date and creates nothing', async () => {
    const r = await approve(FULL, { check: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ names: 'Tim & Kylie', date: '2027-06-12' });
    expect(await live('wa')).toHaveLength(0);
  });

  it('approve issues code and grant', async () => {
    const r = await approve(FULL);
    expect(r.status).toBe(200);
    const u = new URL((await r.json() as any).redirect);
    expect(u.origin + u.pathname).toBe(CB);
    const code = u.searchParams.get('code')!;
    expect(code).toHaveLength(32);
    expect(u.searchParams.get('state')).toBe('st1');
    expect(u.searchParams.get('iss')).toBe(ISSUER);
    const gs = await live('wa');
    expect(gs).toHaveLength(1);
    expect(gs[0]).toMatchObject({ event_id: 'wa', client_id: 'muse', scope: 'wedding:read' });
    expect(gs[0].expires_at - gs[0].created_at).toBe(365 * 86400);
    const row = await env.DB.prepare('SELECT * FROM oauth_tokens WHERE hash=?').bind(await secretHash(env, code)).first<any>();
    expect(row).toMatchObject({ grant_id: gs[0].id, kind: 'code', client_id: 'muse' });
    expect(row.expires_at - now()).toBeGreaterThan(290);
    expect(row.expires_at - now()).toBeLessThanOrEqual(300);
    expect(JSON.parse(row.extra)).toMatchObject({ redirect_uri: CB, code_challenge: CH, resource: RESOURCE, client_id: 'muse' });
    expect(await env.DB.prepare('SELECT COUNT(*) n FROM oauth_tokens WHERE hash=?').bind(code).first<any>()).toMatchObject({ n: 0 }); // raw never stored
  });

  it('approve narrows scope', async () => {
    const r = await approve(FULL2, { requested_scope: 'wedding:write', scope: 'wedding:read' });
    expect(r.status).toBe(200);
    expect((await live('wb')).at(-1).scope).toBe('wedding:read');
    await approve(FULL2, { requested_scope: 'wedding:read wedding:write', scope: 'wedding:write' });
    expect((await live('wb')).at(-1).scope).toBe('wedding:write');
  });

  it('approve cannot widen', async () => {
    const before = (await live('wb')).length;
    for (const o of [{ requested_scope: 'wedding:read', scope: 'wedding:write' }, { requested_scope: undefined, scope: 'wedding:write' }, { scope: 'admin' }]) {
      const r = await approve(FULL2, o);
      expect(r.status).toBe(400);
    }
    expect((await live('wb')).length).toBe(before);
  });

  it('approve re-runs the authorize checks', async () => {
    for (const o of [{ redirect_uri: 'https://evil.example/cb' }, { client_id: 'nope' }, { code_challenge_method: 'plain' }, { code_challenge: '' }, { resource: 'https://other/mcp' }]) {
      const r = await approve(FULL, o);
      expect(r.status).toBe(400);
      expect(JSON.stringify(await r.json())).not.toContain('evil.example');
    }
  });

  it('second consent replaces grant', async () => {
    const first = (await live('wa'))[0];
    await approve(FULL);
    const gs = await live('wa');
    expect(gs).toHaveLength(1);
    expect(gs[0].id).not.toBe(first.id);
    expect((await env.DB.prepare('SELECT revoked_at FROM oauth_grants WHERE id=?').bind(first.id).first<any>()).revoked_at).not.toBeNull();
  });

  it('two weddings two grants', async () => {
    await approve(FULL); await approve(FULL2);
    const all = await env.DB.prepare("SELECT event_id FROM oauth_grants WHERE client_id='muse' AND revoked_at IS NULL ORDER BY event_id").all<any>();
    expect(all.results.map(r => r.event_id)).toEqual(['wa', 'wb']);
  });

  it('a failed code insert leaves the old grant live', async () => {
    const before = await live('wa');
    expect(before).toHaveLength(1);
    const DB = { prepare: (sql: string) => env.DB.prepare(sql.replace('INSERT INTO oauth_tokens', 'INSERT INTO oauth_tokens_missing')), batch: (s: any) => env.DB.batch(s) };
    const p = { client_id: 'muse', redirect_uri: CB, state: 's', code_challenge: CH, scope: 'wedding:read' as const, resource: RESOURCE };
    await expect(grantAndCode({ ...env, DB } as unknown as Env, { id: 'wa' } as any, p, 'wedding:read')).rejects.toThrow();
    expect((await live('wa')).map(g => g.id)).toEqual(before.map(g => g.id));
  });

  it('photos plan 402 no grant', async () => {
    const r = await approve(PHOTOS);
    expect(r.status).toBe(402);
    expect(await r.json()).toMatchObject({ error: 'needs_full' });
    expect((await approve(PHOTOS, { check: true })).status).toBe(402);
    expect(await live('wp')).toHaveLength(0);
  });

  it('member code gets 401', async () => {
    const r = await approve(MEMBER, {}, '10.0.0.2');
    expect(r.status).toBe(401);
    expect(await env.DB.prepare("SELECT COUNT(*) n FROM oauth_grants WHERE client_id='muse' AND event_id NOT IN ('wa','wb')").first<any>()).toMatchObject({ n: 0 });
  });

  it('11th wrong code in an hour → 429', async () => {
    const ip = '10.0.0.9';
    for (let i = 0; i < 10; i++) expect((await approve('WRONGCODE234', {}, ip)).status).toBe(401);
    expect((await approve('WRONGCODE234', {}, ip)).status).toBe(429);
    expect((await approve(FULL, { check: true }, ip)).status).toBe(429); // a real gate: even the right code waits
    expect((await approve(FULL, {}, ip)).status).toBe(429);
    expect((await approve('WRONGCODE234', {}, '10.0.0.10')).status).toBe(401); // another IP is not affected
  });

  it('deny redirects access_denied', async () => {
    const n = (await env.DB.prepare('SELECT COUNT(*) n FROM oauth_grants').first<any>()).n;
    const r = await approve('', { deny: true });
    expect(r.status).toBe(200);
    const u = new URL((await r.json() as any).redirect);
    expect(u.origin + u.pathname).toBe(CB);
    expect(u.searchParams.get('error')).toBe('access_denied');
    expect(u.searchParams.get('state')).toBe('st1');
    expect(u.searchParams.get('iss')).toBe(ISSUER);
    expect(u.searchParams.get('code')).toBeNull();
    expect((await env.DB.prepare('SELECT COUNT(*) n FROM oauth_grants').first<any>()).n).toBe(n);
    expect((await approve('', { deny: true, redirect_uri: 'https://evil.example/cb' })).status).toBe(400); // never an open redirect
  });

  it('grants list and remove', async () => {
    const r = await api('GET', '/api/event/oauth-grants', FULL);
    expect(r.status).toBe(200);
    const { grants } = await r.json() as any;
    expect(grants).toHaveLength(1);
    expect(grants[0]).toEqual({ id: expect.any(String), client_name: 'Muse', scope: 'wedding:read', created_at: expect.any(Number), last_used_at: null });
    const other = (await live('wb'))[0].id;
    expect((await api('DELETE', '/api/event/oauth-grants/' + other, FULL)).status).toBe(404);
    expect(await live('wb')).toHaveLength(1);
    const d = await api('DELETE', '/api/event/oauth-grants/' + grants[0].id, FULL);
    expect(d.status).toBe(200);
    expect((await env.DB.prepare('SELECT revoked_at FROM oauth_grants WHERE id=?').bind(grants[0].id).first<any>()).revoked_at).not.toBeNull();
    expect((await (await api('GET', '/api/event/oauth-grants', FULL)).json() as any).grants).toHaveLength(0);
    expect((await api('GET', '/api/event/oauth-grants', 'WRONGCODE234')).status).toBe(401);
  });
});

describe('oauth token and revoke', { timeout: 30_000 }, () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const CODE = 'TOKENCODE234', CB = 'https://muse.example/cb', SECRET = 'museSecretValue1234567890abcdef', SECRET2 = 'otherSecretValue1234567890abcde';
  const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', CH = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'; // RFC 7636 appendix B
  const basic = (id: string, secret: string) => 'Basic ' + btoa(encodeURIComponent(id) + ':' + encodeURIComponent(secret));
  const post = (path: string, form: Record<string, string>, auth: string | null = basic('muse', SECRET), ct = 'application/x-www-form-urlencoded') => worker.fetch(new Request('http://app' + path, {
    method: 'POST', headers: { 'content-type': ct, 'cf-connecting-ip': '10.1.1.1', ...(auth ? { authorization: auth } : {}) }, body: new URLSearchParams(form).toString(),
  }), env);
  const token = (form: Record<string, string>, auth?: string | null) => post('/oauth/token', form, auth);
  const exchange = (code: string, o: Record<string, string> = {}, auth?: string | null) =>
    token({ grant_type: 'authorization_code', code, redirect_uri: CB, code_verifier: VERIFIER, ...o }, auth);
  const refresh = (rt: string, o: Record<string, string> = {}, auth?: string | null) => token({ grant_type: 'refresh_token', refresh_token: rt, ...o }, auth);
  const getCode = async (scope = 'wedding:write', client = 'muse') => {
    const r = await worker.fetch(new Request('http://app/api/oauth/approve', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + CODE, 'cf-connecting-ip': '10.1.1.2' },
      body: JSON.stringify({ client_id: client, redirect_uri: CB, state: 's', code_challenge: CH, code_challenge_method: 'S256', scope, requested_scope: scope, resource: RESOURCE }),
    }), env);
    expect(r.status).toBe(200);
    return new URL((await r.json() as any).redirect).searchParams.get('code')!;
  };
  const tokensFor = async (scope?: string) => (await (await exchange(await getCode(scope))).json()) as any;
  const row = async (raw: string) => env.DB.prepare('SELECT * FROM oauth_tokens WHERE hash=?').bind(await secretHash(env, raw)).first<any>();
  const grantOf = async (raw: string) => env.DB.prepare('SELECT g.* FROM oauth_grants g JOIN oauth_tokens t ON t.grant_id=g.id WHERE t.hash=?').bind(await secretHash(env, raw)).first<any>();
  const expectErr = async (r: Response, error: string, status = 400) => {
    expect(r.status).toBe(status);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('content-type')).toContain('application/json');
    const j = await r.json() as any;
    expect(j.error).toBe(error);
    expect(typeof j.error_description).toBe('string');
  };

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', OPERATOR_EMAIL: 'ops@x' } as unknown as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan) VALUES ('wt', 'Tim & Kylie', '2027-06-12', 'a@x', ?, 'GwtXXXXX', 0, 1, ?, 'full')")
        .bind(await hmacHex('pep', CODE), now() + 86400 * 400),
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('muse','Muse',?,?,1,NULL)").bind(await secretHash(env, SECRET), JSON.stringify([CB])),
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('other','Other',?,?,1,NULL)").bind(await secretHash(env, SECRET2), JSON.stringify([CB])),
    ]);
  }, 60_000);
  afterAll(() => { vi.useRealTimers(); return proxy?.dispose(); });

  it('code exchange happy path', async () => {
    const code = await getCode();
    const r = await exchange(code);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('pragma')).toBe('no-cache');
    const j = await r.json() as any;
    expect(j).toEqual({ access_token: expect.any(String), token_type: 'Bearer', expires_in: 3600, refresh_token: expect.any(String), scope: 'wedding:read wedding:write' });
    expect(j.access_token).toHaveLength(32);
    const a = await row(j.access_token), rf = await row(j.refresh_token);
    expect(a).toMatchObject({ kind: 'access', client_id: 'muse' });
    expect(a.expires_at - now()).toBeGreaterThan(3590);
    expect(rf).toMatchObject({ kind: 'refresh', client_id: 'muse', grant_id: a.grant_id, used_at: null });
    expect(rf.expires_at - now()).toBeGreaterThan(30 * 86400 - 10);
    expect((await row(code)).used_at).not.toBeNull();
    // client_secret_post works too, and read-only scope is reported as read
    const p = await exchange(await getCode('wedding:read'), { client_id: 'muse', client_secret: SECRET }, null);
    expect(p.status).toBe(200);
    expect((await p.json() as any).scope).toBe('wedding:read');
  });

  it('wrong verifier → invalid_grant', async () => {
    const code = await getCode();
    await expectErr(await exchange(code, { code_verifier: 'x'.repeat(43) }), 'invalid_grant');
    await expectErr(await exchange(await getCode(), { code_verifier: 'short' }), 'invalid_grant');
  });

  it('redirect_uri mismatch → invalid_grant', async () => {
    await expectErr(await exchange(await getCode(), { redirect_uri: CB + '/' }), 'invalid_grant');
  });

  it('resource on exchange must match', async () => {
    await expectErr(await exchange(await getCode(), { resource: 'https://other/mcp' }), 'invalid_target');
    expect((await exchange(await getCode(), { resource: RESOURCE })).status).toBe(200);
  });

  it('code reused by the same client within 30 s → invalid_grant, grant kept', async () => {
    const code = await getCode();
    const j = await (await exchange(code)).json() as any;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 20_000);
    try { await expectErr(await exchange(code), 'invalid_grant'); } finally { vi.useRealTimers(); }
    expect((await grantOf(j.access_token)).revoked_at).toBeNull();
  });

  it('code reused after 30 s → invalid_grant and grant revoked', async () => {
    const code = await getCode();
    const j = await (await exchange(code)).json() as any;
    expect((await grantOf(j.access_token)).revoked_at).toBeNull();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 31_000);
    try { await expectErr(await exchange(code), 'invalid_grant'); } finally { vi.useRealTimers(); }
    expect((await grantOf(j.access_token)).revoked_at).not.toBeNull();
  });

  it('code reused by another client → invalid_grant and grant revoked', async () => {
    const code = await getCode();
    const j = await (await exchange(code)).json() as any;
    await expectErr(await exchange(code, {}, basic('other', SECRET2)), 'invalid_grant');
    expect((await grantOf(j.access_token)).revoked_at).not.toBeNull();
  });

  it('unknown or expired code → invalid_grant without revoking', async () => {
    await expectErr(await exchange('nope'.repeat(8)), 'invalid_grant');
    const code = await getCode();
    const g = await grantOf(code);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 301_000);
    try { await expectErr(await exchange(code), 'invalid_grant'); } finally { vi.useRealTimers(); }
    expect((await env.DB.prepare('SELECT revoked_at FROM oauth_grants WHERE id=?').bind(g.id).first<any>()).revoked_at).toBeNull();
  });

  it('another client cannot exchange the code', async () => {
    await expectErr(await exchange(await getCode(), {}, basic('other', SECRET2)), 'invalid_grant');
  });

  it('concurrent exchange: exactly one success, and the winner\'s token still works', async () => {
    const code = await getCode();
    const rs = await Promise.all([exchange(code), exchange(code)]);
    expect(rs.map(r => r.status).sort()).toEqual([200, 400]);
    const win = await rs.find(r => r.status === 200)!.json() as any;
    const m = await worker.fetch(new Request('http://app/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + win.access_token },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), env);
    expect(m.status).toBe(200);
  });

  it('JSON body → invalid_request', async () => {
    const r = await worker.fetch(new Request('http://app/oauth/token', { method: 'POST', headers: { 'content-type': 'application/json', authorization: basic('muse', SECRET) },
      body: JSON.stringify({ grant_type: 'authorization_code', code: 'x', redirect_uri: CB, code_verifier: VERIFIER }) }), env);
    await expectErr(r, 'invalid_request');
  });

  it('unsupported grant type and duplicate params', async () => {
    await expectErr(await token({ grant_type: 'client_credentials' }), 'unsupported_grant_type');
    await expectErr(await token({}), 'invalid_request');
    const r = await worker.fetch(new Request('http://app/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: basic('muse', SECRET) },
      body: 'grant_type=refresh_token&refresh_token=a&refresh_token=b' }), env);
    await expectErr(r, 'invalid_request');
  });

  it('bad client secret → invalid_client 401', async () => {
    const code = await getCode();
    const r = await exchange(code, {}, basic('muse', 'wrong'));
    await expectErr(r, 'invalid_client', 401);
    expect(r.headers.get('www-authenticate')).toBe('Basic realm="toastroll"');
    const p = await exchange(code, { client_id: 'muse', client_secret: 'wrong' }, null);
    await expectErr(p, 'invalid_client', 401);
    expect(p.headers.get('www-authenticate')).toBeNull();
    await expectErr(await exchange(code, {}, null), 'invalid_client', 401);
    await expectErr(await exchange(code, {}, basic('nobody', SECRET)), 'invalid_client', 401);
    await expectErr(await exchange(code, {}, 'Basic !!!'), 'invalid_client', 401);
    expect((await exchange(code)).status).toBe(200); // failed auth never burned the code
  });

  it('a client stored as sha256:<hex> (registered without PEPPER) authenticates', async () => {
    const S = 'plainSecretValue1234567890abcdef';
    await env.DB.prepare("INSERT INTO oauth_clients VALUES ('plain','Plain',?,?,1,NULL)").bind('sha256:' + await sha256(S), JSON.stringify([CB])).run();
    await expectErr(await post('/oauth/token', { grant_type: 'refresh_token', refresh_token: 'nope' }, basic('plain', S)), 'invalid_grant');
    await expectErr(await post('/oauth/token', { grant_type: 'refresh_token', refresh_token: 'nope' }, basic('plain', S + 'x')), 'invalid_client', 401);
    // sending the stored hash itself is not the secret
    await expectErr(await post('/oauth/token', { grant_type: 'refresh_token', refresh_token: 'nope' }, basic('plain', await sha256(S))), 'invalid_client', 401);
  });

  it('only invalid_client failures count, per client, not per IP', async () => {
    const count = async (k: string) => (await env.DB.prepare('SELECT count FROM rl WHERE key=?').bind(k).first<any>())?.count ?? 0;
    const before = await count('oauthc:muse');
    await expectErr(await exchange('nope'.repeat(8)), 'invalid_grant');
    await expectErr(await token({ grant_type: 'password' }), 'unsupported_grant_type');
    expect(await count('oauthc:muse')).toBe(before);
    await exchange('nope'.repeat(8), {}, basic('muse', 'wrong'));
    await exchange('nope'.repeat(8), { client_id: 'muse', client_secret: 'wrong' }, null);
    expect(await count('oauthc:muse')).toBe(before + 2);
    expect(await env.DB.prepare("SELECT COUNT(*) n FROM rl WHERE key LIKE '%10.1.1.1%'").first<any>()).toMatchObject({ n: 0 });
    await exchange('nope'.repeat(8), {}, basic('ghost', 'x'));
    expect(await count('oauthc:ghost')).toBe(0); // unknown client ids make no rows
  });

  it('301st invalid_client in an hour → 429; invalid_grant never 429; successes unaffected', async () => {
    await env.DB.prepare("INSERT INTO rl (key, window_start, count) VALUES ('oauthc:other', ?, 300) ON CONFLICT(key) DO UPDATE SET count=300, window_start=excluded.window_start").bind(now() - (now() % 3600)).run();
    await expectErr(await exchange('nope'.repeat(8), {}, basic('other', SECRET2)), 'invalid_grant');
    const r = await exchange('nope'.repeat(8), {}, basic('other', 'wrong'));
    expect(r.status).toBe(429);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(typeof (await r.json() as any).error).toBe('string');
    expect((await exchange(await getCode('wedding:read', 'other'), {}, basic('other', SECRET2))).status).toBe(200); // a success is never blocked
    await env.DB.prepare("DELETE FROM rl WHERE key='oauthc:other'").run();
  });

  it('disabled client cannot exchange or refresh', async () => {
    const code = await getCode();
    const j = await tokensFor();
    await env.DB.prepare("UPDATE oauth_clients SET disabled_at=1 WHERE id='muse'").run();
    try {
      await expectErr(await exchange(code), 'invalid_client', 401);
      await expectErr(await refresh(j.refresh_token), 'invalid_client', 401);
    } finally { await env.DB.prepare("UPDATE oauth_clients SET disabled_at=NULL WHERE id='muse'").run(); }
    expect((await refresh(j.refresh_token)).status).toBe(200);
  });

  it('refresh rotates', async () => {
    const j = await tokensFor();
    const r = await refresh(j.refresh_token);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('pragma')).toBe('no-cache');
    const k = await r.json() as any;
    expect(k).toEqual({ access_token: expect.any(String), token_type: 'Bearer', expires_in: 3600, refresh_token: expect.any(String), scope: 'wedding:read wedding:write' });
    expect(k.refresh_token).not.toBe(j.refresh_token);
    const old = await row(j.refresh_token);
    expect(old.used_at).not.toBeNull();
    expect(old.rotated_at).not.toBeNull();
    expect(await row(k.access_token)).toMatchObject({ kind: 'access', client_id: 'muse', grant_id: old.grant_id });
    expect(await row(k.refresh_token)).toMatchObject({ kind: 'refresh', client_id: 'muse', grant_id: old.grant_id, used_at: null });
    const again = await refresh(k.refresh_token);
    expect(again.status).toBe(200);
    expect((await grantOf(k.refresh_token)).revoked_at).toBeNull();
  });

  it('a database error while saving the new pair releases the refresh token, so the retry works and the grant stays', async () => {
    const j = await tokensFor(), real = env.DB;
    let failed = false; // the batch that writes the new pair fails once
    env.DB = { prepare: (q: string) => real.prepare(q), batch: async (st: any[]) => { if (!failed && st.length >= 3) { failed = true; throw new Error('D1 overloaded'); } return real.batch(st); } } as any;
    const r = await refresh(j.refresh_token).catch(() => null).finally(() => { env.DB = real; });
    expect(failed).toBe(true); expect(r?.status ?? 500).toBe(500);
    expect((await row(j.refresh_token)).used_at).toBeNull();
    expect((await refresh(j.refresh_token)).status).toBe(200);
    expect((await grantOf(j.refresh_token)).revoked_at).toBeNull();
  });

  it('refresh retry within 30s (the response was lost): a new pair, the lost pair stops working, grant kept', async () => {
    const j = await tokensFor();
    const k = await (await refresh(j.refresh_token)).json() as any; // pretend this answer never arrived
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 20_000);
    let n: any;
    try { const r = await refresh(j.refresh_token); expect(r.status).toBe(200); n = await r.json(); } finally { vi.useRealTimers(); }
    expect(n.refresh_token).not.toBe(k.refresh_token);
    expect(await row(k.refresh_token)).toBeNull(); // only one pair is ever live
    expect(await row(k.access_token)).toBeNull();
    expect((await grantOf(j.refresh_token)).revoked_at).toBeNull();
    expect((await refresh(n.refresh_token)).status).toBe(200);
  });

  it('refresh retry within 30s after the new pair was already used: refused, grant kept', async () => {
    const j = await tokensFor();
    const k = await (await refresh(j.refresh_token)).json() as any;
    expect((await refresh(k.refresh_token)).status).toBe(200); // the client got its answer and moved on
    await expectErr(await refresh(j.refresh_token), 'invalid_grant');
    expect((await grantOf(j.refresh_token)).revoked_at).toBeNull();
  });

  it('refresh retry by another client within 30s revokes grant', async () => {
    const j = await tokensFor();
    await refresh(j.refresh_token);
    await expectErr(await refresh(j.refresh_token, {}, basic('other', SECRET2)), 'invalid_grant');
    expect((await grantOf(j.refresh_token)).revoked_at).not.toBeNull();
  });

  it('refresh reuse after 30s revokes grant', async () => {
    const j = await tokensFor();
    const k = await (await refresh(j.refresh_token)).json() as any;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 31_000);
    try {
      await expectErr(await refresh(j.refresh_token), 'invalid_grant');
      expect((await grantOf(j.refresh_token)).revoked_at).not.toBeNull();
      await expectErr(await refresh(k.refresh_token), 'invalid_grant'); // the new pair died with the grant
    } finally { vi.useRealTimers(); }
  });

  it('concurrent refresh: one success, grant kept', async () => {
    const j = await tokensFor();
    const rs = await Promise.all([refresh(j.refresh_token), refresh(j.refresh_token)]);
    expect(rs.map(r => r.status).sort()).toEqual([200, 400]);
    expect((await grantOf(j.refresh_token)).revoked_at).toBeNull();
  });

  it('refresh older than 30 days fails', async () => {
    const j = await tokensFor();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + (30 * 86400 + 5) * 1000);
    try { await expectErr(await refresh(j.refresh_token), 'invalid_grant'); } finally { vi.useRealTimers(); }
  });

  it('grant past 365 days fails refresh', async () => {
    const j = await tokensFor();
    const g = await grantOf(j.refresh_token);
    await env.DB.prepare('UPDATE oauth_grants SET expires_at=? WHERE id=?').bind(now() - 1, g.id).run();
    await expectErr(await refresh(j.refresh_token), 'invalid_grant');
    expect((await row(j.refresh_token)).used_at).toBeNull(); // nothing consumed
  });

  it('revoked grant fails refresh and exchange', async () => {
    const j = await tokensFor();
    await revokeGrants(env, { grantId: (await grantOf(j.refresh_token)).id });
    await expectErr(await refresh(j.refresh_token), 'invalid_grant');
    const code = await getCode();
    await revokeGrants(env, { grantId: (await grantOf(code)).id });
    await expectErr(await exchange(code), 'invalid_grant');
  });

  it('resource mismatch on refresh → invalid_target', async () => {
    const j = await tokensFor();
    await expectErr(await refresh(j.refresh_token, { resource: 'https://toastroll.com/mcp/' }), 'invalid_target');
    expect((await row(j.refresh_token)).used_at).toBeNull();
    expect((await refresh(j.refresh_token, { resource: RESOURCE })).status).toBe(200);
  });

  it('refresh scope may only narrow', async () => {
    const r = await tokensFor('wedding:read');
    await expectErr(await refresh(r.refresh_token, { scope: 'wedding:write' }), 'invalid_scope');
    await expectErr(await refresh(r.refresh_token, { scope: 'admin' }), 'invalid_scope');
    const w = await tokensFor('wedding:write');
    const k = await (await refresh(w.refresh_token, { scope: 'wedding:read' })).json() as any;
    expect(k.scope).toBe('wedding:read');
    expect((await grantOf(k.access_token)).scope).toBe('wedding:read');
    await expectErr(await refresh(k.refresh_token, { scope: 'wedding:write' }), 'invalid_scope');
  });

  it('another client cannot use the refresh token', async () => {
    const j = await tokensFor();
    await expectErr(await refresh(j.refresh_token, {}, basic('other', SECRET2)), 'invalid_grant');
    expect((await row(j.refresh_token)).used_at).toBeNull();
  });

  it('access token is not a refresh token', async () => {
    const j = await tokensFor();
    await expectErr(await refresh(j.access_token), 'invalid_grant');
  });

  it('revoke with other client\'s credentials revokes nothing, still 200', async () => {
    const j = await tokensFor();
    const r = await post('/oauth/revoke', { token: j.access_token }, basic('other', SECRET2));
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('');
    expect((await grantOf(j.access_token)).revoked_at).toBeNull();
  });

  it('revoke by the client revokes the grant', async () => {
    for (const which of ['access_token', 'refresh_token'] as const) {
      const j = await tokensFor();
      const r = await post('/oauth/revoke', { token: j[which], token_type_hint: 'access_token' });
      expect(r.status).toBe(200);
      expect(await r.text()).toBe('');
      expect((await grantOf(j.access_token)).revoked_at).not.toBeNull();
    }
    expect((await post('/oauth/revoke', { token: 'unknown' })).status).toBe(200);
    expect((await post('/oauth/revoke', { token: 'x' }, basic('muse', 'wrong'))).status).toBe(401);
    await expectErr(await post('/oauth/revoke', { token: 'x' }, null), 'invalid_client', 401);
  });

  it('errors are RFC-shaped with no-store', async () => {
    for (const r of [await exchange('nope'.repeat(8)), await token({ grant_type: 'password' }), await exchange('x', {}, basic('muse', 'bad')),
      await worker.fetch(new Request('http://app/oauth/token', { method: 'POST', body: 'x' }), env)]) {
      expect(r.headers.get('cache-control')).toBe('no-store');
      expect(r.headers.get('pragma')).toBe('no-cache');
      const j = await r.json() as any;
      expect(Object.keys(j).sort()).toEqual(['error', 'error_description']);
    }
    const g = await worker.fetch(new Request('http://app/oauth/token'), env);
    expect(g.status).toBe(405);
  });
});

describe('mcp over bearer', { timeout: 30_000 }, () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const A = 'BEARERCODE23', B = 'BEARERCODE45', C = 'BEARERCODE67', CB = 'https://muse.example/cb', SECRET = 'museSecretValue1234567890abcdef', SECRET2 = 'otherSecretValue1234567890abcde';
  const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', CH = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const SECRET_KEYS = ['token', 'link', 'wa', 'email', 'url', 'thumb', 'r2_key', 'show_token', 'guest_code'];
  const keysDeep = (v: any, out = new Set<string>()): Set<string> => {
    if (Array.isArray(v)) v.forEach(x => keysDeep(x, out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
    return out;
  };
  const basic = (id: string, secret: string) => 'Basic ' + btoa(encodeURIComponent(id) + ':' + encodeURIComponent(secret));
  const form = (path: string, f: Record<string, string>, auth: string) => worker.fetch(new Request('http://app' + path, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '10.2.2.1', authorization: auth }, body: new URLSearchParams(f).toString(),
  }), env);
  const codes: string[] = [];
  const getCode = async (scope: string, admin = A, client = 'muse') => {
    const r = await worker.fetch(new Request('http://app/api/oauth/approve', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + admin, 'cf-connecting-ip': '10.2.2.2' },
      body: JSON.stringify({ client_id: client, redirect_uri: CB, state: 's', code_challenge: CH, code_challenge_method: 'S256', scope, requested_scope: scope, resource: RESOURCE }),
    }), env);
    expect(r.status).toBe(200);
    const code = new URL((await r.json() as any).redirect).searchParams.get('code')!;
    codes.push(code);
    return code;
  };
  const tokens = async (scope = 'wedding:write', admin = A, client = 'muse') => {
    const auth = client === 'muse' ? basic('muse', SECRET) : basic('other', SECRET2);
    const r = await form('/oauth/token', { grant_type: 'authorization_code', code: await getCode(scope, admin, client), redirect_uri: CB, code_verifier: VERIFIER }, auth);
    expect(r.status).toBe(200);
    return await r.json() as { access_token: string; refresh_token: string };
  };
  let seq = 0;
  const mcp = async (at: string | null, body: unknown, headers: Record<string, string> = {}) => {
    const r = await worker.fetch(new Request('http://app/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...(at !== null && { authorization: 'Bearer ' + at }), ...headers }, body: JSON.stringify(body) }), env);
    const t = await r.text();
    return { status: r.status, j: t ? JSON.parse(t) : null, h: r.headers };
  };
  const msg = (method: string, params?: unknown) => ({ jsonrpc: '2.0', id: ++seq, method, ...(params !== undefined && { params }) });
  const tool = (at: string, name: string, args: unknown = {}) => mcp(at, msg('tools/call', { name, arguments: args }));
  const out = (r: { j: any }) => JSON.parse(r.j.result.content[0].text);
  const expect401 = (r: { status: number; h: Headers }) => {
    expect(r.status).toBe(401);
    const h = r.h.get('www-authenticate')!;
    expect(h).toContain('error="invalid_token"');
    expect(h).toContain('resource_metadata="https://toastroll.com/.well-known/oauth-protected-resource/mcp"');
    expect(r.h.get('access-control-allow-origin')).toBe('*');
    expect(r.h.get('access-control-expose-headers')).toBe('WWW-Authenticate');
  };

  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, RESEND_API_KEY: '', PEPPER: 'pep', APP_URL: 'http://app', OPERATOR_EMAIL: 'ops@x' } as unknown as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    const ev = (id: string, code: string, names: string, guest: string) => env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at, expires_at, plan, tz) VALUES (?, ?, '2027-06-12', 'a@x', ?, ?, 0, 1, ?, 'full', 'Europe/Rome')")
      .bind(id, names, code, guest, now() + 86400 * 400);
    await env.DB.batch([
      ev('ba', await hmacHex('pep', A), 'Tim & Kylie', 'GbaXXXXX'),
      ev('bb', await hmacHex('pep', B), 'Ana & Raj', 'GbbXXXXX'),
      ev('bc', await hmacHex('pep', C), 'Mia & Sam', 'GbcXXXXX'),
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('muse','Muse',?,?,1,NULL)").bind(await secretHash(env, SECRET), JSON.stringify([CB])),
      env.DB.prepare("INSERT INTO oauth_clients VALUES ('other','Other',?,?,1,NULL)").bind(await secretHash(env, SECRET2), JSON.stringify([CB])),
    ]);
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('bearer read flow', async () => {
    const { access_token } = await tokens();
    const l = await mcp(access_token, msg('tools/list'));
    expect(l.status).toBe(200);
    expect(l.h.get('access-control-allow-origin')).toBe('*');
    expect(l.h.get('access-control-expose-headers')).toBe('WWW-Authenticate');
    expect(l.j.result.tools).toHaveLength(22);
    expect(l.j.result.tools.every((t: any) => !('cls' in t))).toBe(true);
    const w = await tool(access_token, 'get_wedding');
    expect(out(w).names).toBe('Tim & Kylie');
    const ev = await env.DB.prepare("SELECT mcp_calls, mcp_first_at FROM events WHERE id='ba'").first<any>();
    expect(ev.mcp_calls).toBe(1);
    expect(ev.mcp_first_at).not.toBeNull();
  });

  it('read-only token lists 7 tools, write call → 403 insufficient_scope', async () => {
    const { access_token } = await tokens('wedding:read');
    const names = (await mcp(access_token, msg('tools/list'))).j.result.tools.map((t: any) => t.name).sort();
    expect(names).toEqual(['get_budget', 'get_day_plan', 'get_moment_media', 'get_replay', 'get_rsvps', 'get_seating', 'get_wedding']);
    expect(out(await tool(access_token, 'get_budget'))).toHaveProperty('lines');
    for (const [name, args] of [['add_budget_line', { title: 'Cake' }], ['shift_plan', { moment_id: 'x', mins: 10 }], ['undo_shift', {}], ['update_seating', { rev: 'x', tables: [], guests: [] }]] as const) {
      const r = await tool(access_token, name, args);
      expect(r.status).toBe(403);
      const h = r.h.get('www-authenticate')!;
      expect(h).toContain('Bearer error="insufficient_scope"');
      expect(h).toContain('scope="wedding:read wedding:write"');
      expect(h).toContain('resource_metadata="https://toastroll.com/.well-known/oauth-protected-resource/mcp"');
      expect(r.h.get('access-control-allow-origin')).toBe('*');
      expect(r.j.id).toBe(seq);
    }
    const n = await env.DB.prepare("SELECT COUNT(*) n FROM budget_lines WHERE event_id='ba' AND title='Cake'").first<any>();
    expect(n.n).toBe(0);
  });

  it('bearer shift_plan previews first, then runs on confirm', async () => {
    const { access_token } = await tokens();
    const [id] = out(await tool(access_token, 'add_moments', { moments: [{ day: '2027-06-12', start_min: 900, len_min: 30, title: 'Vows' }] })).ids;
    const at = async () => (await env.DB.prepare('SELECT start_min FROM moments WHERE id=?').bind(id).first<any>()).start_min;
    const sup = out(await tool(access_token, 'add_supplier', { name: 'DJ Mike', role: 'dj', lang: 'en' })).id;
    await env.DB.batch([env.DB.prepare("UPDATE suppliers SET shared_at=1, email='dj@x.co' WHERE id=?").bind(sup),
      env.DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?, ?, '')").bind(id, sup)]);
    const rl = async (key: string) => (await env.DB.prepare('SELECT count FROM rl WHERE key=?').bind(key).first<any>())?.count ?? 0;
    const p = out(await tool(access_token, 'shift_plan', { moment_id: id, mins: 10 }));
    expect(p.preview.moves).toEqual([{ id, title: 'Vows', from_min: 900, to_min: 910 }]);
    expect(p.preview.emails).toEqual([{ supplier_id: sup, name: 'DJ Mike' }]);
    expect(await at()).toBe(900);
    expect([await rl('semail:ba'), await rl('shift:ba')]).toEqual([0, 0]); // AC10: the preview emails nobody
    expect(out(await tool(access_token, 'shift_plan', { moment_id: id, mins: 10, confirm: p.confirm })).moved).toEqual([id]);
    expect(await at()).toBe(910);
    expect([await rl('semail:ba'), await rl('shift:ba')]).toEqual([1, 1]);
    const again = await tool(access_token, 'shift_plan', { moment_id: id, mins: 10, confirm: p.confirm });
    expect(again.j.result.isError).toBe(true);
    expect(again.j.result.content[0].text).toBe('The plan changed since the preview, or this confirm was already used or expired. Preview again. (plan_changed, HTTP 409)');
    expect(await at()).toBe(910);
  });

  it('AC6: /oauth/revoke stops the next /mcp call', async () => {
    const { access_token, refresh_token } = await tokens();
    expect((await mcp(access_token, msg('tools/list'))).status).toBe(200);
    expect((await form('/oauth/revoke', { token: refresh_token }, basic('muse', SECRET))).status).toBe(200);
    expect401(await mcp(access_token, msg('tools/list')));
  });

  it('AC18: after the access token expires, a refresh gives a working one', async () => {
    const { access_token, refresh_token } = await tokens();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 3601_000);
    try {
      expect401(await mcp(access_token, msg('tools/list')));
      const r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token }, basic('muse', SECRET));
      expect(r.status).toBe(200);
      const fresh = (await r.json() as any).access_token;
      const l = await mcp(fresh, msg('tools/list'));
      expect(l.status).toBe(200);
      expect(l.j.result.tools).toHaveLength(22);
    } finally { vi.useRealTimers(); }
  });

  it('deleting the wedding revokes its grants at once, and restoring does not bring them back', async () => {
    const { access_token, refresh_token } = await tokens('wedding:write', C);
    expect((await mcp(access_token, msg('tools/list'))).status).toBe(200);
    const admin = (method: string, path: string, body?: unknown) => worker.fetch(new Request('http://app' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + C }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    expect((await admin('DELETE', '/api/event', { confirm: 'DELETE' })).status).toBe(200);
    expect401(await mcp(access_token, msg('tools/list')));
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM oauth_grants WHERE event_id='bc' AND revoked_at IS NULL").first<any>()).n).toBe(0);
    expect((await admin('POST', '/api/event/restore', {})).status).toBe(200);
    expect401(await mcp(access_token, msg('tools/list')));
    expect((await form('/oauth/token', { grant_type: 'refresh_token', refresh_token }, basic('muse', SECRET))).status).toBe(400);
  });

  it('token for A cannot read B', async () => {
    const a = (await tokens('wedding:write', A)).access_token, b = (await tokens('wedding:write', B)).access_token;
    expect((await tool(b, 'add_budget_line', { title: 'Only in B' })).j.result.isError).toBeUndefined();
    expect(out(await tool(a, 'get_wedding')).names).toBe('Tim & Kylie');
    expect(out(await tool(b, 'get_wedding')).names).toBe('Ana & Raj');
    expect(JSON.stringify(out(await tool(a, 'get_budget')))).not.toContain('Only in B');
    expect(JSON.stringify(out(await tool(b, 'get_budget')))).toContain('Only in B');
  });

  it('missing or unknown token → 401', async () => {
    const none = await mcp(null, msg('tools/list'));
    expect(none.status).toBe(401);
    expect(none.h.get('www-authenticate')).toContain('resource_metadata=');
    expect(none.h.get('access-control-expose-headers')).toBe('WWW-Authenticate');
    expect401(await mcp('x'.repeat(32), msg('tools/list')));
    const { refresh_token } = await tokens();
    expect401(await mcp(refresh_token, msg('tools/list'))); // a refresh token is not an access token
  });

  it('revoked grant 401 next call', async () => {
    const { access_token } = await tokens('wedding:write', B);
    expect((await mcp(access_token, msg('tools/list'))).status).toBe(200);
    const list = await worker.fetch(new Request('http://app/api/event/oauth-grants', { headers: { authorization: 'Bearer ' + B } }), env);
    const { grants } = await list.json() as any;
    const d = await worker.fetch(new Request('http://app/api/event/oauth-grants/' + grants[0].id, { method: 'DELETE', headers: { authorization: 'Bearer ' + B } }), env);
    expect(d.status).toBe(200);
    expect401(await mcp(access_token, msg('tools/list')));
  });

  it('expired access token 401, expired grant 401', async () => {
    const t1 = (await tokens()).access_token;
    await env.DB.prepare('UPDATE oauth_tokens SET expires_at=? WHERE hash=?').bind(now() - 1, await secretHash(env, t1)).run();
    expect401(await mcp(t1, msg('tools/list')));
    const t2 = (await tokens()).access_token;
    await env.DB.prepare('UPDATE oauth_grants SET expires_at=? WHERE id=(SELECT grant_id FROM oauth_tokens WHERE hash=?)').bind(now() - 1, await secretHash(env, t2)).run();
    expect401(await mcp(t2, msg('tools/list')));
  });

  it('deleted wedding 401', async () => {
    const t = (await tokens()).access_token;
    await env.DB.prepare("UPDATE events SET blocked_at=? WHERE id='ba'").bind(now()).run();
    try { expect401(await mcp(t, msg('tools/list'))); }
    finally { await env.DB.prepare("UPDATE events SET blocked_at=NULL WHERE id='ba'").run(); }
    expect((await mcp(t, msg('tools/list'))).status).toBe(200);
  });

  it('disabled client 401', async () => {
    const t = (await tokens('wedding:write', A, 'other')).access_token;
    expect((await mcp(t, msg('tools/list'))).status).toBe(200);
    await env.DB.prepare("UPDATE oauth_clients SET disabled_at=? WHERE id='other'").bind(now()).run();
    try { expect401(await mcp(t, msg('tools/list'))); }
    finally { await env.DB.prepare("UPDATE oauth_clients SET disabled_at=NULL WHERE id='other'").run(); }
  });

  it('foreign Origin 403', async () => {
    const t = (await tokens()).access_token;
    const r = await mcp(t, msg('tools/list'), { origin: 'https://evil.example' });
    expect(r.status).toBe(403);
    expect(r.h.get('access-control-allow-origin')).toBe('*');
    expect((await mcp(t, msg('tools/list'), { origin: 'https://toastroll.com' })).status).toBe(200);
    expect((await mcp(null, msg('tools/list'), { origin: 'https://evil.example' })).status).toBe(403);
  });

  it('protocolVersion echo', async () => {
    const t = (await tokens('wedding:read')).access_token;
    for (const [asked, got] of [['2025-06-18', '2025-06-18'], ['2025-11-25', '2025-11-25'], ['2026-07-28', '2026-07-28'], ['2024-11-05', '2025-06-18'], [undefined, '2025-06-18']]) {
      const r = await mcp(t, msg('initialize', { ...(asked && { protocolVersion: asked }), capabilities: {}, clientInfo: { name: 't', version: '1' } }));
      expect(r.j.result.protocolVersion).toBe(got);
      expect(r.j.result.instructions).toContain('Tim & Kylie');
    }
  });

  it('last_used_at updated at most once a minute', async () => {
    const t = (await tokens()).access_token;
    const gid = (await env.DB.prepare('SELECT grant_id FROM oauth_tokens WHERE hash=?').bind(await secretHash(env, t)).first<any>()).grant_id;
    const used = async () => (await env.DB.prepare('SELECT last_used_at FROM oauth_grants WHERE id=?').bind(gid).first<any>()).last_used_at;
    expect(await used()).toBeNull();
    await mcp(t, msg('ping'));
    expect(await used()).toBeGreaterThan(now() - 5);
    await env.DB.prepare('UPDATE oauth_grants SET last_used_at=? WHERE id=?').bind(now() - 30, gid).run();
    await mcp(t, msg('ping'));
    expect(await used()).toBeLessThanOrEqual(now() - 30);
    await env.DB.prepare('UPDATE oauth_grants SET last_used_at=? WHERE id=?').bind(now() - 120, gid).run();
    await mcp(t, msg('ping'));
    expect(await used()).toBeGreaterThan(now() - 5);
  });

  it('no secret in logs or results', async () => {
    const spy = vi.spyOn(console, 'log');
    const results: any[] = [];
    try {
      const j = await tokens();
      const r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: j.refresh_token }, basic('muse', SECRET));
      const j2 = await r.json() as any;
      for (const at of [j.access_token, j2.access_token]) {
        results.push((await mcp(at, msg('initialize', { protocolVersion: '2025-06-18' }))).j);
        results.push((await mcp(at, msg('tools/list'))).j);
        for (const name of ['get_wedding', 'get_day_plan', 'get_budget', 'get_seating', 'get_replay']) {
          const res = await tool(at, name);
          results.push(res.j);
          if (!res.j.result.isError) expect([...keysDeep(out(res))].filter(k => SECRET_KEYS.includes(k))).toEqual([]);
        }
        results.push((await tool(at, 'add_budget_line', { title: 'Flowers' })).j);
        results.push((await tool(at, 'nope')).j);
      }
      await mcp(j.refresh_token, msg('tools/list'));
      await mcp(j.access_token + 'x', msg('tools/list'));
      const secrets = [...codes, j.access_token, j.refresh_token, j2.access_token, j2.refresh_token, SECRET];
      const logged = spy.mock.calls.map(c => c.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')).join('\n');
      const shown = JSON.stringify(results);
      for (const s of secrets) { expect(logged).not.toContain(s); expect(shown).not.toContain(s); }
      expect(logged).not.toContain('Bearer');
    } finally { spy.mockRestore(); }
  });
});
