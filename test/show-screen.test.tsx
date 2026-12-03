// @vitest-environment jsdom
// The venue screen: a closed album on the first poll shows a message (it used to throw and go blank); a turned-off link stops polling.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { Show } from '../src/app/Show';

describe('slideshow screen', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('closed on the very first poll: a message, not a blank page', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error: 'closed', message: 'This album is closed to new photos.' }, { status: 409 }));
    render(<Show token="ABCDEFGHJKMNPQRSTUVW" />);
    expect(await screen.findByText('This album is closed to new photos.')).toBeTruthy();
  });

  it('a turned-off link stops asking', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ error: 'show_off', message: 'off' }, { status: 404 }));
    render(<Show token="ABCDEFGHJKMNPQRSTUVW" />);
    await waitFor(() => expect(screen.getByText(/This slideshow was turned off/)).toBeTruthy());
    const n = f.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.mock.calls.length).toBe(n);
  });
});
