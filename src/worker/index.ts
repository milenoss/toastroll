import { type Env, HttpError, json, operator } from './lib';
import { handleApi } from './api';
import { handleMcp, handleMcpBearer } from './mcp';
import { runCron } from './cron';
import { handleOAuth, corsPreflight, isMetadataPath } from './oauth';

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

export default {
  async fetch(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const path = new URL(req.url).pathname, mcp = path.startsWith('/mcp/'),
      bare = path === '/mcp', oauth = path.startsWith('/oauth/') || path.startsWith('/.well-known/oauth-');
    // /e/<code> guest pages: the SPA shell, kept out of search results (they carry couples' names)
    if (!path.startsWith('/api/') && !mcp && !bare && !oauth) {
      // /i/<token>: the invitation page (invite.html, src/invite), its own document like the homepage
      const page = await env.ASSETS.fetch(new URL(path.startsWith('/i/') ? '/invite' : '/e', req.url));
      const out = new Response(page.body, page);
      out.headers.set('x-robots-tag', 'noindex');
      for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v); // /s/<token> must not leak via Referer
      return out;
    }
    let res: Response;
    try {
      if (bare && req.method === 'OPTIONS') res = corsPreflight();
      else if (bare) res = await handleMcpBearer(req, env);
      else if (oauth) res = (await handleOAuth(req, env))!;
      else res = mcp ? await handleMcp(req, env) : await handleApi(req, env, undefined, ctx && (p => ctx.waitUntil(p)));
    } catch (e) {
      if (e instanceof HttpError) res = json({ error: e.code, message: e.message }, e.status);
      else {
        console.log(JSON.stringify({ error: String(e).slice(0, 200), path: mcp ? '/mcp/*' : bare ? '/mcp*' : oauth ? '/oauth/*' : path.replace(/^\/api\/(i|s)\/[^/]+/, '/api/$1/*') })); // the link is a secret
        res = json({ error: 'server', message: 'Something went wrong on our side. Try again in a moment.' }, 500);
      }
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    if (!isMetadataPath(path)) out.headers.set('cache-control', 'no-store'); // metadata sets its own public max-age
    if (bare) { out.headers.set('access-control-allow-origin', '*'); out.headers.set('access-control-expose-headers', 'WWW-Authenticate'); } // every /mcp answer, 401 and 403 included
    return out;
  },
  async scheduled(_: ScheduledController, env: Env) {
    try { await runCron(env); }
    catch (e) { await operator(env, 'Cron exception', String((e as Error)?.stack || e).slice(0, 2000)); throw e; }
  },
} satisfies ExportedHandler<Env>;
