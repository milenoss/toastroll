// @vitest-environment jsdom
// The guest page in the browser: links in the couple's text, the editor keeping a draft and sending only what changed,
// and a 'no' to cookies after analytics loaded.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { Linked } from '../src/app/GuestHub';
import { GuestTab } from '../src/app/GuestTab';

const ev = { id: 'e1', guest_code: 'GUEST123', names: 'Ana & Ben', venue: null, state: 'live', hub_published: false, hub: { wear: 'Garden formal', stay: '', rsvp: '', fund: '' } } as any;

describe('guest page', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('links: a full stop or bracket after the address stays text; an address hiding a login is not a link', () => {
    render(<p>
      <Linked text="Book at https://hotel.example/rooms. Or (https://taxi.example/go) " />
      <Linked text="Sign in at https://accounts.google.com@evil.example/login" />
    </p>);
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://hotel.example/rooms', 'https://taxi.example/go']);
    expect(screen.getByText(/accounts\.google\.com@evil/)).toBeTruthy();
  });

  it('editor: a draft survives leaving the tab, and Save sends only the changed field', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ ...ev, hub: { wear: 'Garden formal', stay: 'Hotel Samudra' } }));
    const props = { ev, day: null, reload: async () => {}, reloadDay: async () => {}, openBasics: () => {}, poses: null };
    const a = render(<GuestTab {...props} />);
    fireEvent.change(screen.getByLabelText('Stay and travel'), { target: { value: 'Hotel Samudra' } });
    a.unmount(); // the couple opens another tab
    render(<GuestTab {...props} />);
    expect((screen.getByLabelText('Stay and travel') as HTMLTextAreaElement).value).toBe('Hotel Samudra');
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toEqual({ hub: { stay: 'Hotel Samudra' } });
    await waitFor(() => expect(screen.queryByText('Not saved yet')).toBeNull());
  });

  it("consent: a 'no' after analytics loaded reloads the page, so the tags stop", async () => {
    vi.resetModules();
    history.replaceState({}, '', '/');
    const c = await import('../src/app/consent');
    c.choose('yes'); c.pageView('/'); // GTM loads
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { value: { ...window.location, reload, pathname: '/', hostname: 'localhost', origin: 'http://localhost', search: '' }, configurable: true });
    c.choose('no');
    expect(reload).toHaveBeenCalled();
  });
});
