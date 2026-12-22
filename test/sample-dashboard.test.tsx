// @vitest-environment jsdom
// /sample-dashboard's page text and the "Ask Claude" demo (built-HTML and shift/date tests come with the integration). jsdom has no IntersectionObserver, so the demo stays at rest: each scene shows its finished frame.
import { existsSync, readFileSync } from 'node:fs';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { Page as DashPage } from '../src/dash/Page';
import { FOOT_LINKS } from '../src/app/links';
import { AskDemo, SCENES, snapshot } from '../src/app/AskDemo';
import { PAGES } from '../src/app/pages';
import { HOME_FAQ, ALL_FAQ, FAQ_GROUPS } from '../src/app/faq';

afterEach(() => { cleanup(); history.replaceState(null, '', '/'); });

describe('ask demo', () => {
  it('opens on the finished budget scene', () => {
    render(<AskDemo />);
    expect(screen.getByText(/how much have we paid/)).toBeTruthy();
    expect(screen.getByText('get_budget')).toBeTruthy();
    expect(screen.getByText(/You’ve paid €11,200/)).toBeTruthy();
  });
  it('running late moves everything but the fixed fireworks', () => {
    render(<AskDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'Running late' }));
    expect(screen.getByText('shift_plan')).toBeTruthy();
    expect(screen.getByText('20:20')).toBeTruthy(); // speeches 20:00 → 20:20
    expect(screen.getByText('23:30')).toBeTruthy(); // fireworks stays
    expect(screen.getByText(/Luca and Marco told/)).toBeTruthy();
  });
  it('scenes build on each other and only use real connector tools', () => {
    expect(snapshot(1, false).sup).toHaveLength(5);
    expect(snapshot(1, true).sup).toHaveLength(6);
    expect(snapshot(2, false)).toMatchObject({ paid: 11700, agreed: 26400, moved: false });
    const real = ['get_wedding', 'get_day_plan', 'add_moments', 'update_moment', 'shift_plan', 'undo_shift', 'add_supplier', 'update_supplier', 'get_budget', 'add_budget_line', 'update_budget_line', 'add_payment', 'update_payment'];
    for (const s of SCENES) for (const t of s.tools) expect(real).toContain(t);
  });
});

describe('sample dashboard page text', () => {
  const html = renderToString(<DashPage />);
  it('is a public page that renders the dashboard document', () => {
    expect(PAGES['/sample-dashboard']).toBeDefined();
    expect(renderToString(<>{PAGES['/sample-dashboard'].render()}</>)).toBe(html);
  });
  it('has real menu links for every view', () => {
    for (const v of ['home', 'day', 'seating', 'photos', 'voice', 'suppliers', 'budget', 'invites', 'guest', 'claude']) expect(html).toContain(`href="#${v}"`);
    expect(html).toContain('href="/new"');
    expect(html).toContain('Sample wedding. Nothing here is saved.');
  });
  it('has the home text and one paragraph per view', () => {
    for (const t of ['Tim &amp; Kylie', 'href="/sample-album"', 'Want this for your wedding?', '<h2>Day plan</h2>', '<h2>Seating</h2>', '<h2>Photos</h2>', '<h2>Voice notes</h2>', '<h2>Suppliers</h2>', '<h2>Budget</h2>', '<h2>Guest page</h2>', '<h2>Claude</h2>', 'href="/plan-your-wedding-with-ai"']) expect(html).toContain(t);
  });
  it('has the DJ page in Italian', () => {
    expect(html).toContain('id="dj"');
    expect(html).toContain('Ciao Luca, ecco la tua giornata.');
    expect(html).toContain('Fuochi d’artificio (fisso) 23:30');
  });
  it('has the homepage footer and cookie bar, and no prototype word', () => {
    for (const [, links] of FOOT_LINKS) for (const [to] of links) expect(html).toContain(`href="${to}"`);
    expect(html).toContain('id="cookies"');
    expect(html).toContain('id="cookie"');
    expect(html).not.toMatch(/prototype/i);
  });
});

describe('questions', () => {
  it('are all grouped on /faq', () => {
    expect(HOME_FAQ.every(Boolean)).toBe(true);
    expect(PAGES['/faq'].faq).toBe(ALL_FAQ);
    expect(FAQ_GROUPS.map(g => g.title)).toEqual(['The basics', 'Guest photo album', 'Planning and the day']);
    expect(ALL_FAQ).toHaveLength(20); // 22 before 2026-12-02 minus the two business questions, now on /sample-venue
    expect(new Set(ALL_FAQ.map(f => f[0])).size).toBe(20);
    expect(ALL_FAQ.some(([q, a]) => /planner or venue|\/pro\b|\/sample-venue/.test(q + a))).toBe(false);
  });
});

describe.skipIf(!existsSync('dist/client/sample-dashboard.html'))('built sample dashboard', () => {
  const built = existsSync('dist/client/sample-dashboard.html') ? readFileSync('dist/client/sample-dashboard.html', 'utf8') : '';
  it('keeps its title, description, canonical and social tags, and no app root', () => {
    const p = PAGES['/sample-dashboard'];
    expect(built).toContain(`<title>${p.title}</title>`);
    expect(built).toContain(`<meta name="description" content="${p.description}"`);
    expect(built).toContain('<link rel="canonical" href="https://toastroll.com/sample-dashboard"');
    expect(built).toContain('property="og:title"');
    expect(built).not.toContain('id="root"');
    expect(built).not.toContain('<!--page-->');
  });
  it('has the menu links, per-view text, DJ page and footer in its HTML', () => {
    for (const v of ['home', 'day', 'seating', 'photos', 'voice', 'suppliers', 'budget', 'guest', 'claude']) expect(built).toContain(`href="#${v}"`);
    for (const t of ['id="dj"', 'Ciao Luca, ecco la tua giornata.', '<h2>Budget</h2>', 'Want this for your wedding?', 'id="cookies"']) expect(built).toContain(t);
    for (const [, links] of FOOT_LINKS) for (const [to] of links) expect(built).toContain(`href="${to}"`);
  });
  it('leaves no dash.html copy behind', () => {
    expect(existsSync('dist/client/dash.html')).toBe(false);
  });
});
