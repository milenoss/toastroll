// @vitest-environment jsdom
// Suppliers tab: "Draft call times" button and the draft card. Fetch is stubbed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { SuppliersTab } from '../src/app/SuppliersTab';
import type { EventSummary } from '../src/app/api';
import type { Day, CallDraft } from '../src/app/DayPlan';

const ev: EventSummary = {
  names: 'Ana & Ben', date: '2027-06-12', email: 'a@b.c', state: 'open', guest_code: 'GUEST123', paid_at: 1, expires_at: null, guests_can_view: true, refundable: false,
  delete_requested_at: null, poses: [], poses_on: false, plan: 'full', venue: 'Villa', tz: 'Europe/Rome', lang: 'en', coord_name: null, coord_phone: null, who: 'couple', show_token: null,
  mcp_on: false, mcp_used_at: null, mcp_calls: 0, mcp_first_at: null,
};
const sup = (id: string, name: string, role: string, call_times: Day['suppliers'][number]['call_times'] = []) => ({ id, name, role, lang: 'en', email: null, phone: null, token: 'T' + id, shared_at: null, opened_at: null, seen_at: null, call_order: null, call_times, link: 'http://x/s/T' + id, price_c: null, price_cur: null });
const draft: CallDraft = {
  proposals: [
    { supplier_id: 'fl', day: '2027-06-12', arrive_min: 780, ready_min: 870, reason: 'Ready 30 min before the ceremony she decorates.' },
    { supplier_id: 'dj', day: '2027-06-12', arrive_min: 1200, ready_min: 1260, reason: 'An hour to set up before the party.' },
    { supplier_id: 'gone', day: '2027-06-12', arrive_min: 600, ready_min: 660, reason: 'Removed since.' },
  ],
  flags: [{ kind: 'no_moments', text: 'The photographer has nothing assigned yet.', supplier_id: 'ph', moment_id: null }],
  summary: 'Two suppliers set.', usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, cost_usd: 0.1, turns: 3, tool_calls: 3, ms: 48_000 },
  made_at: Math.floor(Date.now() / 1000) - 120,
};
const day = (o: Partial<Day> = {}): Day => ({
  basics: { venue: 'Villa', tz: 'Europe/Rome', lat: 41.9, lon: 12.5, lang: 'en', coord_name: null, coord_phone: null },
  moments: [{ id: 'm1', day: '2027-06-12', start_min: 900, planned_min: 900, len_min: 30, title: 'Ceremony', place: null, outdoor: 1, fixed: 0, planb: null, planb_on: 0, buffer: 0, handover_from: null } as any],
  suppliers: [sup('fl', 'Rosa', 'florist', [{ day: '2027-06-12', arrive_min: 720, ready_min: 840 }]), sup('dj', 'DJ Mike', 'dj'), sup('ph', 'Lens', 'photographer')],
  tasks: [{ moment_id: 'm1', supplier_id: 'fl', note: '', done_at: null }], cues: [], shots: [], rules: [], can_undo: false, plan: 'full', days: [], mood: [], mood_link: null,
  checklist: { basics: true, timeline: true, suppliers: true, instructions: false, shared: false }, ai: true, call_draft: null, ...o,
});
let calls: { url: string; method?: string; body?: any }[] = [], answer: () => Promise<Response>;
beforeEach(() => {
  calls = [];
  answer = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined }); return answer(); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const tick = () => new Promise(r => setTimeout(r, 0));
const tab = (d: Day, reload = vi.fn(async () => {})) => { render(<SuppliersTab ev={ev} day={d} reload={reload} focus={null} clearFocus={() => {}} />); return reload; };

describe('draft call times in the Suppliers tab', () => {
  it('button: hidden when the server has no key, shown on Full, busy while drafting', async () => {
    tab(day({ ai: false }));
    expect(screen.queryByRole('button', { name: 'Draft call times' })).toBeNull();
    cleanup();
    let release!: () => void;
    answer = () => new Promise(res => { release = () => res(new Response(JSON.stringify({ ...draft }), { status: 200 })); });
    const reload = tab(day());
    const btn = screen.getByRole('button', { name: 'Draft call times' });
    expect(screen.getByText(/You approve before anything is saved/)).toBeTruthy();
    fireEvent.click(btn);
    await tick();
    expect(calls).toEqual([{ url: '/api/event/day/call-draft', method: 'POST', body: {} }]);
    expect(screen.getByRole('button', { name: /Drafting/ })).toHaveProperty('disabled', true);
    expect(screen.getByText(/up to three minutes/)).toBeTruthy();
    release();
    await tick(); await tick();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Draft call times' })).toHaveProperty('disabled', false);
  });

  it('Photos plan: the Unlock button, no draft button', () => {
    tab(day({ plan: 'photos' }));
    expect(screen.queryByRole('button', { name: 'Draft call times' })).toBeNull();
    expect(screen.getByRole('button', { name: /Unlock/ })).toBeTruthy();
  });

  it('card: proposals with the old time struck through, flags, a removed supplier hidden; unticking drops it from Apply', async () => {
    const reload = tab(day({ call_draft: draft }));
    const card = screen.getByRole('region', { name: 'Draft call times' });
    expect(within(card).getByText(/made 2 min ago/)).toBeTruthy();
    expect(within(card).getByText(/took 48 s/)).toBeTruthy();
    const rows = within(card).getAllByRole('row').slice(1); // header row first
    expect(rows).toHaveLength(2); // 'gone' is not a supplier any more
    expect(within(rows[0]).getByText('Rosa')).toBeTruthy();
    expect(within(rows[0]).getByText('12:00').tagName).toBe('S'); // the arrive time she has now, replaced by 13:00
    expect(within(rows[0]).getByText('13:00')).toBeTruthy();
    expect(within(rows[0]).getByText('14:30')).toBeTruthy();
    expect(within(rows[1]).queryByRole('deletion')).toBeNull(); // the DJ had no call time
    expect(within(card).getByText('The photographer has nothing assigned yet.')).toBeTruthy();
    fireEvent.click(within(rows[1]).getByRole('checkbox'));
    fireEvent.click(within(card).getByRole('button', { name: 'Apply ticked' }));
    await tick(); await tick();
    expect(calls).toEqual([{ url: '/api/event/day/call-draft/apply', method: 'POST', body: { supplier_ids: ['fl'] } }]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('card: Dismiss calls DELETE and reloads', async () => {
    const reload = tab(day({ call_draft: draft }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await tick(); await tick();
    expect(calls).toEqual([{ url: '/api/event/day/call-draft', method: 'DELETE', body: undefined }]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('card on a downgraded wedding: only Dismiss', () => {
    tab(day({ call_draft: draft, plan: 'photos' }));
    expect(screen.queryByRole('button', { name: 'Apply ticked' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
  });
});
