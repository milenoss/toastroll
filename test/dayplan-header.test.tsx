// @vitest-environment jsdom
// Day plan header: one primary button plus More; finished items marked Done only on the day; the Running late hint. Fetch is stubbed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { DayPlanTab, type Day } from '../src/app/DayPlan';
import type { EventSummary } from '../src/app/api';

const ev: EventSummary = {
  names: 'Ana & Ben', date: '2027-06-12', email: 'a@b.c', state: 'open', guest_code: 'GUEST123', paid_at: 1, expires_at: null, guests_can_view: true, refundable: false,
  delete_requested_at: null, poses: [], poses_on: false, plan: 'full', venue: 'Villa', tz: 'Europe/Rome', lang: 'en', coord_name: null, coord_phone: null, who: 'couple', show_token: null,
  mcp_on: false, mcp_used_at: null, mcp_calls: 0, mcp_first_at: null,
};
const day = (o: Partial<Day> = {}): Day => ({
  basics: { venue: 'Villa', tz: 'Europe/Rome', lat: null, lon: null, lang: 'en', coord_name: null, coord_phone: null } as any,
  moments: [{ id: 'm1', day: '2027-06-12', start_min: 900, planned_min: 900, len_min: 30, title: 'Ceremony', place: null, outdoor: 0, fixed: 0, planb: null, planb_on: 0, buffer: 0, handover_from: null } as any],
  suppliers: [], tasks: [], cues: [], shots: [], rules: [], can_undo: false, plan: 'full', days: [], mood: [], mood_link: null,
  checklist: { basics: true, timeline: true, suppliers: false, instructions: false, shared: false }, ai: true, call_draft: null, ...o,
} as Day);

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const at = (iso: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); };
const tab = (d: Day) => render(<DayPlanTab ev={ev} day={d} reload={vi.fn(async () => {})} focus={null} clearFocus={() => {}} />);

describe('Day plan header', () => {
  it('shows one primary button and More, with the rest inside More, Clear timeline last', () => {
    at('2027-05-01T10:00:00Z');
    tab(day());
    const add = screen.getByRole('button', { name: '+ Add to timeline' });
    expect(add.className).not.toContain('ghost');
    for (const name of ['Wedding details', 'Print run-down', 'Clear timeline']) expect(screen.queryByRole('button', { name })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^More/ }));
    const panel = document.getElementById('dp-more-panel')!;
    expect(within(panel).getAllByRole('button').map(b => b.textContent)).toEqual(['Wedding details', 'Print run-down', 'Clear timeline']);
    fireEvent.click(within(panel).getByRole('button', { name: 'Clear timeline' }));
    expect(document.getElementById('dp-more-panel')).toBeNull();
    expect(screen.getByRole('group', { name: 'Confirm clear timeline' })).toBeTruthy();
  });

  it('Add a plan is the dashed tile; Escape closes More and returns focus', () => {
    at('2027-05-01T10:00:00Z');
    tab(day());
    expect(screen.getByRole('button', { name: 'Add a plan' }).className).toContain('cal-add');
    const more = screen.getByRole('button', { name: /^More/ });
    fireEvent.click(more);
    fireEvent.keyDown(document.getElementById('dp-more-panel')!, { key: 'Escape' });
    expect(document.getElementById('dp-more-panel')).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it('with an empty timeline, Add a plan is in More and the print and clear items are not', () => {
    at('2027-05-01T10:00:00Z');
    tab(day({ moments: [] }));
    fireEvent.click(screen.getByRole('button', { name: /^More/ }));
    expect(within(document.getElementById('dp-more-panel')!).getAllByRole('button').map(b => b.textContent)).toEqual(['Add a plan', 'Wedding details']);
  });
});

describe('finished items and the Running late hint', () => {
  it('on the day, a finished item gets a Done tag and no hint shows', () => {
    at('2027-06-12T14:00:00Z'); // 16:00 in Rome, the 15:00 ceremony is over
    tab(day());
    expect(screen.getByText('Done', { selector: '.tag' })).toBeTruthy();
    expect(document.querySelector('.late-hint')).toBeNull();
  });
  it('after the wedding nothing is marked done, and the hint says why Running late is off', () => {
    at('2027-06-20T10:00:00Z');
    tab(day());
    expect(screen.queryByText('Done', { selector: '.tag' })).toBeNull();
    expect(document.querySelector('.mom.done')).toBeNull();
    expect(document.querySelector('.late-hint')!.textContent).toContain('The day is over');
  });
  it('before the wedding the hint says when Running late appears', () => {
    at('2027-05-01T10:00:00Z');
    tab(day());
    expect(document.querySelector('.late-hint')!.textContent).toContain('from 06:00 on your first wedding day');
  });
});
