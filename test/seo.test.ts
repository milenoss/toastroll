import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PAGES, DEFAULT_TITLE, MOVED, llmsBlog } from '../src/app/pages';
import { visitSrc } from '../src/app/api';
import { render } from '../src/app/prerender';

describe('seo snippets', () => {
  it('every page title fits in 60 characters and description in 155', () => {
    for (const [path, p] of Object.entries(PAGES)) {
      expect(p.title.length, `${path} title`).toBeLessThanOrEqual(60);
      expect(p.description.length, `${path} description`).toBeLessThanOrEqual(155);
    }
  });
  it('the home title and description fit too', () => {
    expect(DEFAULT_TITLE.length).toBeLessThanOrEqual(60);
    const d = readFileSync('scripts/prerender.mjs', 'utf8').match(/const HOME = \{[^}]*description: '([^']+)'/)![1];
    expect(d.length).toBeLessThanOrEqual(155);
  });
});

describe('planner comparisons', () => {
  it('planner comparisons exist with 10 rows each', () => {
    for (const p of ['/vs/zola', '/vs/the-knot', '/vs/joy', '/vs/bridebook']) {
      expect(PAGES[p], p).toBeDefined();
      const html = render(p);
      const body = html.match(/<tbody>([\s\S]*?)<\/tbody>/)![1];
      expect(body.match(/<tr/g)!.length, p).toBe(10);
      expect(html).toContain('Planning seating?');
      expect(html).toContain('Not listed on the pages we checked');
    }
  });
  it('llms.txt lists every page', () => {
    const t = readFileSync('public/llms.txt', 'utf8');
    // Posts come from llmsBlog(), appended at prerender; every other page is written by hand.
    for (const p of Object.keys(PAGES)) expect(p.startsWith('/blog/') ? llmsBlog() : t, p).toContain(`https://toastroll.com${p})`);
    expect(t).not.toContain('toastroll.com/blog/');
  });
});

describe('visit source', () => {
  const known = Object.keys(PAGES);
  it('keeps known paths and the referring host only', () => {
    expect(visitSrc('/kululu-vs-guestpix', 'https://www.google.com/', [...known, '/kululu-vs-guestpix'])).toBe('/kululu-vs-guestpix ← google.com');
    expect(visitSrc('/compare', '', known)).toBe('/compare ← direct');
    expect(visitSrc('/', 'https://toastroll.com/compare', known)).toBe('/ ← direct');
    expect(visitSrc('/e/ABCD1234', 'https://l.instagram.com/', known)).toBe('/e ← l.instagram.com');
    expect(visitSrc('/admin/recover', '', known)).toBe('/admin ← direct');
    expect(visitSrc('/ABCD1234', 'not a url', known)).toBe('/other ← direct');
  });
  it('visitSrc hides supplier tokens', () => { expect(visitSrc('/s/ABC', '', [])).toMatch(/^\/s ←/); });
});

// Pages get full 150–155 character descriptions. Add each page here as its step ships.
const BATCH1 = ['/wedding-photo-qr-code', '/tools/wedding-qr-code-generator', '/compare/wedibox-alternative', '/compare/pov-alternative', '/compare/kululu-alternative', '/free-wedding-seating-chart', '/wedding-seating-plan', '/wedding-day-timeline-template', '/wedding-order-of-the-day'];
const text = (html: string) => html.replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

