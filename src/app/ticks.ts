import { ApiError } from './api';

export type Kind = 'task' | 'cue' | 'shot';
export type View = { done: boolean; at: number | null; failed: boolean };
type E = { want: boolean; sent: boolean; state: 'inflight' | 'failed' | 'saved'; at: number | null; savedAt: number; p?: Promise<void> };

// optimistic ticks: one request in flight per key, the latest want wins, failures stay visible and are resent by flush.
// With a store key, unsaved ticks also live in localStorage, so a phone that drops the tab still sends them when it reopens.
export function tickQueue(
  send: (kind: Kind, id: string, done: boolean) => Promise<{ done_at: number | null }>,
  on: { change(): void; locked(): void; gone(msg: string): void },
  store?: string,
) {
  const m = new Map<string, E>();
  let n = 0;
  try { for (const [k, want] of JSON.parse((store && localStorage.getItem(store)) || '[]') as [string, boolean][]) m.set(k, { want, sent: want, state: 'failed', at: null, savedAt: 0 }); } catch { /* no storage: memory only */ }
  const changed = () => {
    if (store) try { const xs = [...m].filter(([, e]) => e.state !== 'saved').map(([k, e]) => [k, e.want]); if (xs.length) localStorage.setItem(store, JSON.stringify(xs)); else localStorage.removeItem(store); } catch { /* full or blocked */ }
    on.change();
  };
  const run = (k: string, e: E): Promise<void> => {
    const [kind, ...r] = k.split(':');
    e.sent = e.want; e.state = 'inflight';
    return e.p = send(kind as Kind, r.join(':'), e.sent).then(res => {
      if (m.get(k) !== e) return;
      if (e.want !== e.sent) return run(k, e);
      Object.assign(e, { state: 'saved', at: res.done_at, savedAt: ++n }); changed();
    }, err => {
      if (m.get(k) !== e) return;
      if (err instanceof ApiError && err.code === 'not_found') { m.delete(k); on.locked(); } // the item was taken off them: reload so it goes
      else if (err instanceof ApiError && err.status === 402) { m.clear(); on.locked(); }
      else if (err instanceof ApiError && err.code === 'link_replaced') { m.clear(); on.gone(err.message); }
      else e.state = 'failed';
      changed();
    });
  };
  return {
    set(kind: Kind, id: string, done: boolean) {
      const k = `${kind}:${id}`, e = m.get(k);
      if (e) { e.want = done; if (e.state !== 'inflight') { e.at = null; run(k, e).catch(() => {}); } }
      else { const x: E = { want: done, sent: done, state: 'inflight', at: null, savedAt: 0 }; m.set(k, x); run(k, x).catch(() => {}); }
      changed();
    },
    flush: () => Promise.all([...m].filter(([, e]) => e.state !== 'saved').map(([k, e]) => { if (e.state === 'inflight') return e.p; const p = run(k, e); on.change(); return p; })).then(() => {}),
    stamp: () => n,
    // a load that started after our save already reflects it; any disagreement is someone else's later change, so the server wins
    confirm(startedAt: number) {
      let any = false;
      for (const [k, e] of m) if (e.state === 'saved' && e.savedAt <= startedAt) { m.delete(k); any = true; }
      if (any) changed();
    },
    view(kind: Kind, id: string, server: number | null): View {
      const e = m.get(`${kind}:${id}`);
      return e ? { done: e.want, at: e.state === 'saved' ? e.at : null, failed: e.state === 'failed' } : { done: server != null, at: server, failed: false };
    },
    pending: () => [...m.values()].filter(e => e.state === 'failed').length,
  };
}
