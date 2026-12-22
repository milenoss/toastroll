import { type Env, type Event, DAY, HttpError, genCode, hmacHex, hourly, now, randId, readText, safeEqual, sha256 } from './lib';

export const ISSUER = 'https://toastroll.com', RESOURCE = ISSUER + '/mcp';
export const RESOURCE_METADATA_URL = ISSUER + '/.well-known/oauth-protected-resource/mcp';
export type Scope = 'wedding:read' | 'wedding:write';
export type Kind = 'code' | 'refresh' | 'confirm';
export type Client = { id: string; name: string; redirect_uris: string[]; secret_hash: string };
// oauth_tokens row for code and refresh. A confirm row (the confirms table) has event_id, tool, args_hash and fp instead of grant_id, kind, client_id and rotated_at.
export type TokenRow = { hash: string; expires_at: number; used_at: number | null; grant_id?: string; kind?: string; extra?: string | null; client_id?: string | null; rotated_at?: number | null; child?: string | null;
  event_id?: string; tool?: string; args_hash?: string; fp?: string };

// The widest scope requested. Missing means read, an unknown word means null.
export function parseScope(s: string | null | undefined): Scope | null {
  const words = (s ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return 'wedding:read';
  let out: Scope = 'wedding:read';
  for (const w of words) {
    if (w === 'wedding:write') out = w;
    else if (w !== 'wedding:read') return null;
  }
  return out;
}

export const secretHash = (env: Env, v: string) => hmacHex(env.PEPPER, 'oauth:' + v);

export async function getClient(env: Env, id: string): Promise<Client | null> {
  const r = await env.DB.prepare('SELECT id, name, redirect_uris, secret_hash FROM oauth_clients WHERE id=? AND disabled_at IS NULL').bind(id).first<{ id: string; name: string; redirect_uris: string; secret_hash: string }>();
  if (!r) return null;
  let uris: string[] = [];
  try { const j = JSON.parse(r.redirect_uris); if (Array.isArray(j)) uris = j.map(String); } catch { /* bad row: no redirect matches */ }
  return { id: r.id, name: r.name, redirect_uris: uris, secret_hash: r.secret_hash };
}

// Atomic single use: zero rows means used, expired or unknown. Confirms live in their own table.
export async function claim(env: Env, hash: string, kind: Kind): Promise<TokenRow | null> {
  const t = now();
  return kind === 'confirm'
    ? env.DB.prepare('UPDATE confirms SET used_at=? WHERE hash=? AND used_at IS NULL AND expires_at>? RETURNING *').bind(t, hash, t).first<TokenRow>()
    : env.DB.prepare('UPDATE oauth_tokens SET used_at=? WHERE hash=? AND kind=? AND used_at IS NULL AND expires_at>? RETURNING *').bind(t, hash, kind, t).first<TokenRow>();
}

// A one-time confirm for an AI write. Returns the raw value (the caller never stores it); the stored hash is secretHash(env, 'confirm:' + raw).
export async function mintConfirm(env: Env, ttl: number, x: { event_id: string; tool: string; args_hash: string; fp: string }): Promise<string> {
  const raw = genCode(32);
  await env.DB.prepare('INSERT INTO confirms (hash, event_id, tool, args_hash, fp, expires_at) VALUES (?,?,?,?,?,?)')
    .bind(await secretHash(env, 'confirm:' + raw), x.event_id, x.tool, x.args_hash, x.fp, now() + ttl).run();
  return raw;
}
// The oauth_tokens insert for a raw value, for callers that batch it with other writes.
export async function tokenStmt(env: Env, raw: string, grantId: string, kind: 'code' | 'refresh' | 'access', ttl: number, extra?: Record<string, unknown>) {
  return env.DB.prepare('INSERT INTO oauth_tokens (hash, grant_id, kind, expires_at, extra, client_id) VALUES (?,?,?,?,?,?)')
    .bind(await secretHash(env, raw), grantId, kind, now() + ttl, extra ? JSON.stringify(extra) : null, (extra?.client_id as string | undefined) ?? null);
}

// Marks matching grants revoked. Tokens stay but die with their grant. revokeStmt is the same update, for callers that batch it.
type Where = { eventId?: string; grantId?: string; clientId?: string };
export function revokeStmt(env: Env, where: Where): D1PreparedStatement | null {
  const conds: string[] = [], vals: string[] = [];
  if (where.eventId) { conds.push('event_id=?'); vals.push(where.eventId); }
  if (where.grantId) { conds.push('id=?'); vals.push(where.grantId); }
  if (where.clientId) { conds.push('client_id=?'); vals.push(where.clientId); }
  if (!conds.length) return null;
  return env.DB.prepare(`UPDATE oauth_grants SET revoked_at=? WHERE revoked_at IS NULL AND ${conds.join(' AND ')}`).bind(now(), ...vals);
}
export async function revokeGrants(env: Env, where: Where): Promise<void> {
  await revokeStmt(env, where)?.run();
}

const META = '/.well-known/oauth-protected-resource', AS_META = '/.well-known/oauth-authorization-server';
export const isMetadataPath = (p: string) => p === AS_META || p === META || p === META + '/mcp';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id', 'access-control-max-age': '86400' };
export const corsPreflight = () => new Response(null, { status: 204, headers: CORS });

// WWW-Authenticate value for a 401 on /mcp. extra is e.g. 'error="invalid_token"'.
export const bearerChallenge = (extra?: string) =>
  `Bearer resource_metadata="${RESOURCE_METADATA_URL}", scope="wedding:read"${extra ? ', ' + extra : ''}`;

export function oauthError(error: string, description: string, status = 400): Response {
  return new Response(JSON.stringify({ error, error_description: description }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', pragma: 'no-cache' } });
}

const doc = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600', ...CORS } });

// ---- authorize and consent ----
export const GRANT_TTL = 365 * DAY, CODE_TTL = 300;
export type AuthParams = { client_id: string; redirect_uri: string; state: string; code_challenge: string; scope: Scope; resource: string };
export type AuthCheck = { ok: true; client: Client; scope: Scope; p: AuthParams } | { ok: false; redirect?: string; page?: string };

// The client's redirect with our answer. Built with the URL API so nothing the client sent can break out of a parameter.
export function back(redirectUri: string, params: Record<string, string>, state: string): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (state) u.searchParams.set('state', state);
  u.searchParams.set('iss', ISSUER);
  return u.toString();
}

const BAD_LINK = 'This connection link is not valid. Go back to your assistant and try connecting again.';
const one = (q: URLSearchParams, k: string) => { const v = q.getAll(k); return v.length === 1 ? v[0] : v.length ? null : ''; }; // null: sent twice

// Every check on an authorize request. A bad client or redirect never redirects (page); anything else goes back with an RFC error.
export async function checkAuthorize(env: Env, q: URLSearchParams): Promise<AuthCheck> {
  const clientId = one(q, 'client_id'), redirectUri = one(q, 'redirect_uri');
  const client = clientId ? await getClient(env, clientId) : null;
  if (!client || !redirectUri || !client.redirect_uris.includes(redirectUri)) return { ok: false, page: BAD_LINK };
  const state = one(q, 'state');
  const err = (error: string, desc: string): AuthCheck => ({ ok: false, redirect: back(redirectUri, { error, error_description: desc }, state ?? '') });
  if (state === null) return err('invalid_request', 'state was sent more than once.');
  if (one(q, 'response_type') !== 'code') return err('unsupported_response_type', 'Only response_type=code is supported.');
  const challenge = one(q, 'code_challenge');
  if (!challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return err('invalid_request', 'A PKCE code_challenge is required.');
  if (one(q, 'code_challenge_method') !== 'S256') return err('invalid_request', 'Only the S256 code_challenge_method is supported.');
  const resource = one(q, 'resource');
  if (resource === null || (resource && resource !== RESOURCE)) return err('invalid_target', 'The resource must be ' + RESOURCE + '.');
  const rawScope = one(q, 'scope'), scope = rawScope === null ? null : parseScope(rawScope);
  if (!scope) return err('invalid_scope', 'Scopes are wedding:read and wedding:write.');
  return { ok: true, client, scope, p: { client_id: client.id, redirect_uri: redirectUri, state, code_challenge: challenge, scope, resource: RESOURCE } };
}

// After the couple allowed it: one live grant per assistant and wedding, then a single-use code. Returns the redirect.
export async function grantAndCode(env: Env, ev: Event, p: AuthParams, scope: Scope): Promise<string> {
  const id = randId(), t = now(), code = genCode(32);
  await env.DB.batch([ // all or nothing: a failure leaves the old grant live
    env.DB.prepare('UPDATE oauth_grants SET revoked_at=? WHERE revoked_at IS NULL AND client_id=? AND event_id=?').bind(t, p.client_id, ev.id),
    env.DB.prepare('INSERT INTO oauth_grants (id, event_id, client_id, scope, created_at, expires_at) VALUES (?,?,?,?,?,?)').bind(id, ev.id, p.client_id, scope, t, t + GRANT_TTL),
    await tokenStmt(env, code, id, 'code', CODE_TTL, { redirect_uri: p.redirect_uri, code_challenge: p.code_challenge, resource: p.resource, client_id: p.client_id }),
  ]);
  return back(p.redirect_uri, { code }, p.state);
}

const errorPage = (msg: string) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Toast Roll</title></head>` +
  `<body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 16px"><h1 style="font-size:1.25rem">Can't connect</h1><p>${msg}</p></body></html>`,
  { status: 400, headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" } });

async function authorize(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return oauthError('invalid_request', 'Use GET.', 405);
  const r = await checkAuthorize(env, new URL(req.url).searchParams);
  if (!r.ok) return r.redirect ? new Response(null, { status: 302, headers: { location: r.redirect } }) : errorPage(r.page!);
  const page = await env.ASSETS.fetch(new URL('/e', req.url));
  const out = new Response(page.body, page);
  out.headers.set('x-robots-tag', 'noindex');
  const csp = out.headers.get('content-security-policy'); // keep the page's CSP when it already forbids framing
  if (!csp || !/frame-ancestors\s+'none'/.test(csp)) out.headers.set('content-security-policy', csp ? csp.replace(/;?\s*frame-ancestors[^;]*/, '') + "; frame-ancestors 'none'" : "frame-ancestors 'none'");
  return out;
}

// ---- token and revoke ----
export const ACCESS_TTL = 3600, REFRESH_TTL = 30 * DAY, REFRESH_GRACE = 30; // the grace also covers a code retried by its own client
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
type Ctx = { known?: string }; // a real client id, once seen: its failures count toward its limit

// RFC 6749 2.3.1: Basic, with id and secret form-url-decoded, or both in the body. Never both methods.
async function authClient(req: Request, env: Env, f: URLSearchParams, ctx: Ctx): Promise<Client | Response> {
  const h = req.headers.get('authorization'), isBasic = !!h && /^basic\s/i.test(h);
  const bad = () => {
    const r = oauthError('invalid_client', 'Client authentication failed.', 401);
    if (isBasic) r.headers.set('www-authenticate', 'Basic realm="toastroll"');
    return r;
  };
  let id: string | null, secret: string | null;
  if (isBasic) {
    if (f.has('client_secret')) return oauthError('invalid_request', 'Use one client authentication method.');
    try {
      const dec = atob(h!.replace(/^basic\s+/i, '').trim()), i = dec.indexOf(':');
      if (i < 0) return bad();
      const form = (v: string) => decodeURIComponent(v.replace(/\+/g, ' '));
      id = form(dec.slice(0, i)); secret = form(dec.slice(i + 1));
    } catch { return bad(); }
    const bodyId = one(f, 'client_id');
    if (bodyId && bodyId !== id) return bad();
  } else { id = one(f, 'client_id'); secret = one(f, 'client_secret'); }
  if (!id || !secret) return bad();
  const client = await getClient(env, id);
  if (client) ctx.known = client.id;
  if (!client) return bad();
  // A client added without PEPPER (scripts/oauth-client.mjs) stores 'sha256:<hex>'; its 32-character random secret needs no key.
  const want = client.secret_hash.startsWith('sha256:') ? 'sha256:' + await sha256(secret) : await secretHash(env, secret);
  if (!safeEqual(want, client.secret_hash)) return bad();
  return client;
}

// The form body, or an error. Duplicated parameters are refused (RFC 6749 3.2).
async function readForm(req: Request): Promise<URLSearchParams | Response> {
  if (req.method !== 'POST') return oauthError('invalid_request', 'Use POST.', 405);
  if (!/^application\/x-www-form-urlencoded\s*(;|$)/i.test(req.headers.get('content-type') ?? '')) return oauthError('invalid_request', 'Send the body as application/x-www-form-urlencoded.');
  let text: string;
  try { text = await readText(req, 16_384); } catch { return oauthError('invalid_request', 'That request is too large.', 413); }
  const f = new URLSearchParams(text);
  for (const k of new Set(f.keys())) if (f.getAll(k).length > 1) return oauthError('invalid_request', k + ' was sent more than once.');
  return f;
}

const scopeText = (s: Scope) => s === 'wedding:write' ? 'wedding:read wedding:write' : 'wedding:read';
const grantErr = () => oauthError('invalid_grant', 'The code or refresh token is not valid. Sign in again.');

// from: the refresh token this pair replaces; it records the pair's hashes, so a retry can swap a pair whose response was lost
async function issue(env: Env, grantId: string, clientId: string, scope: Scope, extra: D1PreparedStatement[] = [], from?: string): Promise<Response> {
  const access = genCode(32), refresh = genCode(32);
  if (from) extra = [...extra, env.DB.prepare('UPDATE oauth_tokens SET child=? WHERE hash=?').bind(JSON.stringify([await secretHash(env, access), await secretHash(env, refresh)]), from)];
  await env.DB.batch([...extra,
    await tokenStmt(env, access, grantId, 'access', ACCESS_TTL, { client_id: clientId }),
    await tokenStmt(env, refresh, grantId, 'refresh', REFRESH_TTL, { client_id: clientId })]);
  return new Response(JSON.stringify({ access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: scopeText(scope) }),
    { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', pragma: 'no-cache' } });
}

type Grant = { id: string; scope: Scope; expires_at: number; revoked_at: number | null; client_id: string };
const liveFor = (g: Grant | null, clientId: string): g is Grant => !!g && g.revoked_at == null && g.expires_at > now() && g.client_id === clientId;
const getGrant = (env: Env, id: string | undefined) => env.DB.prepare('SELECT id, scope, expires_at, revoked_at, client_id FROM oauth_grants WHERE id=?').bind(id ?? '').first<Grant>();

// claim() spends a code or refresh token before the new tokens are written. If that write fails (a database hiccup),
// the token is released again, so the client's retry works instead of being taken for a replay that revokes the grant.
async function unclaimOnError(env: Env, hash: string, go: () => Promise<Response>) {
  try { return await go(); }
  catch (e) { await env.DB.prepare('UPDATE oauth_tokens SET used_at=NULL WHERE hash=? AND rotated_at IS NULL AND child IS NULL').bind(hash).run().catch(() => {}); throw e; }
}
async function exchangeCode(env: Env, f: URLSearchParams, client: Client): Promise<Response> {
  const code = one(f, 'code'), redirectUri = one(f, 'redirect_uri'), verifier = one(f, 'code_verifier'), resource = one(f, 'resource');
  if (!code || !redirectUri || !verifier) return oauthError('invalid_request', 'code, redirect_uri and code_verifier are required.');
  if (resource && resource !== RESOURCE) return oauthError('invalid_target', 'The resource must be ' + RESOURCE + '.');
  const hash = await secretHash(env, code), row = await claim(env, hash, 'code');
  if (!row) {
    // A used code again. Its own client within 30 s is a retry after a timeout (the winner's tokens stay good); anything else is replay and burns the grant.
    const old = await env.DB.prepare("SELECT grant_id, used_at, client_id FROM oauth_tokens WHERE hash=? AND kind='code'").bind(hash).first<{ grant_id: string; used_at: number | null; client_id: string | null }>();
    if (old?.used_at != null && !(now() - old.used_at <= REFRESH_GRACE && old.client_id === client.id)) await revokeGrants(env, { grantId: old.grant_id });
    return grantErr();
  }
  let x: Record<string, string> = {};
  try { x = JSON.parse(row.extra ?? '{}') ?? {}; } catch { /* no extra: every check below fails */ }
  const grant = await getGrant(env, row.grant_id);
  if (x.client_id !== client.id || row.client_id !== client.id || !liveFor(grant, client.id) || x.redirect_uri !== redirectUri || !VERIFIER.test(verifier)) return grantErr();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (!x.code_challenge || !safeEqual(challenge, x.code_challenge)) return grantErr();
  return unclaimOnError(env, hash, () => issue(env, grant.id, client.id, grant.scope));
}

async function refreshToken(env: Env, f: URLSearchParams, client: Client): Promise<Response> {
  const raw = one(f, 'refresh_token'), resource = one(f, 'resource'), rawScope = one(f, 'scope');
  if (!raw) return oauthError('invalid_request', 'refresh_token is required.');
  if (resource && resource !== RESOURCE) return oauthError('invalid_target', 'The resource must be ' + RESOURCE + '.');
  const hash = await secretHash(env, raw);
  const tok = () => env.DB.prepare("SELECT * FROM oauth_tokens WHERE hash=? AND kind='refresh'").bind(hash).first<TokenRow>();
  // Reuse of a rotated token. The same client within 30 s is a retry after a timeout: if the pair it was swapped for is still unused
  // (the response was lost), that pair is deleted and a new one issued, so only one pair is ever live. Otherwise refused, grant kept.
  // Anything else is replay and burns the grant.
  const reused = async (r: TokenRow) => {
    const at = r.rotated_at ?? r.used_at!; // used_at covers a rotation still in flight
    if (!(now() - at <= REFRESH_GRACE && r.client_id === client.id)) { await revokeGrants(env, { grantId: r.grant_id }); return grantErr(); }
    let kids: string[] = [];
    try { kids = JSON.parse(r.child ?? '[]'); } catch { /* no record: refuse */ }
    const grant = await getGrant(env, r.grant_id);
    if (r.rotated_at == null || kids.length !== 2 || !liveFor(grant, client.id)) return grantErr();
    // the unused refresh half is the lock: of two retries at once only one deletes it
    if (!(await env.DB.prepare("DELETE FROM oauth_tokens WHERE hash=? AND kind='refresh' AND used_at IS NULL").bind(kids[1]).run()).meta.changes) return grantErr();
    return issue(env, grant.id, client.id, grant.scope, [env.DB.prepare("DELETE FROM oauth_tokens WHERE hash=? AND kind='access'").bind(kids[0])], hash);
  };
  const r = await tok();
  if (!r) return grantErr();
  if (r.used_at != null) return reused(r);
  const grant = await getGrant(env, r.grant_id);
  if (r.client_id !== client.id || r.expires_at <= now() || !liveFor(grant, client.id)) return grantErr();
  let scope = grant.scope;
  if (rawScope) {
    const want = parseScope(rawScope);
    if (!want || (want === 'wedding:write' && grant.scope !== 'wedding:write')) return oauthError('invalid_scope', 'A refresh can only keep or narrow the scope.');
    scope = want;
  }
  if (!(await claim(env, hash, 'refresh'))) { const again = await tok(); return again?.used_at != null ? reused(again) : grantErr(); }
  const extra = [env.DB.prepare('UPDATE oauth_tokens SET rotated_at=? WHERE hash=?').bind(now(), hash)];
  if (scope !== grant.scope) extra.push(env.DB.prepare('UPDATE oauth_grants SET scope=? WHERE id=?').bind(scope, grant.id)); // the grant's scope is what /mcp reads
  return unclaimOnError(env, hash, () => issue(env, grant.id, client.id, scope, extra, hash));
}

async function tokenEndpoint(req: Request, env: Env, ctx: Ctx): Promise<Response> {
  const f = await readForm(req);
  if (f instanceof Response) return f;
  const client = await authClient(req, env, f, ctx);
  if (client instanceof Response) return client;
  const gt = one(f, 'grant_type');
  if (gt === 'authorization_code') return exchangeCode(env, f, client);
  if (gt === 'refresh_token') return refreshToken(env, f, client);
  return gt ? oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.') : oauthError('invalid_request', 'grant_type is required.');
}

// RFC 7009. Only the authenticated client's own tokens count; the answer is the same either way.
async function revokeEndpoint(req: Request, env: Env, ctx: Ctx): Promise<Response> {
  const f = await readForm(req);
  if (f instanceof Response) return f;
  const client = await authClient(req, env, f, ctx);
  if (client instanceof Response) return client;
  const raw = one(f, 'token');
  if (raw) {
    const t = await env.DB.prepare("SELECT t.grant_id FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id WHERE t.hash=? AND t.kind IN ('access','refresh') AND t.client_id=? AND g.client_id=?")
      .bind(await secretHash(env, raw), client.id, client.id).first<{ grant_id: string }>();
    if (t) await revokeGrants(env, { grantId: t.grant_id });
  }
  return new Response(null, { status: 200, headers: { 'cache-control': 'no-store', pragma: 'no-cache' } });
}

// Wrong secrets for a real client count toward oauthc:<id> (300 an hour). Never per IP. Successes and grant errors are never blocked.
async function guarded(req: Request, env: Env, fn: (req: Request, env: Env, ctx: Ctx) => Promise<Response>): Promise<Response> {
  const ctx: Ctx = {};
  let res: Response;
  try { res = await fn(req, env, ctx); }
  catch (e) { if (e instanceof HttpError) res = oauthError('invalid_request', e.message, e.status); else throw e; }
  if (res.status === 401 && ctx.known) { // only invalid_client is a 401 here
    try { await hourly(env, 'oauthc:' + ctx.known, 300); }
    catch (e) { if (e instanceof HttpError) return oauthError('invalid_request', 'Too many failed attempts. Wait a while and try again.', 429); throw e; }
  }
  return res;
}

// null means this is not an OAuth path.
export async function handleOAuth(req: Request, env: Env): Promise<Response | null> {
  const path = new URL(req.url).pathname;
  if (path === '/oauth/authorize') return authorize(req, env);
  if (path === '/oauth/token') return guarded(req, env, tokenEndpoint);
  if (path === '/oauth/revoke') return guarded(req, env, revokeEndpoint);
  if (isMetadataPath(path)) {
    if (req.method === 'OPTIONS') return corsPreflight();
    if (req.method !== 'GET' && req.method !== 'HEAD') return oauthError('invalid_request', 'Use GET.', 405);
    if (path === AS_META) return doc({
      issuer: ISSUER,
      authorization_endpoint: ISSUER + '/oauth/authorize',
      token_endpoint: ISSUER + '/oauth/token',
      revocation_endpoint: ISSUER + '/oauth/revoke',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      scopes_supported: ['wedding:read', 'wedding:write'],
      authorization_response_iss_parameter_supported: true,
    });
    return doc({ resource: RESOURCE, authorization_servers: [ISSUER], scopes_supported: ['wedding:read', 'wedding:write'], bearer_methods_supported: ['header'] });
  }
  if (path.startsWith('/oauth/') || path.startsWith('/.well-known/oauth-')) return oauthError('not_found', 'No such OAuth endpoint.', 404);
  return null;
}
