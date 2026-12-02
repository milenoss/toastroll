// @vitest-environment jsdom
// Replay in the couple's browser: a move reloads only the groups that changed; "Hide all" hides every blurry shot, not just the loaded page.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { Replay } from '../src/app/Replay';

const item = (id: string) => ({ id, kind: 'photo', by: 'Mia', uploader_name: 'Mia', type: 'image/jpeg', size: 3, created_at: 1, hidden: false, name: id + '.jpg', url: 'https://r2.test/' + id, thumb: 'https://r2.test/t' + id, taken_at: null, src: null });
const TITLE: Record<string, string> = { m1: 'Ceremony', unsorted: 'Unsorted', junk: 'Look again' };

// a tiny Replay server: where each photo is, paged 60 at a time like the real route
function fake(where: Record<string, string>) {
  const calls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: any, init?: any) => {
    const url = String(u), method = init?.method ?? 'GET'; calls.push(method + ' ' + url);
    const ids = (k: string) => Object.keys(where).filter(id => where[id] === k);
    if (url === '/api/event/replay') return Response.json({ tz_missing: false, jev: false, backfill: [],
      groups: ['m1', 'unsorted', 'junk'].map((k, no) => ({ key: k, no, title: TITLE[k], day: k === 'm1' ? '2027-06-12' : null, start_min: k === 'm1' ? 960 : null, shifted_min: 0, counts: { photos: ids(k).length, videos: 0, notes: 0 } })) });
    const g = url.match(/^\/api\/event\/replay\/(\w+)\?offset=(\d+)$/);
    if (g) { const all = ids(g[1]), o = Number(g[2]); return Response.json({ items: all.slice(o, o + 60).map(item), next: o + 60 < all.length ? o + 60 : null }); }
    const mv = url.match(/^\/api\/photos\/(\w+)\/moment$/);
    if (mv) { where[mv[1]] = JSON.parse(init.body).moment_id; return Response.json({ ok: true }); }
    const hide = url.match(/^\/api\/photos\/(\w+)$/);
    if (hide) { delete where[hide[1]]; return Response.json({ ok: true }); }
    return Response.json({ error: 'x', message: 'unexpected ' + url }, { status: 500 });
  });
  return calls;
}
const ev = { plan: 'full', jev_available: false } as any;

describe('replay screen', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('moving a photo leaves the other groups alone and shows it where it went', async () => {
    const calls = fake({ p1: 'unsorted', p2: 'unsorted', p3: 'm1' });
    render(<Replay ev={ev} openBasics={() => {}} />);
    const unsorted = (await screen.findByText('Unsorted')).closest('li')!;
    await waitFor(() => expect(within(unsorted).getAllByText('Move')).toHaveLength(2));
    const ceremony = screen.getByText('Ceremony').closest('li')!;
    const before = calls.filter(c => c.includes('/replay/unsorted')).length;
    fireEvent.click(within(unsorted).getAllByText('Move')[0]);
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Ceremony'));
    await waitFor(() => expect(within(ceremony).getAllByText('Move')).toHaveLength(2)); // the moved photo arrived
    expect(within(unsorted).getAllByText('Move')).toHaveLength(1);
    expect(calls.filter(c => c.includes('/replay/unsorted')).length).toBe(before); // the source strip was not reloaded
  });

  it('hide all hides every blurry shot, past the first page', async () => {
    const where: Record<string, string> = {};
    for (let i = 0; i < 70; i++) where['j' + i] = 'junk';
    const calls = fake(where);
    render(<Replay ev={ev} openBasics={() => {}} />);
    const junk = (await screen.findByText('Look again')).closest('li')!;
    await waitFor(() => expect((within(junk).getByText('Hide all') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(junk).getByText('Hide all'));
    await waitFor(() => expect(calls.filter(c => /^PATCH \/api\/photos\/j\d+$/.test(c))).toHaveLength(70));
    await waitFor(() => expect(Object.keys(where)).toHaveLength(0));
  });
});
