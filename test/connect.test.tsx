// @vitest-environment jsdom
// OAuth consent page. Fetch is stubbed; the page is what's under test.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { Connect } from '../src/app/Connect';
import { adminCode } from '../src/app/api';
import { titleFor } from '../src/app/pages';

const Q = 'response_type=code&client_id=muse&redirect_uri=' + encodeURIComponent('https://muse.example/cb') + '&state=xyz&code_challenge=abc&code_challenge_method=S256';
let calls: { url: string; method?: string; auth?: string; body?: any }[] = [], reply: (body: any) => Response, assign: ReturnType<typeof vi.fn>;
const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
beforeEach(() => {
  calls = []; assign = vi.fn(); localStorage.clear();
  reply = b => b.deny ? j(200, { redirect: 'https://muse.example/cb?error=access_denied&state=xyz' }) : b.check ? j(200, { names: 'Ana & Ben', date: '2027-06-12' }) : j(200, { redirect: 'https://muse.example/cb?code=C&state=xyz' });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>, body = init?.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ url, method: init?.method, auth: h.authorization, body });
    return url.startsWith('/api/oauth/client') ? j(200, { name: 'Muse', redirect_host: 'muse.example' }) : reply(body);
  }));
  vi.stubGlobal('location', { search: '?' + Q, assign, pathname: '/oauth/authorize' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const open = async (scope?: string) => {
  vi.stubGlobal('location', { search: '?' + Q + (scope ? '&scope=' + encodeURIComponent(scope) : ''), assign, pathname: '/oauth/authorize' });
  render(<Connect />);
  await screen.findByText(/Muse wants to connect to your wedding/);
};
const enter = async (code = 'abcd-efgh-jkmn') => {
  fireEvent.change(screen.getByLabelText('Admin code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
};
const post = () => calls.filter(c => c.url === '/api/oauth/approve');

describe('consent page', () => {
  it('asks for code even when signed in', async () => {
    adminCode.set('STOREDCODE12');
    await open();
    expect((screen.getByLabelText('Admin code') as HTMLInputElement).value).toBe('');
    expect(screen.getByText(/You’ll return to muse.example/)).toBeTruthy();
    expect(calls.some(c => c.auth)).toBe(false);
    expect(calls[0].url).toBe('/api/oauth/client?client_id=muse&redirect_uri=' + encodeURIComponent('https://muse.example/cb'));
  });

  it('shows wedding names before allow', async () => {
    await open();
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    await enter();
    await screen.findByText('Ana & Ben');
    expect(screen.getByText('June 12, 2027')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(post()[0].auth).toBe('Bearer ABCDEFGHJKMN');
    expect(post()[0].body).toMatchObject({ check: true, client_id: 'muse', state: 'xyz', requested_scope: 'wedding:read', scope: 'wedding:read' });
  });

  it('read-only request shows no write choice', async () => {
    await open();
    await enter(); await screen.findByText('Ana & Ben');
    expect(screen.queryByRole('radio', { name: 'Read and change' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Read only' }).getAttribute('aria-checked')).toBe('true');
  });

  it('write request preselects Read and change and can be narrowed', async () => {
    await open('wedding:read wedding:write');
    await enter(); await screen.findByText('Ana & Ben');
    expect(screen.getByRole('radio', { name: 'Read and change' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Read only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(post()[1].body).toMatchObject({ scope: 'wedding:read', requested_scope: 'wedding:read wedding:write' });
    expect(post()[1].body.check).toBeUndefined();
  });

  it('allow navigates to returned redirect', async () => {
    await open();
    await enter(); await screen.findByText('Ana & Ben');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://muse.example/cb?code=C&state=xyz'));
  });

  it('deny navigates with access_denied, without a code', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://muse.example/cb?error=access_denied&state=xyz'));
    expect(post()[0].body.deny).toBe(true);
    expect(post()[0].auth).toBeUndefined();
  });

  it('402 shows the Full plan sentence and where to upgrade', async () => {
    reply = () => j(402, { error: 'needs_full', message: 'Connecting an AI assistant needs the Full wedding plan.' });
    await open(); await enter();
    expect((await screen.findByRole('alert')).textContent).toBe('Connecting an AI assistant needs the Full wedding plan. Upgrade in your Toast Roll dashboard.');
    expect(screen.getByLabelText('Admin code').getAttribute('aria-invalid')).toBe('false');
    cleanup();
    reply = () => j(402, { error: 'needs_full', message: 'Needs Full. Unlock it in your Toast Roll dashboard.' });
    await open(); await enter();
    expect((await screen.findByRole('alert')).textContent).toBe('Needs Full. Unlock it in your Toast Roll dashboard.');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('401: one error, announced once and tied to the field', async () => {
    reply = () => j(401, { error: 'unauthorized', message: 'nope' });
    await open(); await enter();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('That code didn’t work. Check it and try again.');
    expect(screen.getAllByText('That code didn’t work. Check it and try again.')).toHaveLength(1);
    const input = screen.getByLabelText('Admin code');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(alert.id);
  });

  it('the code step has the welcome-email hint and a lost-code form that sends a recovery link', async () => {
    await open();
    expect(screen.getByText('The 12-character admin code from your welcome email.')).toBeTruthy();
    expect(screen.getByLabelText('Admin code').getAttribute('aria-describedby')).toBe('code-hint');
    fireEvent.click(screen.getByRole('button', { name: 'Lost your code?' }));
    fireEvent.change(screen.getByLabelText('Email used for the event'), { target: { value: 'ana@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send sign-in link' }));
    await waitFor(() => expect(calls.some(c => c.url === '/api/recover' && c.body?.email === 'ana@x.co')).toBe(true));
  });

  it('after the code is accepted, focus moves to the wedding names', async () => {
    await open(); await enter();
    const h = await screen.findByText('Ana & Ben');
    await waitFor(() => expect(document.activeElement).toBe(h));
    expect(h.tagName).toBe('H2');
  });

  it('the consent note always says what is read and where it goes', async () => {
    const READ = 'It can read your plan, budget, seating (with guest names and notes) and who uploaded each photo, never the photos themselves.';
    const WRITE = 'It can also change them. If it moves your day plan, suppliers get an email, but only after you see a preview and say yes.';
    await open(); await enter(); await screen.findByText('Ana & Ben');
    expect(screen.getByText(READ)).toBeTruthy();
    expect(screen.queryByText(WRITE)).toBeNull();
    expect(screen.getByText('What it reads is sent to Muse.')).toBeTruthy();
    cleanup();
    await open('wedding:read wedding:write'); await enter(); await screen.findByText('Ana & Ben');
    expect(screen.getByText(READ)).toBeTruthy();
    expect(screen.getByText(WRITE)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Read only' }));
    expect(screen.queryByText(WRITE)).toBeNull();
    expect(screen.getByText('What it reads is sent to Muse.')).toBeTruthy();
  });

  it('after Allow it says where it is going, and the heading ends with a full stop', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Muse wants to connect to your wedding.');
    await enter(); await screen.findByText('Ana & Ben');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect((await screen.findByRole('status')).textContent).toBe('Taking you back to muse.example…');
  });

  it('the tab title names the page', () => {
    expect(titleFor('/oauth/authorize')).toBe('Connect an assistant · Toast Roll');
    expect(titleFor('/nowhere')).toBe(titleFor('/also-nowhere'));
  });

  it('429 shows the server message', async () => {
    reply = () => j(429, { error: 'rate', message: 'Too many tries. Try again in an hour.' });
    await open(); await enter();
    expect(await screen.findByText('Too many tries. Try again in an hour.')).toBeTruthy();
  });

  it('429 without a server message uses the fallback sentence', async () => {
    reply = () => j(429, {});
    await open(); await enter();
    expect(await screen.findByText('Too many tries. Wait an hour and try again.')).toBeTruthy();
  });

  it('a double click on Allow sends one approve', async () => {
    await open(); await enter(); await screen.findByText('Ana & Ben');
    const b = screen.getByRole('button', { name: 'Allow' });
    fireEvent.click(b); fireEvent.click(b);
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    fireEvent.click(b);
    expect(post().filter(c => !c.body.check).length).toBe(1);
    expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  it('the admin code is never in a URL or in localStorage', async () => {
    await open(); await enter(); await screen.findByText('Ana & Ben');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(calls.some(c => /ABCD|EFGH|JKMN/i.test(c.url))).toBe(false);
    expect(localStorage.length).toBe(0);
  });

  it('a bad link shows the error and no form', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => j(400, { error: 'bad_client', message: 'This sign-in link is not valid.' })));
    render(<Connect />);
    expect(await screen.findByText('This sign-in link is not valid.')).toBeTruthy();
    expect(screen.queryByLabelText('Admin code')).toBeNull();
  });
});
