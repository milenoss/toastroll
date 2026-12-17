// @vitest-environment jsdom
// /sample-dashboard and the "Ask Claude" demo (prototype 2026-11-19). jsdom has no IntersectionObserver, so the demo stays at rest: each scene shows its finished frame.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { SampleDashboard } from '../src/app/SampleDashboard';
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

describe('sample dashboard', () => {
  it('is a public page', () => { expect(PAGES['/sample-dashboard']).toBeDefined(); });
  it('cards are read-only and say so', () => {
    render(<SampleDashboard />);
    fireEvent.click(screen.getByRole('button', { name: /Seating/ }));
    expect(screen.getByText(/Seating opens in your real dashboard/)).toBeTruthy();
  });
  it('shows the DJ page in Italian', () => {
    render(<SampleDashboard />);
    fireEvent.click(screen.getByRole('button', { name: 'What your DJ sees' }));
    expect(screen.getByText('Ciao Luca, ecco la tua giornata.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Seating/ })).toBeNull();
  });
  it('guides people to connect Claude', () => {
    render(<SampleDashboard />);
    expect(screen.getByText('Add it to Claude')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Full guide/ }).getAttribute('href')).toBe('/plan-your-wedding-with-ai');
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

describe('sample dashboard #dj', () => {
  it('opens on the DJ view', () => {
    history.replaceState(null, '', '/sample-dashboard#dj');
    render(<SampleDashboard />);
    expect(screen.getByText('Ciao Luca, ecco la tua giornata.')).toBeTruthy();
  });
});
