// @vitest-environment jsdom
// Saving again after a half-failed save: the cost editor and the timeline-item editor remember what already saved,
// so the retry finishes the job without a second cost, payment or timeline item.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { BudgetTab } from '../src/app/Budget';
import { DayPlanTab, type Day } from '../src/app/DayPlan';

const ev = { date: '2027-06-12', names: 'Ana & Ben', plan: 'full' } as any;
const type = (label: string | RegExp, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

// answers by "METHOD /path"; a handler returning a number fails with that status
function fake(routes: Record<string, (body: any, n: number) => unknown>) {
  const calls: string[] = [], seen: Record<string, number> = {};
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: any, init?: any) => {
    const k = `${init?.method ?? 'GET'} ${String(u)}`; calls.push(k); seen[k] = (seen[k] ?? 0) + 1;
    const h = routes[k];
    if (!h) return Response.json({ error: 'x', message: 'unexpected ' + k }, { status: 500 });
    const r = h(init?.body ? JSON.parse(init.body) : undefined, seen[k]);
    return typeof r === 'number' ? Response.json({ error: 'server', message: 'Try again.' }, { status: r }) : Response.json(r);
  });
  return (k: string) => calls.filter(c => c === k).length;
}

describe('save again after a failure', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('cost editor: a failed payment is retried, the cost is not made twice', async () => {
    const n = fake({
      'GET /api/event/budget': () => ({ home_cur: 'EUR', email: null, lines: [], payments: [], receipts: [], rates: null }),
      'POST /api/event/budget/lines': () => ({ id: 'L1' }),
      'PATCH /api/event/budget/lines/L1': () => ({ ok: true }),
      'POST /api/event/budget/payments': (_b, k) => k === 1 ? 500 : { id: 'P1' },
    });
    render(<BudgetTab ev={ev} />);
    fireEvent.click((await screen.findAllByText(/\+ Add (your first )?cost/))[0]);
    type('Title', 'Venue'); type('Agreed price', '1000');
    fireEvent.click(screen.getByText('+ Payment'));
    type('Payment 1 amount', '300');
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(n('POST /api/event/budget/payments')).toBe(1));
    await waitFor(() => expect((screen.getByText('Save') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(n('POST /api/event/budget/payments')).toBe(2));
    expect(n('POST /api/event/budget/lines')).toBe(1); // the retry updated L1
    expect(n('PATCH /api/event/budget/lines/L1')).toBe(1);
  });

  it('timeline item: notes that failed are saved on retry, the item is not added twice', async () => {
    const day: Day = {
      basics: { venue: null, tz: null, lat: null, lon: null, lang: 'en', coord_name: null, coord_phone: null },
      moments: [], tasks: [], cues: [], shots: [], rules: [], days: [], mood: [], mood_link: null, can_undo: false, plan: 'full', ai: false, call_draft: null,
      checklist: { basics: false, timeline: false, suppliers: true, instructions: false, shared: false },
      suppliers: [{ id: 'S1', name: 'DJ Marco', role: 'dj', lang: 'en', email: null, phone: null, token: 't', shared_at: null, opened_at: null, seen_at: null, call_order: null, link: 'x', price_c: null, price_cur: null }],
    };
    const n = fake({
      'POST /api/event/day/moments': () => ({ ids: ['M1'] }),
      'PATCH /api/event/day/moments/M1': () => ({ ok: true }),
      'PUT /api/event/day/moments/M1/tasks': (_b, k) => k === 1 ? 500 : { ok: true },
    });
    render(<DayPlanTab ev={ev} day={day} reload={async () => {}} focus={null} clearFocus={() => {}} />);
    fireEvent.click(screen.getByText('Or start with one item of your own'));
    type('Time', '16:00'); type('What', 'Ceremony');
    fireEvent.click(screen.getByRole('button', { name: /DJ Marco/ }));
    type(/Note for DJ Marco/, 'Play the entrance song');
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText('Try again.')).toBeTruthy();
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(n('PUT /api/event/day/moments/M1/tasks')).toBe(2));
    expect(n('POST /api/event/day/moments')).toBe(1);
    expect(n('PATCH /api/event/day/moments/M1')).toBe(1);
  });
});
