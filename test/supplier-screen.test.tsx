// @vitest-environment jsdom
// The supplier's phone page: right clock with no venue zone, stops asking once the link is gone, refreshes on wake,
// a wrong-wedding preview never ticks, and an unsaved tick survives the tab being dropped.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, act } from '@testing-library/react';
import { Supplier } from '../src/app/Supplier';
import { tickQueue } from '../src/app/ticks';
import { adminCode } from '../src/app/api';

const TOKEN = 'ABCDEFGHJKMNPQRSTUVWXYZ0';
const plan = (over: object = {}) => ({
  locked: false, preview: false, server_now: Math.floor(Date.now() / 1000), names: 'Ana & Ben', date: '2027-06-12', venue: null, tz: null, coord_name: null, coord_phone: null,
  lang: 'en', text_lang: 'en', supplier: { name: 'DJ Marco', role: 'dj' }, cues: [], shots: [],
  moments: [{ id: 'm1', day: '2027-06-12', start_min: 1200, planned_min: 1200, len_min: 30, fixed: 0, title: 'First dance', place: null, planb_on: 0, note: null, task: true, done_at: null }],
  ...over,
});
const gets = (f: ReturnType<typeof vi.spyOn>) => f.mock.calls.filter((c: any[]) => String(c[0]) === '/api/s/' + TOKEN).length;

describe('supplier page', () => {
  beforeEach(() => { localStorage.clear(); history.replaceState({}, '', '/s/' + TOKEN); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('no venue time zone: the header shows the phone’s own time, not UTC', async () => {
    const was = process.env.TZ;
    process.env.TZ = 'Asia/Makassar'; // a phone in Lombok, UTC+8: UTC would be 8 hours off
    try {
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Makassar');
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(plan()));
      render(<Supplier token={TOKEN} />);
      const local = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' });
      expect(await screen.findByText(new RegExp('Venue time ' + local))).toBeTruthy();
    } finally { process.env.TZ = was; if (was === undefined) delete process.env.TZ; }
  });

  it('a replaced link stops polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ error: 'link_replaced', message: 'This link was replaced.' }, { status: 404 }));
    render(<Supplier token={TOKEN} />);
    expect(await screen.findByText('This link was replaced.')).toBeTruthy();
    const n = gets(f);
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(gets(f)).toBe(n);
  });

  it('waking the phone fetches the plan again', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(plan()));
    render(<Supplier token={TOKEN} />);
    await screen.findByText('First dance');
    const n = gets(f);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(gets(f)).toBe(n + 1));
  });

  it('signed in to another wedding: ticks are off and it says why', async () => {
    adminCode.set('OTHERWEDDING');
    history.replaceState({}, '', '/s/' + TOKEN + '?preview=1');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(plan({ preview: false })));
    render(<Supplier token={TOKEN} />);
    expect(await screen.findByText(/signed in to a different wedding/)).toBeTruthy();
    expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
  });

  it('an unsaved tick is kept on the phone and sent when the page opens again', async () => {
    const on = { change() {}, locked() {}, gone() {} };
    const q1 = tickQueue(async () => { throw new Error('offline'); }, on, 'ticks:x');
    q1.set('task', 'm1', true);
    await new Promise(r => setTimeout(r, 0));
    expect(JSON.parse(localStorage.getItem('ticks:x')!)).toEqual([['task:m1', true]]);
    const sent: string[] = [];
    const q2 = tickQueue(async (k, id, done) => { sent.push(`${k}:${id}:${done}`); return { done_at: 5 }; }, on, 'ticks:x');
    expect(q2.view('task', 'm1', null).done).toBe(true);
    await q2.flush();
    expect(sent).toEqual(['task:m1:true']);
    expect(localStorage.getItem('ticks:x')).toBeNull();
  });
});
