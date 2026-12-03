// @vitest-environment jsdom
// "Download all" in the couple's browser: names keep their letters; a photo list that stops loading still saves what it has and says so.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { downloadAll, fileName } from '../src/app/download';

const photo = (id: string) => ({ id, by: 'Mia', type: 'image/jpeg', size: 3, created_at: Date.parse('2027-06-13T09:00:00Z') / 1000, hidden: false, name: id + '.jpg', url: 'https://r2.test/' + id, thumb: null });

describe('download all', () => {
  afterEach(() => vi.restoreAllMocks());

  it('guest names keep accents and non-Latin letters', () => {
    expect(fileName({ ...photo('abcdef123456'), by: 'José' })).toBe('20270613_090000_José_123456.jpg');
    expect(fileName({ ...photo('abcdef123456'), by: '李明' })).toBe('20270613_090000_李明_123456.jpg');
    expect(fileName({ ...photo('abcdef123456'), by: '../..' })).toBe('20270613_090000_guest_123456.jpg');
  });

  it('a page that will not load stops the download but saves the ZIP part already built', async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: any) => {
      const url = String(u); calls.push(url);
      if (url === '/api/photos?replay=1') return Response.json({ items: [photo('p1'), photo('p2')], next: 'p2' });
      if (url.startsWith('/api/photos?replay=1&cursor=')) return Response.json({ error: 'server', message: 'x' }, { status: 500 });
      if (url.startsWith('https://r2.test/')) return new Response(new Uint8Array([1, 2, 3]));
      return Response.json({ ok: true }); // /event/exported
    });
    const made = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: made, revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const p = await downloadAll(5, 'Ana & Ben', () => {});
    expect(p).toMatchObject({ finished: true, stopped: true, done: 2, failed: [] });
    expect(made).toHaveBeenCalledTimes(1); // the part with p1 and p2 was saved
    expect(calls.filter(c => c.includes('cursor=p2'))).toHaveLength(2); // one retry first
    expect(calls).toContain('/api/event/exported');
  }, 15_000);
});
