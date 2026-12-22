// After `vite build`: writes crawlable HTML for public pages, noindex shells for app routes, 404.html and sitemap.xml.
// The browser app still boots with createRoot and replaces this markup, so there's nothing to hydrate.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { execSync } from 'node:child_process';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const OUT = 'dist/client';
const template = readFileSync(`${OUT}/index.html`, 'utf8'); // the app, behind every page but the homepage
// The script both own documents share is its own file. At normal priority it races the first pictures: +0.4 s to the first view on slow 4G (check-home.mjs)
const own = file => readFileSync(`${OUT}/${file}`, 'utf8').replace(/<link rel="modulepreload"(?=[^>]*\/load3d-)/, '$& fetchpriority="low"');
const homeTemplate = own('home.html'); // src/home: its own styles and scripts, no React
const dashTemplate = own('dash.html'); // src/dash: the sample dashboard, the same kind of document
const OWN = new Map([['/', homeTemplate], ['/sample-dashboard', dashTemplate]]); // pages with their own document: <!--page--> is swapped, the app's #root is not
globalThis.location = new URL('https://toastroll.com/'); // ui.tsx builds the sample card's short link from location

const vite = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { render, PAGES, FAQ, DEFAULT_TITLE, SITE, MOVED, llmsBlog } = await vite.ssrLoadModule('/src/app/prerender.tsx');
// every /path a blog post links to must be a real page: the weekly post routine can't ship a link to a 404
const APP = new Set(['/', '/new', '/admin', '/admin/recover', '/pro', '/pro/recover']);
for (const f of readdirSync('content/blog').filter(f => f.endsWith('.md')))
  for (const [, p] of readFileSync(`content/blog/${f}`, 'utf8').matchAll(/\]\((\/[^)\s]*)\)/g))
    if (!PAGES[p] && !MOVED[p] && !APP.has(p)) throw new Error(`content/blog/${f} links to ${p}, which is not a page`);

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const ORG = { '@context': 'https://schema.org', '@type': 'Organization', name: 'Toast Roll', url: SITE, logo: `${SITE}/icon-512.png`, email: 'hello@toastroll.com',
  sameAs: ['https://www.instagram.com/toastroll/', 'https://www.tiktok.com/@toastrollweddings', 'https://www.pinterest.com/toastrollweddings/', 'https://uk.trustpilot.com/review/toastroll.com'] };
const HOME = {
  title: DEFAULT_TITLE,
  description: 'Wedding guest photo album by QR code: guests upload from their phone, no app, unlimited guests, $39 once. Free budget, seating and day plan too.',
};

function page(path, { title, description }, body, extra = '', from = template) {
  const url = SITE + (path === '/' ? '/' : path);
  const head = [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" /><meta property="og:site_name" content="Toast Roll" />`,
    `<meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${url}" /><meta property="og:image" content="${SITE}/og-2.jpg" />`,
    `<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    ld(ORG), extra,
  ].join('\n    ');
  const html = shell({ title, description }, head + '\n  ', from);
  return [...OWN.values()].includes(from) ? html.replace('<!--page-->', () => body) : html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
}
const shell = ({ title, description }, head, from = template) => from
  .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
  .replace(/<meta name="description" content=".*?" \/>/, `<meta name="description" content="${esc(description)}" />`)
  .replace('</head>', `  ${head}</head>`);
const write = (file, html) => { mkdirSync(dirname(`${OUT}/${file}`), { recursive: true }); writeFileSync(`${OUT}/${file}`, html); };

write('index.html', page('/', HOME, render('/'), [
  ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Toast Roll', url: `${SITE}/` }),
  ld({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Toast Roll', url: `${SITE}/`, applicationCategory: 'LifestyleApplication', operatingSystem: 'Web',
    description: HOME.description, offers: { '@type': 'AggregateOffer', lowPrice: '0', highPrice: '79', priceCurrency: 'USD', offerCount: 3 } /* free, $39, $79; business plans live on /sample-venue */ }),
  ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }),
].join('\n    '), homeTemplate));
rmSync(`${OUT}/home.html`); // or /home would be a second homepage
const faqLd = qa => ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
// US/UK twins: both pages list themselves and each other; x-default is the US page.
const hreflang = (path, alt) => {
  const self = alt.hreflang === 'en-us' ? 'en-gb' : 'en-us', us = self === 'en-us' ? path : alt.path;
  return [[self, path], [alt.hreflang, alt.path], ['x-default', us]].map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${SITE}${p}" />`).join('\n    ');
};
for (const [path, p] of Object.entries(PAGES)) write(path.slice(1) + '.html', page(path, p, render(path), [
  ...(p.alt ? [hreflang(path, p.alt)] : []), ...(p.faq ? [faqLd(p.faq)] : []), ...(p.ld ?? []).map(o => ld({ '@context': 'https://schema.org', ...o })),
].join('\n    '), OWN.get(path) ?? template));
rmSync(`${OUT}/dash.html`); // or /dash would be a second copy of the sample

const noindex = '<meta name="robots" content="noindex" />\n  ';
write('404.html', shell({ title: 'Page not found · Toast Roll', description: HOME.description }, noindex).replace('<div id="root"></div>', `<div id="root">${render('/404')}</div>`));
for (const r of ['new', 'admin', 'admin/recover', 'admin/confirm', 'e', 'pro', 'pro/recover']) write(`${r}.html`, shell(HOME, noindex));

// lastmod = last commit touching the page's source, so it only moves when content does (commit before deploying).
const lastmod = file => { try { return execSync(`git log -1 --format=%cs -- ${file}`).toString().trim() || today(); } catch { return today(); } };
const today = () => new Date().toISOString().slice(0, 10);
const mod = { '/': lastmod('src/home'), '/sample-dashboard': lastmod('src/dash'), pages: lastmod('src/app/pages.tsx') };
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
  // a page's own date when it has one: all pages share pages.tsx, so its commit date would mark every page changed by any edit
  ['/', ...Object.keys(PAGES)].map(p => `  <url><loc>${SITE}${p}</loc><lastmod>${mod[p] ?? (PAGES[p].updated || mod.pages)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
// Permanent trailing-slash redirects (Cloudflare's own are 307).
write('_redirects', [...Object.entries(MOVED).flatMap(([from, to]) => [`${from} ${to} 301`, `${from}/ ${to} 301`]), ...Object.keys(PAGES).map(p => `${p}/ ${p} 301`)].join('\n') + '\n');

// public/llms.txt has no post lines; every post is listed here, so a new post needs no hand edit.
write('llms.txt', readFileSync(`${OUT}/llms.txt`, 'utf8').trimEnd() + '\n' + llmsBlog());

await vite.close();
console.log(`prerendered ${Object.keys(PAGES).length + 1} pages`);