describe('seo batch 1 plumbing', () => {
  it('batch 1 descriptions use the full snippet', () => {
    for (const p of BATCH1) if (PAGES[p].description.length < 150) throw new Error(`${p} description is ${PAGES[p].description.length} characters`);
  });
  it('every FAQ question in the schema is also on the page', () => {
    for (const [path, p] of Object.entries(PAGES)) if (p.faq) {
      const html = text(render(path));
      for (const [q, a] of p.faq) { expect(html, `${path}: ${q}`).toContain(q); expect(html, `${path}: answer`).toContain(a); }
    }
  });
  it('US and UK twins point at each other', () => {
    for (const [path, p] of Object.entries(PAGES)) if (p.alt) {
      const twin = PAGES[p.alt.path];
      expect(twin?.alt?.path, path).toBe(path);
      expect(twin!.alt!.hreflang, path).not.toBe(p.alt.hreflang);
      expect(render(path), path).toContain(`href="${p.alt.path}"`);
    }
  });
  it('moved URLs are gone, their targets exist, and nothing links the old path', () => {
    const llms = readFileSync('public/llms.txt', 'utf8');
    const pages = Object.keys(PAGES).map(p => render(p));
    for (const [from, to] of Object.entries(MOVED)) {
      expect(PAGES[from], from).toBeUndefined();
      expect(PAGES[to], to).toBeDefined();
      expect(llms, from).not.toContain(`toastroll.com${from})`);
      for (const html of pages) expect(html).not.toContain(`href="${from}"`);
    }
  });
});

// Add each page here as its step ships. words = target inside <main>; the tool UI (.free-planner) is left out, so targets count prose only.
const BATCH2: [path: string, words: number][] = [
  ['/tools/wedding-hashtag-generator', 900],
  ['/compare/guestpix-alternative', 900],
  ['/wedding-photo-qr-code', 1500],
  ['/blog', 0],
  ['/blog/best-free-wedding-qr-code-generators', 1400],
  ['/wedding-table-number-template', 900],
  ['/blog/wedding-guest-book-alternatives', 1500],
  ['/guides/father-of-the-bride-speech', 1500],
  ['/guides/best-man-speech', 1500],
  ['/guides/groom-speech', 1500],
  ['/guides/maid-of-honour-speech', 1500],
  ['/guides/wedding-checklist', 1500],
  ['/guides/average-wedding-cost-uk', 1500],
  // Search Console fixes: snippet length only.
  ['/google-photos-shared-album-wedding', 0], ['/icloud-shared-album-wedding', 0],
  // SEO batch C (2026-12-07): commercial pages get tables and FAQs.
  ['/how-to-collect-photos-from-a-group', 750], ['/how-to-collect-wedding-photos-from-guests', 850], ['/compare', 580], ['/kululu-vs-guestpix', 650],
  // RSVP invitations (2026-12-22)
  ['/free-wedding-rsvp', 600],
  // Phase 4 feature pages (2026-12-23)
  ['/wedding-guest-information-page', 900], ['/wedding-photo-ideas-for-guests', 900], ['/audio-guestbook-alternative', 900], ['/wedding-budget-tracker', 900], ['/wedding-shot-list', 900],
];
const mainWords = (html: string) => {
  const m = html.match(/<main[\s\S]*?<\/main>/)![0].replace(/<section class="free-planner">[\s\S]*?<\/section>/g, ' ');
  return text(m.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).length;
};
describe('seo batch 2', () => {
  it('descriptions are 150 to 155 characters and titles fit', () => {
    for (const [p] of BATCH2) {
      expect(PAGES[p], p).toBeDefined();
      expect(PAGES[p].description.length, p).toBeGreaterThanOrEqual(150);
      expect(PAGES[p].description.length, p).toBeLessThanOrEqual(155);
    }
    for (const [p, words] of BATCH2) if (words) expect(PAGES[p].faq?.length, `${p} faq`).toBeGreaterThanOrEqual(3);
  });
  it('each page has one H1 and reaches its word target', () => {
    for (const [p, words] of BATCH2) {
      const html = render(p);
      expect(html.match(/<h1[\s>]/g)?.length, p).toBe(1);
      expect(mainWords(html), p).toBeGreaterThanOrEqual(words);
    }
  });
  it('at least 2 other pages link to each new page from their content, not just the footer', () => {
    const bodies = Object.keys(PAGES).map(p => [p, render(p).replace(/<footer[\s\S]*?<\/footer>/g, '')] as const);
    for (const [p] of BATCH2) {
      const from = bodies.filter(([q, html]) => q !== p && html.includes(`href="${p}"`)).map(([q]) => q);
      expect(from.length, `${p} is linked from ${from.join(', ') || 'nothing'}`).toBeGreaterThanOrEqual(2);
    }
  });
});
