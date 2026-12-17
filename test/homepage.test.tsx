// The homepage (docs/homepage.md): what its HTML must hold. How it looks and moves is checked by scripts/check-home.mjs.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { render } from '../src/app/prerender';
import { HOME_FAQ } from '../src/app/faq';
import { PAGES } from '../src/app/pages';
import { addPages, marketingPage } from '../src/app/consent';

const html = render('/');
const plain = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const text = plain(html), hrefs = new Set([...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m => m[1]));

// every address the homepage linked to before December 2026
const OLD_LINKS = ['/', '/#product', '/#pricing', '/sample-venue', '/#faq', '/admin', '/new', '/sample-album', '/sample-dashboard', '/sample-dashboard#dj', '/e', '/compare', '/free-wedding-seating-chart', '/plan-your-wedding-with-ai', '/faq', '/tools/wedding-qr-code-generator', '/tools/wedding-hashtag-generator', '/wedding-table-number-template', '/wedding-day-timeline-template', '/wedding-order-of-the-day', '/wedding-photo-qr-code', '/how-to-collect-wedding-photos-from-guests', '/wedding-run-of-show', '/live-wedding-slideshow', '/guides/wedding-checklist', '/guides/average-wedding-cost-uk', '/guides/best-man-speech', '/blog', '/compare/wedibox-alternative', '/compare/guestpix-alternative', '/compare/pov-alternative', '/compare/kululu-alternative', '/terms', '/privacy', 'https://www.instagram.com/toastroll/', 'https://www.tiktok.com/@toastrollweddings', 'https://www.pinterest.com/toastrollweddings/'];

describe('homepage', () => {
  it('has one H1 and says guest photos right under it', () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1>One app runs the whole wedding day\.<\/h1><p>[^<]*guest photos/);
  });
  it('shows the eight questions with their full answers', () => {
    expect(HOME_FAQ).toHaveLength(8);
    expect(html.match(/<details/g)).toHaveLength(8);
    for (const [q, a] of HOME_FAQ) { expect(text).toContain(q); expect(text).toContain(a); }
  });
  it('shows the three prices, and only those', () => {
    expect(html).toContain('<h3>Planning<b>Free</b></h3>');
    expect(html).toContain('<h3>Guest photos<b>$39</b></h3>');
    expect(html).toMatch(/id="amt">\$79</);
    expect(new Set(text.match(/\$\d+/g))).toEqual(new Set(['$39', '$40', '$79']));
  });
  it('is for couples: no business prices, one Claude mention, no euros', () => {
    for (const bad of ['$119', '$249', 'a month', '€', 'EUR']) expect(text, bad).not.toContain(bad);
    expect(text.match(/Claude/g)).toHaveLength(1);
  });
  it('keeps every old link and every old anchor', () => {
    for (const l of OLD_LINKS) expect(hrefs, l).toContain(l);
    for (const id of ['product', 'photos', 'pricing', 'faq']) expect(html.match(new RegExp(` id="${id}"`, 'g')), id).toHaveLength(1);
  });
  it('links only to pages that exist', () => {
    for (const l of hrefs) if (l.startsWith('/')) { const p = l.split('#')[0]; expect(p in PAGES || ['/', '/new', '/admin', '/e'].includes(p), l).toBe(true); }
  });
  it('says the founder picture is not a photo', () => { expect(html).toContain('<figcaption>An illustration, not our wedding photo</figcaption>'); });
  it('every picture it names is there', () => {
    const js = ['stage', 'price', 'three/worlds'].map(f => readFileSync(`src/home/${f}.js`, 'utf8')).join();
    const names = [...(html + js).matchAll(/\/home\/([\w-]+\.webp)/g)].map(m => m[1]);
    expect(names.length).toBeGreaterThan(8);
    for (const n of names) expect(existsSync(`public/home/${n}`), n).toBe(true);
  });
  it('has every id and class its scripts look for', () => {
    const js = ['stage', 'price', 'cookie'].map(f => readFileSync(`src/home/${f}.${f === 'cookie' ? 'ts' : 'js'}`, 'utf8')).join('\n');
    const ids = [...js.matchAll(/\$\('#([\w-]+)'\)|getElementById\('([\w-]+)'\)/g)].map(m => m[1] ?? m[2]);
    expect(ids.length).toBeGreaterThan(50);
    for (const id of ids) expect(html, id).toContain(`id="${id}"`);
  });
  it('carries the same head tags as the app', () => {
    const tags = (f: string) => [...readFileSync(f, 'utf8').matchAll(/<(?:meta|title|link rel="(?:icon|manifest|apple-touch-icon)")[^>]*>/g)].map(m => m[0]);
    expect(tags('index.html').length).toBeGreaterThan(10);
    expect(tags('home.html')).toEqual(expect.arrayContaining(tags('index.html')));
  });
});

describe('analytics pages', () => {
  it('are the homepage, /new and the public pages, and nothing private', () => {
    expect(marketingPage('/')).toBe(true);
    addPages(Object.keys(PAGES));
    for (const p of ['/', '/new', ...Object.keys(PAGES)]) expect(marketingPage(p), p).toBe(true);
    for (const p of ['/admin', '/e', '/e/ABCD1234', '/s/token', '/show/token', '/pro', '/oauth/authorize', '/constructor']) expect(marketingPage(p), p).toBe(false);
  });
  it('the homepage does not download every other page to know this', () => {
    expect(readFileSync('src/app/consent.ts', 'utf8')).not.toMatch(/^import/m);
    expect(readFileSync('src/app/main.tsx', 'utf8')).toContain('addPages(Object.keys(PAGES));');
  });
});
