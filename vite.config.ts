import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

// In development, / is the homepage document (home.html + src/home), rendered on the server like the build does.
// It answers / itself: the Cloudflare plugin would otherwise serve the app shell for it.
const homeInDev = (): Plugin => ({
  name: 'home-in-dev', apply: 'serve',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (req.method !== 'GET' || !/^\/(\?|#|$)/.test(req.url ?? '')) return next();
      try {
        const { render } = await server.ssrLoadModule('/src/app/prerender.tsx');
        const html = await server.transformIndexHtml(req.url!, readFileSync('home.html', 'utf8'));
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html.replace('<!--page-->', () => render('/')));
      } catch (e) { next(e); }
    });
  },
});

export default defineConfig({
  plugins: [homeInDev(), react(), cloudflare()],
  // Two documents: the app, and the homepage (src/home). Top-level rollupOptions would reach the Worker build too.
  environments: { client: { build: { rollupOptions: { input: ['index.html', 'home.html'] } } } },
});
