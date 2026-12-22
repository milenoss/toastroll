import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

// In development, / is the homepage document (home.html + src/home) and /sample-dashboard the sample dashboard (dash.html + src/dash), rendered on the server like the build does.
// They answer these paths themselves: the Cloudflare plugin would otherwise serve the app shell for them.
const OWN: Record<string, string> = { '/': 'home.html', '/sample-dashboard': 'dash.html' };
const homeInDev = (): Plugin => ({
  name: 'home-in-dev', apply: 'serve',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const path = /^(\/|\/sample-dashboard\/?)(\?|#|$)/.exec(req.url ?? '')?.[1].replace(/(.)\/$/, '$1');
      if (req.method !== 'GET' || !path) return next();
      try {
        const { render } = await server.ssrLoadModule('/src/app/prerender.tsx');
        const html = await server.transformIndexHtml(req.url!, readFileSync(OWN[path], 'utf8'));
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html.replace('<!--page-->', () => render(path)));
      } catch (e) { next(e); }
    });
  },
});

export default defineConfig({
  plugins: [homeInDev(), react(), cloudflare()],
  // Four documents: the app, the homepage (src/home), the sample dashboard (src/dash) and the invitation (src/invite). Top-level rollupOptions would reach the Worker build too.
  environments: { client: { build: { rollupOptions: { input: ['index.html', 'home.html', 'dash.html', 'invite.html'] } } } },
});
