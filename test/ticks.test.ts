import { describe, it, expect, vi } from 'vitest';
import { tickQueue } from '../src/app/ticks';
import { ApiError } from '../src/app/api';

type D = { done_at: number | null };
const setup = () => {
  const calls: { done: boolean; res: (v: D) => void; rej: (e: unknown) => void }[] = [];
  const on = { change: vi.fn(), locked: vi.fn(), gone: vi.fn() };
  const q = tickQueue((_k, _i, done) => new Promise<D>((res, rej) => calls.push({ done, res, rej })), on);
  return { q, calls, on };
};
const tick = () => new Promise(r => setTimeout(r, 0));

describe('tickQueue', () => {
  it('set shows done at once; after send resolves view.at = server done_at', async () => {
    const { q, calls } = setup();
    q.set('task', 'a', true);
    expect(q.view('task', 'a', null)).toEqual({ done: true, at: null, failed: false });
    calls[0].res({ done_at: 100 }); await tick();
    expect(q.view('task', 'a', null)).toEqual({ done: true, at: 100, failed: false });
  });
  it('double tap in flight: second request sends false, 2 sends, final undone', async () => {
    const { q, calls } = setup();
    q.set('cue', 'a', true); q.set('cue', 'a', false);
    expect(calls.length).toBe(1);
    calls[0].res({ done_at: 5 }); await tick();
    expect(calls.length).toBe(2); expect(calls[1].done).toBe(false);
    calls[1].res({ done_at: null }); await tick();
    expect(q.view('cue', 'a', 5).done).toBe(false); expect(calls.length).toBe(2);
  });
  it('network error fails, pending 1; flush resends and clears failed', async () => {
    const { q, calls } = setup();
    q.set('shot', 'a', true); calls[0].rej(new Error('net')); await tick();
    expect(q.pending()).toBe(1); expect(q.view('shot', 'a', null).failed).toBe(true);
    const f = q.flush(); calls[1].res({ done_at: 9 }); await f;
    expect(q.pending()).toBe(0); expect(q.view('shot', 'a', null)).toEqual({ done: true, at: 9, failed: false });
  });
  it('not_found drops the entry; view falls back to server', async () => {
    const { q, calls } = setup();
    q.set('task', 'a', true); calls[0].rej(new ApiError(404, 'not_found', 'x')); await tick();
    expect(q.view('task', 'a', null).done).toBe(false); expect(q.pending()).toBe(0);
  });
  it('402 clears all and calls locked; link_replaced clears all and calls gone', async () => {
    const { q, calls, on } = setup();
    q.set('task', 'a', true); q.set('task', 'b', true);
    calls[0].rej(new ApiError(402, 'needs_full', 'x')); await tick();
    expect(on.locked).toHaveBeenCalled(); expect(q.view('task', 'b', null).done).toBe(false);
    q.set('task', 'c', true); calls[2].rej(new ApiError(404, 'link_replaced', 'gone!')); await tick();
    expect(on.gone).toHaveBeenCalledWith('gone!'); expect(q.view('task', 'c', null).done).toBe(false);
  });
  it('confirm: older stamp keeps; later stamp clears whatever the server says', async () => {
    const { q, calls, on } = setup();
    const old = q.stamp();
    q.set('task', 'a', true); q.set('task', 'b', true);
    calls[0].res({ done_at: 1 }); calls[1].res({ done_at: 1 }); await tick();
    q.confirm(old);
    expect(q.view('task', 'a', null).at).toBe(1);
    on.change.mockClear();
    q.confirm(q.stamp());
    expect(on.change).toHaveBeenCalled();
    expect(q.view('task', 'a', null).done).toBe(false);
    expect(q.view('task', 'b', 7)).toEqual({ done: true, at: 7, failed: false });
  });
  it('tick, untick, tick in flight ends done with one send', async () => {
    const { q, calls } = setup();
    q.set('task', 'a', true); q.set('task', 'a', false); q.set('task', 'a', true);
    calls[0].res({ done_at: 3 }); await tick();
    expect(calls.length).toBe(1); expect(q.view('task', 'a', null)).toEqual({ done: true, at: 3, failed: false });
  });
  it('late response after a 402 clear does not resurrect the entry', async () => {
    const { q, calls } = setup();
    q.set('task', 'a', true); q.set('task', 'b', true);
    calls[0].rej(new ApiError(402, 'needs_full', 'x')); await tick();
    calls[1].res({ done_at: 4 }); await tick();
    expect(q.view('task', 'b', null).done).toBe(false);
  });
  it('flush also waits for requests already in flight', async () => {
    const { q, calls } = setup();
    q.set('shot', 'a', true); calls[0].rej(new Error('net')); await tick();
    q.flush(); let done = false;
    const f2 = q.flush().then(() => { done = true; });
    await tick(); expect(done).toBe(false); expect(calls.length).toBe(2);
    calls[1].res({ done_at: 2 }); await f2; expect(done).toBe(true);
  });
});
