// @vitest-environment jsdom
// Dashboard "AI assistant" card. Fetch is stubbed; the card is what's under test.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ConnectorBlock } from '../src/app/Dashboard';
import type { EventSummary } from '../src/app/api';

const ev = (o: Partial<EventSummary> = {}): EventSummary => ({
  names: 'Ana & Ben', date: '2027-06-12', email: 'a@b.c', state: 'open', guest_code: 'GUEST123', paid_at: 1, expires_at: null, guests_can_view: true, refundable: false,
  delete_requested_at: null, poses: [], poses_on: false, plan: 'full', venue: null, tz: null, lang: 'en', coord_name: null, coord_phone: null, who: 'couple', show_token: null,
  mcp_on: false, mcp_used_at: null, mcp_calls: 0, mcp_first_at: null, ...o,
});
const LINK = 'https://toastroll.com/mcp/ABCDEFGHJKLMNPQRSTUVWXYZ';
let calls: { url: string; method?: string }[] = [], grants: any[] = [];
beforeEach(() => {
  calls = []; grants = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/event/oauth-grants') return new Response(JSON.stringify({ grants }), { status: 200 }); // the Connected apps list loads quietly; the link tests don't count it
    if (url.startsWith('/api/event/oauth-grants/')) { calls.push({ url, method: init?.method }); return new Response('{"ok":true}', { status: 200 }); }
    calls.push({ url, method: init?.method });
    return new Response(JSON.stringify(init?.method === 'POST' ? { url: LINK } : { ok: true }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const tick = () => new Promise(r => setTimeout(r, 0));

describe('AI assistant card', () => {
  it('Photos plan: pitch plus Unlock at $40, no create button', () => {
    render(<ConnectorBlock ev={ev({ plan: 'photos' })} reload={async () => {}} />);
    expect(screen.getByText(/Part of the Full wedding/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Unlock · \$40/ })).toBeTruthy();
    expect(screen.queryByText(/Create your private link/)).toBeNull();
    expect(screen.queryByText(/Connected/)).toBeNull();
  });

  it('Full, not connected: create shows the link once and calls POST /api/event/connector', async () => {
    const reload = vi.fn(async () => {});
    render(<ConnectorBlock ev={ev()} reload={reload} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create your private link' }));
    await tick(); await tick();
    expect(calls).toEqual([{ url: '/api/event/connector', method: 'POST' }]);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText(LINK)).toBeTruthy();
    expect(screen.getByText(/We don’t keep this link/)).toBeTruthy();
    expect(screen.getByText(/Claude Code/)).toBeTruthy();
  });

  it('Connected: the tool-call count shows on its own, with or without a last-used time', () => {
    const used = Math.floor(Date.now() / 1000) - 3 * 86400;
    render(<ConnectorBlock ev={ev({ mcp_on: true, mcp_used_at: used, mcp_calls: 42, mcp_first_at: used - 86400 })} reload={async () => {}} />);
    expect(screen.getByText('42 tool calls · last used 3 days ago.')).toBeTruthy();
    cleanup();
    render(<ConnectorBlock ev={ev({ mcp_on: true, mcp_used_at: null, mcp_calls: 42, mcp_first_at: used - 86400 })} reload={async () => {}} />);
    expect(screen.getByText('42 tool calls, none since the new link.')).toBeTruthy();
    cleanup();
    render(<ConnectorBlock ev={ev({ mcp_on: true, mcp_used_at: null, mcp_calls: 0 })} reload={async () => {}} />);
    expect(screen.getByText('Not used yet.')).toBeTruthy();
  });

  it('Connected: shows last used, hides the link, and disconnect asks first then calls DELETE', async () => {
    const used = Math.floor(Date.now() / 1000) - 2 * 3600;
    render(<ConnectorBlock ev={ev({ mcp_on: true, mcp_used_at: used })} reload={async () => {}} />);
    expect(screen.getByText(/Connected/)).toBeTruthy();
    expect(screen.getByText('Last used 2 h ago.')).toBeTruthy();
    expect(screen.queryByText(/toastroll.com\/mcp\//)).toBeNull();
    expect(screen.getByText('How to connect')).toBeTruthy(); // the steps stay available after the link is gone from view
    expect(screen.getByText(/Using Toast Roll, what’s on our wedding day plan/)).toBeTruthy(); // first prompt for newcomers
    expect(screen.getByRole('link', { name: /guide/i }).getAttribute('href')).toBe('/plan-your-wedding-with-ai');
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(calls).toEqual([]);
    expect(screen.getByText(/old link stops working/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' })[1]);
    await tick(); await tick();
    expect(calls).toEqual([{ url: '/api/event/connector', method: 'DELETE' }]);
  });

  it('Connected, never used: says so; Keep it closes the confirm', () => {
    render(<ConnectorBlock ev={ev({ mcp_on: true })} reload={async () => {}} />);
    expect(screen.getByText('Not used yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByText(/old link stops working/)).toBeNull();
    expect(calls).toEqual([]);
  });

  it('Connected assistants: Muse with Read and change is listed and removes after a confirm', async () => {
    const t = Math.floor(Date.UTC(2026, 10, 24, 12) / 1000);
    grants = [{ id: 'g1', client_name: 'Muse', scope: 'wedding:write', created_at: t, last_used_at: null },
      { id: 'g2', client_name: 'Other', scope: 'wedding:read', created_at: t, last_used_at: t }];
    render(<ConnectorBlock ev={ev({ mcp_on: true })} reload={async () => {}} />);
    expect(await screen.findByText('Muse · Read and change · Connected November 24, 2026 · Last used never')).toBeTruthy();
    expect(screen.getByText('Other · Read only · Connected November 24, 2026 · Last used November 24, 2026')).toBeTruthy();
    expect(screen.getByText('Connected assistants')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove the Muse connection' }));
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the Muse connection' }));
    grants = [grants[1]];
    const toasts: string[] = [], onToast = (e: Event) => toasts.push((e as CustomEvent).detail);
    addEventListener('toast', onToast);
    const confirm = screen.getByRole('button', { name: 'Remove Muse' });
    expect(confirm.textContent).toBe('Remove Muse');
    fireEvent.click(confirm);
    await tick(); await tick();
    expect(calls).toEqual([{ url: '/api/event/oauth-grants/g1', method: 'DELETE' }]);
    expect(screen.queryByText(/^Muse ·/)).toBeNull();
    expect(toasts).toEqual(['Connection removed']);
    removeEventListener('toast', onToast);
    expect(screen.getByText(/^Other ·/)).toBeTruthy();
  });

  it('Connected eyebrow also shows for a live OAuth connection with no private link', async () => {
    render(<ConnectorBlock ev={ev()} reload={async () => {}} />);
    await tick(); await tick();
    expect(screen.getByText('AI assistant')).toBeTruthy();
    cleanup();
    grants = [{ id: 'g1', client_name: 'Muse', scope: 'wedding:read', created_at: 1, last_used_at: null }];
    render(<ConnectorBlock ev={ev()} reload={async () => {}} />);
    expect(await screen.findByText('AI assistant · Connected')).toBeTruthy();
  });

  it('Connected assistants: hidden when there are none, and not loaded on the Photos plan', async () => {
    render(<ConnectorBlock ev={ev({ mcp_on: true })} reload={async () => {}} />);
    await tick(); await tick();
    expect(screen.queryByText('Connected assistants')).toBeNull();
    cleanup(); (fetch as any).mockClear();
    render(<ConnectorBlock ev={ev({ plan: 'photos' })} reload={async () => {}} />);
    await tick();
    expect((fetch as any).mock.calls.length).toBe(0);
  });
});
