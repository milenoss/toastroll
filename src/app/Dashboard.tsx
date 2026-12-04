import { useEffect, useRef, useState, useCallback } from 'react';
import { Replay, JevSwitch } from './Replay';
import { createPortal } from 'react-dom';
import { Nav, go, toast, TableCard, makeQr, shortUrl, useBusy, quiet, printSheet, TrustBox, shareAlbum, defaultPaper, PaperSeg, ago, copyLink, type Paper } from './ui';
import { api, adminCode, member, fmtAdmin, longDate, SUPPORT, BOOKING, PRO_FREE, type EventSummary, type Photo } from './api';
import { Planner } from './Planner';
import { EXAMPLES } from './poses';
import { PoseIdea } from './PoseIdea';
import { PhotoGrid, Viewer } from './Photos';
import { downloadAll, type Progress } from './download';
import { DayPlanTab, Unlock, Sheet, type Day, type Focus } from './DayPlan';
import { SuppliersTab } from './SuppliersTab';
import { MusicTab, ShotsTab } from './MusicShots';
import { BudgetTab } from './Budget';
import { setIntent, takeIntent, applied, type Intent } from './purchase';
import { Home } from './Home';
import { GuestTab } from './GuestTab';
import { weddingLive, daysToGo, countdown, venueToday, type StepKey } from './homeData';

type Person = { name: string | null; key: string; n: number };

export type Tab = 'day' | 'suppliers' | 'music' | 'shots' | 'budget' | 'plan' | 'photos' | 'replay' | 'guest' | 'settings';
const TABS: Tab[] = ['day', 'suppliers', 'music', 'shots', 'budget', 'plan', 'photos', 'replay', 'guest', 'settings'];
const LABEL: Record<Tab, string> = { day: 'Your plans', suppliers: 'Suppliers', music: 'Music', shots: 'Must-take photos', budget: 'Budget', plan: 'Seating', photos: 'Photos', replay: 'Replay', guest: 'Guest page', settings: 'Settings' };
type View = Tab | 'home';
const MEMBER_HIDDEN: Tab[] = ['photos', 'replay', 'budget', 'settings'];
const toPro = () => { member.close(); go('/pro'); };
const fromHash = (): View => { const h = location.hash.slice(1) as Tab; return TABS.includes(h) ? h : 'home'; };

// read once per page load: StrictMode runs the return effect twice and the first run removes it
let returnIntent: Intent | null = null;
const intentOnce = () => returnIntent ??= takeIntent();

// Home's cards load in after it renders and push the opener down, so keep it in view until the layout
// settles (1.5 s) or the person scrolls themselves.
function keepInView(el: HTMLElement) {
  const put = () => el.isConnected && el.scrollIntoView({ block: 'nearest' });
  put();
  const ro = new ResizeObserver(put); ro.observe(document.body);
  const stop = () => { ro.disconnect(); removeEventListener('touchstart', stop); removeEventListener('wheel', stop); clearTimeout(t); };
  addEventListener('touchstart', stop, { passive: true }); addEventListener('wheel', stop, { passive: true });
  const t = setTimeout(stop, 1500);
}

export function Dashboard() {
  const [ev, setEv] = useState<EventSummary | null>(null);
  const [err, setErr] = useState('');
  const [confirming, setConfirming] = useState<boolean | 'slow'>(false); // slow: 60 s passed without the payment showing up
  const [view0, setView] = useState<View>(fromHash);
  const [day, setDay] = useState<Day | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [banner, setBanner] = useState(() => { try { return !localStorage.getItem('toastroll.saved-ack'); } catch { return false; } });

  const load = useCallback(async () => {
    try { const e = await api<EventSummary>('/event', { admin: true }); setEv(e); return e; }
    catch (e: any) {
      if (e.status === 401 && member.active()) { member.clear(); go('/pro'); }
      else if (e.status === 401) { adminCode.clear(); go('/admin'); } else setErr(e.message);
      return null;
    }
  }, []);

  useEffect(() => {
    const sid = new URLSearchParams(location.search).get('session_id');
    if (!sid) { load(); return; }
    // confirm on return, poll 2 s for up to 60 s
    setConfirming(true); history.replaceState(null, '', '/admin');
    let tries = 0, stop = false;
    const intent = intentOnce();
    const tick = async () => {
      try {
        const e = await api<EventSummary>('/checkout/confirm', { body: { session_id: sid }, admin: true }); setEv(e);
        if (applied(intent, e)) { setConfirming(false); toast(e.plan === 'full' ? 'Wedding plan unlocked' : 'Album unlocked'); return; }
      }
      catch { /* retry */ }
      if (stop) return;
      if (++tries < 30) setTimeout(tick, 2000);
      else setConfirming('slow'); // never drop back to the unpaid card silently: a couple who paid might pay again
    };
    tick();
    return () => { stop = true; };
  }, [load]);

  // focus follows the view, but never on first load; back on Home it returns to the card that opened the section
  const navd = useRef(false), opener = useRef<string | undefined>(undefined);
  useEffect(() => {
    const sync = () => { navd.current = true; setView(fromHash()); };
    addEventListener('hashchange', sync); addEventListener('popstate', sync);
    return () => { removeEventListener('hashchange', sync); removeEventListener('popstate', sync); };
  }, []);
  // History keeps at most one section above Home, so one swipe back always lands on Home.
  // Our entries carry { tr: 1 }; `up` says the entry below is our Home.
  useEffect(() => {
    // we place the page ourselves on every view change; the browser's restore landed back on Home at a stale height
    const restore = history.scrollRestoration; history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = restore; };
  }, []);
  useEffect(() => {
    if (history.state?.tr || new URLSearchParams(location.search).has('session_id')) return; // a reload, or the checkout return owns the URL
    const v = fromHash();
    history.replaceState({ tr: 1 }, '', location.pathname + location.search);
    if (v !== 'home') history.pushState({ tr: 1, up: 1 }, '', '#' + v); // arrived straight on a section: put Home underneath
  }, []);
  const open = (v: View) => {
    navd.current = true;
    if (view0 === 'home') opener.current = (document.activeElement as HTMLElement | null)?.dataset.opener;
    const cur = fromHash();
    if (v !== cur) {
      if (v === 'home') { if (history.state?.up) history.back(); else history.replaceState({ tr: 1 }, '', location.pathname + location.search); }
      else if (cur === 'home') history.pushState({ tr: 1, up: 1 }, '', '#' + v);
      else history.replaceState({ tr: 1, up: history.state?.up }, '', '#' + v);
    }
    if (v !== 'home') scrollTo(0, 0); // before render, so a jump target can still scroll itself into view
    setView(v);
  };

  const [dayErr, setDayErr] = useState('');
  const daySeq = useRef(0);
  const loadDay = useCallback(() => { const n = ++daySeq.current; return api<Day>('/event/day', { admin: true }).then(d => { if (n === daySeq.current) { setDay(d); setDayErr(''); } }, e => { setDayErr(e.message); toast(e.message); }); }, []);
  useEffect(() => { if (ev) loadDay(); }, [ev?.plan, loadDay]);
  // Quiet poll: only on the wedding day, tab visible, nothing being edited or saved; errors are swallowed.
  useEffect(() => {
    if (!ev || !day) return;
    const t = setInterval(() => {
      if (ev.plan !== 'full' || document.visibilityState !== 'visible' || !weddingLive(day, ev) || quiet.n !== 0) return;
      const s = daySeq.current; // only loadDay bumps, so a poll never cancels a reload
      api<Day>('/event/day', { admin: true }).then(d => { if (s === daySeq.current && quiet.n === 0) setDay(d); }, () => {});
    }, 30000);
    return () => clearInterval(t);
  }, [ev, day]);
  useEffect(() => {
    // preventScroll: iOS scrolled the focused heading into view, which hid the Toast Roll header. Back/forward land here too.
    if (!navd.current || focus) return; // a roadmap jump focuses its own target
    if (view0 !== 'home') { scrollTo(0, 0); document.getElementById('section-h')?.focus({ preventScroll: true }); return; }
    const o = opener.current && document.querySelector<HTMLElement>(`[data-opener="${CSS.escape(opener.current)}"]`);
    if (o) { o.focus({ preventScroll: true }); keepInView(o); }
    else { scrollTo(0, 0); document.getElementById('dash-h1')?.focus({ preventScroll: true }); }
  }, [view0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <><Nav /><main><section className="screen center"><p className="note bad">{err}</p><button className="btn" onClick={() => location.reload()}>Try again</button>
    {member.active() && <button className="btn ghost" onClick={toPro}>Back to all weddings</button>}</section></main></>;
  if (!ev) return <><Nav /><main><section className="screen"><p className="note">Loading your event…</p></section></main></>;

  const n = daysToGo(ev.date, ev.tz), weddingPassed = n <= 0;
  // a business member sees the plan, never the couple's photos, money, settings or payment (business plans spec)
  const view = ev.member && MEMBER_HIDDEN.includes(view0 as Tab) ? 'home' : view0;
  const start = (s: StepKey) => {
    if (s === 'basics') { open('day'); setFocus('basics'); }
    else if (s === 'suppliers') { open('suppliers'); setFocus('add-supplier'); }
    else if (s === 'shared' && day?.suppliers.some(x => !day.tasks.some(t => t.supplier_id === x.id))) {
      // someone has nothing to do yet: open the first moment without a supplier
      const m = day.moments.find(m => !day.tasks.some(t => t.moment_id === m.id)) ?? day.moments[0];
      open('day'); if (m) setFocus(`moment:${m.id}`);
    } else open(({ budget: 'budget', plans: 'day', music: 'music', shots: 'shots', seating: 'plan', shared: 'suppliers' } as const)[s]);
  };

  const status = <Status ev={ev} confirming={confirming} reload={load} collapsed={weddingPassed} />;

  return (
    <>
      <Nav home={() => open('home')} right={ev.member ? <div className="nav-acts"><button className="btn ghost small" onClick={toPro}>All weddings</button></div>
        : <div className="nav-acts"><button className="btn ghost small" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => open('settings')}>Settings</button><SignOut /></div>} />
      <main><section className="screen" style={{ gap: 32 }}>
        {ev.member && <p className="note" role="note" style={{ margin: 0 }}><b>{ev.org?.name}</b> · {ev.is_template ? 'House plan. Every couple you invite starts from a copy.' : ev.names} · <button className="link" onClick={toPro}>Back to all weddings</button></p>}
        <div className="dash-head">
          <div className="dash-who"><Stamp date={ev.date} tz={ev.tz} today={n === 0} />
            <div><h1 id="dash-h1" tabIndex={-1} className="h-lg">{ev.names}</h1>{ev.venue && <p className="note" style={{ margin: 0 }}>{ev.venue}</p>}</div></div>
          <div className="home-head-r">
            {view === 'home' && !ev.is_template && <span className={'home-chip' + (n === 0 ? ' on' : '')}>{n === 0 && <span className="dot" aria-hidden="true" />}{countdown(n)}</span>}
            <span className="tag">{({ unpaid: 'Free plan', open: ev.plan === 'full' ? 'Full wedding' : 'Album open', expired: 'Uploads closed', frozen: 'Uploads paused', delete_requested: 'Deletion scheduled', deleted: 'Deleted' } as const)[ev.state]}</span>
          </div>
        </div>
        {!ev.member && ev.who && ev.who !== 'couple' && !ev.paid_at && <div className="card" role="note">
          <p style={{ margin: 0 }}>{PRO_FREE}</p>
          <a href={BOOKING} target="_blank" rel="noopener">Book a 15-minute walkthrough →</a>
        </div>}

        {view === 'home' ? <>
          {confirming && status}
          {banner && !ev.member && (
            <div className="warn" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <span>Saved your admin code? <strong>{fmtAdmin(adminCode.get())}</strong></span>
              <button className="btn ghost small" onClick={() => { setBanner(false); try { localStorage.setItem('toastroll.saved-ack', '1'); } catch {} }}>Yes, saved it</button>
            </div>
          )}
          {!day && dayErr && <div className="card"><p className="note bad" role="alert">{dayErr}</p><div><button className="btn small" onClick={loadDay}>Retry</button></div></div>}
          <Home ev={ev} day={day} reload={load} open={open} start={start} openPlan={d => { open('day'); setFocus(d === 'add' ? 'add-plan' : `plan:${d}`); }} />
          {!confirming && !ev.member && status}
        </> : <h2 id="section-h" tabIndex={-1} className="h-md">{LABEL[view]}</h2>}
        {view === 'photos' && status}
        {(view === 'day' || view === 'suppliers' || view === 'music' || view === 'shots') && !day && (dayErr
          ? <div className="card"><p className="note bad" role="alert">{dayErr}</p><div><button className="btn small" onClick={loadDay}>Retry</button></div></div>
          : <p className="note">Loading your day plan…</p>)}
        {view === 'day' && day && <DayPlanTab ev={ev} day={day} reload={loadDay} focus={focus} clearFocus={() => setFocus(null)} />}
        {view === 'suppliers' && day && <SuppliersTab ev={ev} day={day} reload={loadDay} focus={focus} clearFocus={() => setFocus(null)} />}
        {view === 'music' && day && <MusicTab wedding={ev.date} day={day} reload={loadDay} goDay={() => open('day')} />}
        {view === 'shots' && day && <ShotsTab day={day} reload={loadDay} />}
        {view === 'budget' && <BudgetTab ev={ev} />}
        {view === 'plan' && <Planner />}
        {view === 'photos' && <AdminPhotos ev={ev} reload={load} />}
        {view === 'replay' && <Replay ev={ev} openBasics={() => start('basics')} reloadEvent={load} />}
        {view === 'guest' && <GuestTab ev={ev} day={day} reload={load} reloadDay={loadDay} openBasics={() => start('basics')} poses={ev.member ? null : <PoseCard ev={ev} reload={load} />} />}
        {view === 'settings' && <Settings ev={ev} reload={load} openBasics={() => start('basics')} />}
        {/* ask only once the day is over and the album has had a photo (refundable = paid with no photo yet) */}
        {!ev.member && ev.paid_at && !ev.refundable && daysToGo(ev.date, ev.tz) < 0 && <TrustBox text="How did it go? A short review helps other couples find us." />}
      </section></main>
    </>
  );
}

function SignOut() {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button className="btn ghost small" onClick={() => setAsk(true)}>Sign out</button>;
  return (
    <div className="signout">
      <span className="cap">Have your code? <b>{fmtAdmin(adminCode.get())}</b></span>
      <button className="btn small" onClick={() => { adminCode.clear(); go('/admin'); }}>Sign out</button>
      <button className="btn ghost small" onClick={() => setAsk(false)}>Cancel</button>
    </div>
  );
}

function Status({ ev, confirming, reload, collapsed }: { ev: EventSummary; confirming: boolean | 'slow'; reload: () => Promise<unknown>; collapsed: boolean }) {
  const [busy, run] = useBusy();
  if (confirming === 'slow') return <div className="card"><span className="status" role="status">Your payment is still being confirmed.</span><p className="note">If you paid, don't pay again: it can take a few minutes. Reload this page in a moment. Still stuck? Write to {SUPPORT}.</p><div><button className="btn small" onClick={() => location.reload()}>Reload</button></div></div>;
  if (confirming) return <div className="card"><span className="status" role="status"><i />Confirming your payment…</span><p className="note">This usually takes a few seconds.</p></div>;
  if (ev.state === 'unpaid') {
    return (
      <div className="card dark unlock">
        <div style={{ display: 'grid', gap: 12 }}>
          <span className="eyebrow">Photo album</span>
          <h2 className="h-md">Unlock the album, $39 once.</h2>
          <p style={{ margin: 0 }}>You'll get your monogram QR and printable table cards. Photos are kept for 365 days after your wedding, plus 30 days to download.</p>
          <p className="cap" style={{ margin: 0, color: 'var(--moss)' }}>One payment, no subscription. Full refund any time before the first guest photo arrives. {SUPPORT}</p>
          <div><button className="btn invert" disabled={busy} onClick={() => run(async () => {
            try { setIntent('photos'); const r = await api('/checkout', { body: {}, admin: true }); location.href = r.url; } catch (e) { toast((e as Error).message); }
          })}>{busy ? 'Opening checkout…' : 'Unlock album · $39 once'}</button></div>
        </div>
        <div className="unlock-card"><TableCard code="SAMPLE00" names={ev.names} sample url="https://toastroll.com/sample-album" /></div>
      </div>
    );
  }
  if (ev.state === 'delete_requested') {
    const on = longDate((ev.delete_requested_at ?? 0) + 7 * 86400);
    return <div className="card"><h2 className="h-sm">This event will be deleted on {on}.</h2>
      <div><button className="btn" disabled={busy} onClick={() => run(async () => { try { await api('/event/restore', { body: {}, admin: true }); await reload(); toast('Restored'); } catch (e) { toast((e as Error).message); } })}>Restore</button></div></div>;
  }
  if (ev.state === 'frozen') return <div className="card"><p>Uploads are paused while a payment dispute is open. Your photos are safe. Questions: {SUPPORT}</p></div>;
  if (ev.state === 'expired') return <div className="card"><p>Uploads closed on {longDate(ev.expires_at!)}. Download everything by {longDate(ev.expires_at! + 30 * 86400)}.</p></div>;
  return <QrPanel ev={ev} reload={reload} collapsed={collapsed} />;
}

function QrPanel({ ev, reload, collapsed }: { ev: EventSummary; reload: () => Promise<unknown>; collapsed: boolean }) {
  const [open, setOpen] = useState(!collapsed);
  const [paper, setPaper] = useState<Paper>(defaultPaper);
  const [rotate, setRotate] = useState(false);
  const [busy, run] = useBusy();
  const [acts, setActs] = useState(false);
  // one button on the card; the four ways to hand out the album live in a sheet
  const actsBtn = <button className="btn small" aria-haspopup="dialog" onClick={() => setActs(true)}>Share or print</button>;
  const sheet = acts && <Sheet title="Share or print" start="title" close={() => setActs(false)}>
    <div className="share-acts">
      {/* share first, close after: iOS only opens the share sheet from inside the tap */}
      <button className="btn small" onClick={() => { shareAlbum(ev.guest_code, ev.names); setActs(false); }}>Share link</button>
      <div className="btns" style={{ alignItems: 'center' }}>
        <button className="btn ghost small" onClick={() => { setActs(false); printSheet('cards', paper); }}>Print table cards</button>
        <PaperSeg paper={paper} setPaper={setPaper} />
      </div>
      <button className="btn ghost small" onClick={() => { makeQr(ev.guest_code, ev.names, 1200).download({ name: `toastroll-qr-${ev.guest_code}`, extension: 'png' }); setActs(false); }}>Download QR (PNG)</button>
      <button className="btn ghost small" onClick={() => { setActs(false); go('/e/' + ev.guest_code); }}>Open as guest</button>
    </div>
  </Sheet>;
  const shareHint = ev.guests_can_view && <span className="hint" style={{ flexBasis: '100%' }}>Send this link to guests after the wedding so they can see the album.</span>;
  if (!open) return <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
    <span>Guest code <b className="code-inline">{ev.guest_code}</b></span>
    <div className="btns">{actsBtn}<button className="link" onClick={() => setOpen(true)}>Show QR</button></div>
    {shareHint}{sheet}
    {createPortal(<div className="print-sheet" aria-hidden="true">
      {[0, 1, 2, 3].map(i => <TableCard key={i} code={ev.guest_code} names={ev.names} screen={!!ev.show_token} brand={ev.brand} />)}
    </div>, document.body)}</div>;
  return (
    <div className="card qrpanel">
      <div className="qr-preview"><TableCard code={ev.guest_code} names={ev.names} screen={!!ev.show_token} brand={ev.brand} /></div>
      <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
        <span className="eyebrow">Your guests' QR</span>
        <dl className="kv">
          <dt>Guest code</dt><dd className="code-inline">{ev.guest_code}</dd>
          <dt>Link</dt><dd className="url">{location.host}/<wbr /><b>e/{ev.guest_code}</b></dd>
          <dt>Photos kept until</dt><dd>{longDate(ev.expires_at!)}. Download for 30 days after.</dd>
        </dl>
        <ShowBlock ev={ev} reload={reload} />
        <div>{actsBtn}</div>
        {shareHint}{sheet}
        {rotate ? (
          <div className="warn" style={{ display: 'grid', gap: 10 }}>
            <span>Printed invitations, table cards and code <b>{ev.guest_code}</b> will stop working. You'll need to reprint them.</span>
            <div className="btns">
              <button className="btn small danger" disabled={busy} onClick={() => run(async () => { try { const r = await api('/event/guest-code', { body: {}, admin: true }); await reload(); setRotate(false); toast('New guest code ' + r.guest_code); } catch (e) { toast((e as Error).message); } })}>Change code</button>
              <button className="btn ghost small" onClick={() => setRotate(false)}>Keep current code</button>
            </div>
          </div>
        ) : <button className="link" style={{ justifySelf: 'start' }} onClick={() => setRotate(true)}>Change guest code</button>}
      </div>
      {createPortal(<div className="print-sheet" aria-hidden="true">
        {[0, 1, 2, 3].map(i => <TableCard key={i} code={ev.guest_code} names={ev.names} screen={!!ev.show_token} brand={ev.brand} />)}
      </div>, document.body)}
    </div>
  );
}

// live slideshow on a venue screen
function ShowBlock({ ev, reload }: { ev: EventSummary; reload: () => Promise<unknown> }) {
  const [busy, run] = useBusy(), [confirmOff, setConfirmOff] = useState(false);
  const url = ev.show_token ? `${location.origin}/show/${ev.show_token}` : '';
  const act = (method: 'POST' | 'DELETE', done: string) => run(async () => {
    try { await api('/event/show', { method, body: {}, admin: true }); await reload(); setConfirmOff(false); toast(done); } catch (e) { toast((e as Error).message); }
  });
  const copy = () => copyLink(url);
  return (
    <div className="show-block">
      <span className="eyebrow">Slideshow{url && ' · On'}</span>
      {!url ? <>
        <p>Show guests’ photos live on a screen at the venue. The QR stays on screen all night, so more guests scan it.</p>
        <div className="btns"><button className="btn small" disabled={busy} onClick={() => act('POST', 'Slideshow on')}>Turn on slideshow</button></div>
        <p className="note">Turn it on before printing and your table cards will say “Scan to get your photos on the big screen”.</p>
      </> : <>
        <dl className="kv"><dt>Link</dt><dd className="url">{url.replace(/^https?:\/\//, '')}</dd></dl>
        <div className="btns">
          <a className="btn small" href={url} target="_blank" rel="noopener noreferrer">Open slideshow</a>
          <button className="btn ghost small" onClick={copy}>Copy link</button>
          <button className="btn ghost small" onClick={() => setConfirmOff(true)}>Turn off</button>
        </div>
        <p className="note">Open the link on the laptop connected to the venue screen. Plug the laptop in and set it never to sleep.</p>
        <p className="note">Everyone in the room sees every photo that isn’t hidden. Hide one in your album and it leaves the screen within 15 seconds.</p>
        {confirmOff && <div className="warn" style={{ display: 'grid', gap: 10 }}>
          <span>The slideshow link stops working. Turning it on again gives a new link.</span>
          <div className="btns"><button className="btn small danger" disabled={busy} onClick={() => act('DELETE', 'Slideshow off')}>Turn off</button>
            <button className="btn ghost small" onClick={() => setConfirmOff(false)}>Keep it on</button></div>
        </div>}
      </>}
    </div>
  );
}

// AI assistant connector: a private MCP link, shown once
const CLIENTS = [
  ['Claude.ai or Claude Desktop', 'Settings → Customize → Connectors → Add → Add custom connector → paste the link → No sign-in → Add, then Connect.'],
  ['Claude Code', 'claude mcp add --transport http toastroll <link>'],
  ['Cursor', 'Add { "url": "<link>" } under mcpServers in mcp.json.'],
];
type Grant = { id: string; client_name: string; scope: string; created_at: number; last_used_at: number | null };
export function ConnectorBlock({ ev, reload }: { ev: EventSummary; reload: () => Promise<unknown> }) {
  const [busy, run] = useBusy(), [url, setUrl] = useState(''), [confirm, setConfirm] = useState<'rotate' | 'off' | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]), [rm, setRm] = useState('');
  const loadGrants = () => api<{ grants?: Grant[] }>('/event/oauth-grants', { admin: true }).then(r => setGrants(r.grants ?? []), () => {});
  useEffect(() => { if (ev.plan === 'full') loadGrants(); }, [ev.plan]);
  const remove = (id: string) => run(async () => {
    try { await api('/event/oauth-grants/' + id, { method: 'DELETE', admin: true }); toast('Connection removed'); } catch (e) { toast((e as Error).message); }
    setRm(''); await loadGrants();
  });
  const act = (method: 'POST' | 'DELETE', done: string) => run(async () => {
    try { const r = await api<{ url?: string }>('/event/connector', { method, body: {}, admin: true }); setUrl(r.url ?? ''); await reload(); setConfirm(null); toast(done); } catch (e) { toast((e as Error).message); }
  });
  const copy = () => copyLink(url);
  // the steps stay on the card after the link is gone from view, with the long version one click away
  const how = <details>
    <summary>How to connect</summary>
    {CLIENTS.map(([k, v]) => <p key={k} className="note" style={{ margin: '8px 0 0' }}><b>{k}:</b> {v}</p>)}
    <p className="note" style={{ margin: '8px 0 0' }}><b>Then try it:</b> start a new chat and ask “Using Toast Roll, what’s on our wedding day plan?” Naming Toast Roll makes the assistant read your wedding instead of guessing.</p>
    <p className="note" style={{ margin: '8px 0 0' }}>What it can do, with examples: <a className="link" href="/plan-your-wedding-with-ai" target="_blank" rel="noopener">AI assistant guide</a>. Every tool, its limits and side effects: <a className="link" href="/ai-connector" target="_blank" rel="noopener">connector reference</a>.</p>
  </details>;
  return (
    <div className="card stack">
      <span className="eyebrow">AI assistant{ev.plan === 'full' && (ev.mcp_on || grants.length > 0) && ' · Connected'}</span>
      {ev.plan !== 'full' ? <>
        <p style={{ margin: 0 }}>Run your wedding from Claude or your AI assistant: ask what’s left to pay, add the first dance at 4pm, shift the day when the cars are late. Part of the Full wedding.</p>
        <div><Unlock plan={ev.plan} label="Unlock" /></div>
      </> : url ? <>
        <dl className="kv"><dt>Link</dt><dd>{url}</dd></dl>
        <div className="btns"><button className="btn small" onClick={copy}>Copy link</button></div>
        <p className="note">Copy it now. We don’t keep this link; if you lose it, make a new one.</p>
        {how}
      </> : !ev.mcp_on ? <>
        <p style={{ margin: 0 }}>Your wedding, in your assistant. Create a private link, paste it into Claude or another AI assistant, and ask it anything about your plan or budget. It can add and move moments too.</p>
        <div className="btns"><button className="btn small" disabled={busy} onClick={() => act('POST', 'Link created')}>Create your private link</button></div>
        {how}
      </> : <>
        <p style={{ margin: 0 }}>{ev.mcp_calls > 0 ? `${ev.mcp_calls} tool call${ev.mcp_calls === 1 ? '' : 's'}${ev.mcp_used_at ? ` · last used ${ago(ev.mcp_used_at)}.` : ', none since the new link.'}` : ev.mcp_used_at ? `Last used ${ago(ev.mcp_used_at)}.` : 'Not used yet.'}</p>
        <div className="btns">
          <button className="btn ghost small" onClick={() => setConfirm('rotate')}>New link</button>
          <button className="btn ghost small" onClick={() => setConfirm('off')}>Disconnect</button>
        </div>
        {confirm && <div className="warn" style={{ display: 'grid', gap: 10 }}>
          <span>The old link stops working everywhere you pasted it.</span>
          <div className="btns">
            <button className={`btn small${confirm === 'off' ? ' danger' : ''}`} disabled={busy} onClick={() => confirm === 'off' ? act('DELETE', 'Disconnected') : act('POST', 'New link created')}>{confirm === 'off' ? 'Disconnect' : 'New link'}</button>
            <button className="btn ghost small" onClick={() => setConfirm(null)}>Keep it</button>
          </div>
        </div>}
        {how}
      </>}
      {ev.plan === 'full' && grants.length > 0 && <div className="stack" style={{ gap: 8 }}>
        <span className="eyebrow">Connected assistants</span>
        {grants.map(g => <div key={g.id} style={{ display: 'grid', gap: 8 }}>
          <div className="btns" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{`${g.client_name} · ${g.scope === 'wedding:write' ? 'Read and change' : 'Read only'} · Connected ${longDate(g.created_at)} · Last used ${g.last_used_at ? longDate(g.last_used_at) : 'never'}`}</span>
            <button className="btn ghost small" style={{ flexShrink: 0 }} aria-label={`Remove the ${g.client_name} connection`} onClick={() => setRm(g.id)}>Remove</button>
          </div>
          {rm === g.id && <div className="warn" style={{ display: 'grid', gap: 10 }}>
            <span>{g.client_name} loses access to your wedding right away.</span>
            <div className="btns"><button className="btn small danger" disabled={busy} onClick={() => remove(g.id)}>Remove {g.client_name}</button>
              <button className="btn ghost small" onClick={() => setRm('')}>Keep it</button></div>
          </div>}
        </div>)}
      </div>}
      <p className="note">Keep the link private. Anyone with it can read and edit your plan and budget. It can’t see your photos or your admin code.</p>
    </div>
  );
}

function AdminPhotos({ ev, reload }: { ev: EventSummary; reload: () => Promise<unknown> }) {
  const [items, setItems] = useState<Photo[]>([]), [next, setNext] = useState<string | null>(null), [loading, setLoading] = useState(true);
  const [view, setView] = useState<Photo | null>(null);
  const [select, setSelect] = useState<Set<string> | null>(null), [confirmDel, setConfirmDel] = useState(false);
  const [total, setTotal] = useState(0), [dl, setDl] = useState<Progress | null>(null), [dlErr, setDlErr] = useState('');
  const [by, setBy] = useState<string | null>(null), [people, setPeople] = useState<Person[]>([]), seq = useRef(0);
  const load = async (cursor?: string, b = by) => {
    const n = ++seq.current; // a newer load (filter switch) wins over one still in flight
    setLoading(true);
    try {
      const q = new URLSearchParams(cursor ? { cursor } : {}); if (b !== null) q.set('by', b);
      const r = await api<{ items: Photo[]; next: string | null; total?: number; people?: Person[] }>('/photos?' + q, { admin: true });
      if (n !== seq.current) return;
      setItems(x => cursor ? [...x, ...r.items] : r.items); setNext(r.next); // the list as it is now, not as it was when this started
      if (r.total !== undefined) setTotal(r.total);
      if (r.people) { setPeople(r.people); if (b !== null && !r.people.some(p => p.key === b)) { setBy(null); return load(undefined, null); } }
    }
    catch (e) { toast((e as Error).message); }
    if (n === seq.current) setLoading(false);
  };
  const dropOne = (p: Photo) => { // keep the From counts right after a single delete
    const k = (p.by ?? '').replace(/\s+/g, ' ').trim().toLowerCase(), left = people.map(x => x.key === k ? { ...x, n: x.n - 1 } : x).filter(x => x.n > 0);
    setPeople(left); if (by !== null && !left.some(x => x.key === by)) pick(null);
  };
  const pick = (b: string | null) => { setBy(b); setSelect(null); setConfirmDel(false); setView(null); load(undefined, b); };
  useEffect(() => { if (ev.paid_at) load(); else setLoading(false); }, []);
  if (!ev.paid_at) return <div className="empty"><span className="h-sm">No album yet</span><span>Unlock the photo album to get your QR code. Guests' photos will appear here.</span></div>;

  const patch = (id: string, ch: Partial<Photo>) => setItems(xs => xs.map(p => p.id === id ? { ...p, ...ch } : p));
  // every admin action says when it failed: a silent failure leaves the screen showing a change the server never made
  const said = <A extends unknown[]>(f: (...a: A) => Promise<unknown>) => async (...a: A) => { try { await f(...a); } catch (e) { toast((e as Error).message); } };
  const saveToPhone = async () => { try { await saveFiles(); } catch { toast("Couldn't save. Check your connection and try again."); } };
  const saveFiles = async () => {
    const chosen = items.filter(p => select?.has(p.id));
    // ponytail: batches through the share sheet (10 files or 200 MB, whichever comes first, so videos don't fill the phone's memory); falls back to opening each file
    const batches: Photo[][] = [];
    for (const p of chosen) { const b = batches.at(-1); if (b && b.length < 10 && b.reduce((s, x) => s + x.size, 0) + p.size <= 200e6) b.push(p); else batches.push([p]); }
    for (const batch of batches) {
      const files = await Promise.all(batch.map(async p => new File([await (await fetch(p.url)).blob()], p.name, { type: p.type })));
      if (navigator.canShare?.({ files })) {
        try { await navigator.share({ files }); }
        catch (e) { if ((e as Error).name !== 'AbortError') toast("Your phone didn't open the share sheet. Tap Save to phone again."); return; } // cancelled or refused: the selection stays
      } else files.forEach(f => { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60e3); });
    }
    setSelect(null);
  };
  const [deleting, setDeleting] = useState(false);
  const delSelected = async () => {
    if (deleting) return; // a second tap would send every DELETE twice
    setDeleting(true);
    try { for (const id of select ?? []) await api('/photos/' + id, { method: 'DELETE', admin: true }); toast('Deleted'); }
    catch (e) { toast((e as Error).message); }
    setDeleting(false); setSelect(null); setConfirmDel(false); load(); // reload (keeps the filter): a failure mid-way leaves some deleted
  };
  const startDownload = async (only?: Set<string>) => {
    setDlErr('');
    try { await downloadAll(total, ev.names, setDl, only); }
    catch (e: any) { if (e?.name !== 'AbortError') setDlErr("The download couldn't start. Try again, or use Select → Save to phone."); setDl(null); }
  };
  const gb = (b: number) => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="album-bar">
        <label className="switch"><input type="checkbox" checked={ev.guests_can_view} onChange={said(async e => { await api('/event', { method: 'PATCH', body: { guests_can_view: e.target.checked }, admin: true }); await reload(); })} /> {ev.guests_can_view ? <>Album is shared <span className="muted cap">Anyone with your guest code can browse.</span></> : <>Album is private <span className="muted cap">Only you two can see the photos.</span></>}</label>
        <div className="btns">
          {select && confirmDel ? <>
            <span className="cap">Delete {select.size} for good? This can't be undone.</span>
            <button className="btn small danger" disabled={deleting} onClick={delSelected}>{deleting ? 'Deleting…' : 'Delete'}</button>
            <button className="btn ghost small" onClick={() => setConfirmDel(false)}>Cancel</button>
          </> : select ? <>
            <button className="btn small" disabled={!select.size} onClick={saveToPhone}>Save to phone ({select.size})</button>
            <button className="btn ghost small" disabled={!select.size} onClick={() => setConfirmDel(true)}>Delete</button>
            <button className="btn ghost small" onClick={() => setSelect(null)}>Done</button>
          </> : <>
            <button className="btn ghost small" disabled={!items.length} onClick={() => setSelect(new Set())}>Select</button>
            <button className="btn small" disabled={!items.length || (!!dl && !dl.finished)} onClick={() => startDownload()}>Download all</button>
          </>}
        </div>
      </div>
      {(dl || dlErr) && (
        <div className="card" style={{ gap: 10 }} aria-live="polite">
          {dlErr ? <p className="note bad" style={{ margin: 0 }}>{dlErr}</p> : dl && <>
            <span className="eyebrow">{dl.finished && dl.stopped ? `Stopped after ${dl.done - dl.failed.length} of ${dl.total}: the photo list didn't load` : dl.finished ? (dl.failed.length ? `${dl.done - dl.failed.length} downloaded · ${dl.failed.length} couldn't download` : `All ${dl.done} photos downloaded`) : `Downloading ${dl.done} of ${dl.total} · ${gb(dl.bytes)}`}</span>
            <div className="pr"><i style={{ width: `${dl.total ? Math.round(dl.done / dl.total * 100) : 0}%` }} /></div>
            {!dl.finished && <p className="note" style={{ margin: 0 }}>Keep this page open. {dl.mode === 'zip' ? 'ZIP files of up to 100 MB save one after another; allow multiple downloads if your browser asks. On an iPhone, Select → Save to phone works better.' : 'Photos are saving into the folder you chose.'}</p>}
            {dl.finished && dl.stopped && <div><p className="note" style={{ margin: '0 0 8px' }}>What saved is kept. Check your connection, then download again.</p><button className="btn ghost small" onClick={() => startDownload()}>Download all again</button></div>}
            {dl.finished && !dl.stopped && dl.failed.length > 0 && <div><button className="btn ghost small" onClick={() => startDownload(new Set(dl.failed.map(p => p.id)))}>Try again</button></div>}
          </>}
        </div>
      )}
      {people.length > 1 && <div className="field" style={{ maxWidth: 320 }}><label htmlFor="byWho">From</label>
        <select id="byWho" value={by ?? '*'} onChange={e => pick(e.target.value === '*' ? null : e.target.value)}>
          <option value="*">Everyone ({total})</option>
          {people.map(p => <option key={p.key} value={p.key}>{p.name ?? 'No name'} ({p.n})</option>)}
        </select></div>}
      {!loading && !items.length && by !== null ? <div className="empty"><span className="h-sm">No photos from this person</span></div>
        : !loading && !items.length ? <div className="empty"><span className="h-sm">Waiting for the first photo</span><span>Print your table cards and guests' photos will show up here.</span></div>
        : <PhotoGrid items={items} admin onOpen={setView} selected={select} onToggle={id => { const s = new Set(select); s.has(id) ? s.delete(id) : s.add(id); setSelect(s); }}
          onUnhide={said(async p => { await api('/photos/' + p.id, { method: 'PATCH', body: { hidden: false }, admin: true }); patch(p.id, { hidden: false }); })} />}
      {next && <button className="btn ghost" disabled={loading} onClick={() => load(next)}>{loading ? 'Loading…' : 'Load more'}</button>}
      {view && <Viewer photo={view} admin onClose={() => setView(null)} onNav={items.length > 1 ? d => setView(items[(Math.max(0, items.findIndex(p => p.id === view.id)) + d + items.length) % items.length]) : undefined}
        onHide={said(async () => { await api('/photos/' + view.id, { method: 'PATCH', body: { hidden: !view.hidden }, admin: true }); patch(view.id, { hidden: !view.hidden }); toast(view.hidden ? 'Visible to guests again' : 'Hidden from guests. Still included in downloads.'); setView(null); })}
        onDelete={said(async () => { await api('/photos/' + view.id, { method: 'DELETE', admin: true }); setItems(xs => xs.filter(p => p.id !== view.id)); setTotal(t => t - 1); setView(null); dropOne(view); toast('Deleted'); })} />}
    </div>
  );
}

// Couple's own pose ideas for guests. Empty = guests see EXAMPLES.
function PoseCard({ ev, reload }: { ev: EventSummary; reload: () => Promise<unknown> }) {
  const fill = (p: string[]) => [...p, '', '', '', '', ''].slice(0, 5);
  const [saved, setSaved] = useState(() => fill(ev.poses)), [ideas, setIdeas] = useState(saved), [on, setOn] = useState(ev.poses_on);
  const [busy, run] = useBusy();
  const dirty = ideas.some((s, i) => s !== saved[i]), filled = ideas.filter(s => s.trim()).length, free = ideas.findIndex(s => !s.trim());
  const live = saved.filter(Boolean);
  const set = (i: number, v: string) => setIdeas(xs => xs.map((s, j) => j === i ? v : s));
  const toggle = async (v: boolean) => {
    setOn(v);
    try { await api('/event', { method: 'PATCH', body: { poses_on: v }, admin: true }); reload(); }
    catch (e) { setOn(!v); toast((e as Error).message); }
  };
  const submit = () => run(async () => {
    try {
      const r = await api<EventSummary>('/event', { method: 'PATCH', body: { poses: ideas }, admin: true });
      setSaved(fill(r.poses)); setIdeas(fill(r.poses)); reload(); toast('Saved');
    } catch (e) { toast((e as Error).message); }
  });
  return (
    <form className="card stack" onSubmit={e => { e.preventDefault(); submit(); }}>
      <label className="switch"><input type="checkbox" checked={on} onChange={e => toggle(e.target.checked)} /> Show pose ideas to guests</label>
      {ideas.map((s, i) => <div className="field" key={i}><label htmlFor={'pose' + i}>Idea {i + 1}</label><textarea id={'pose' + i} rows={2} maxLength={100} value={s} placeholder="Optional" style={{ resize: 'none', fieldSizing: 'content' } as React.CSSProperties} onChange={e => set(i, e.target.value)} /></div>)}
      {filled === 0 ? <span className="hint">Leave them all empty and guests see our 5 examples.</span>
        : filled < 3 && <span className="hint">Guests will only see {filled === 1 ? 'this one' : 'these 2'}. Add more or tap an example.</span>}
      <div className="btns" style={{ alignItems: 'center' }}><button className="btn small" disabled={busy || !dirty}>Save</button>{dirty && <span className="cap muted">Not saved yet</span>}</div>
      <span className="cap">Need inspiration? Tap one to use it.</span>
      <div className="chips pose-ex">{EXAMPLES.map(x => <button type="button" key={x} className="chip" disabled={free < 0} onClick={() => set(free, x)}>{x}</button>)}</div>
      {on ? <><span className="cap">What guests see now</span><PoseIdea ideas={live.length ? live : EXAMPLES} /></>
        : <span className="cap">Guests don't see pose ideas while the switch is off.</span>}
    </form>
  );
}

function Settings({ ev, reload, openBasics }: { ev: EventSummary; reload: () => Promise<unknown>; openBasics: () => void }) {
  const [names, setNames] = useState(ev.names), [date, setDate] = useState(ev.date), [email, setEmail] = useState(ev.email);
  const [showCode, setShowCode] = useState(false), [del, setDel] = useState(''), [askDel, setAskDel] = useState(false);
  const [busy, run] = useBusy();
  const save = (fn: () => Promise<unknown>, msg: string) => run(async () => { try { await fn(); await reload(); toast(msg); } catch (e) { toast((e as Error).message); } });
  return (
    <div className="settings">
      <section className="set-group" aria-labelledby="set-wedding"><h3 id="set-wedding" className="h-sm">Your wedding</h3>
      <form className="card stack" onSubmit={e => { e.preventDefault(); save(() => api('/event', { method: 'PATCH', body: { names, date }, admin: true }), 'Saved'); }}>
        <span className="eyebrow">Names and date</span>
        <div className="field"><label htmlFor="sNames">Your names</label><input id="sNames" maxLength={80} value={names} onChange={e => setNames(e.target.value)} /><span className="hint">Printed cards keep the old names until you reprint.</span></div>
        <div className="field"><label htmlFor="sDate">Wedding date</label><input id="sDate" type="date" value={date} onChange={e => setDate(e.target.value)} />{ev.paid_at && <span className="hint">After payment, a new date can only move your storage end date later.</span>}</div>
        <div><button className="btn small" disabled={busy}>Save</button></div>
      </form>
      <div className="card stack">
        <span className="eyebrow">Venue and coordinator</span>
        <span className="cap">Suppliers see the coordinator's name and phone on their page. Check the number before the day.</span>
        <div><button className="btn ghost small" onClick={openBasics}>Edit wedding details</button></div>
      </div>
      <form className="card stack" onSubmit={e => { e.preventDefault(); save(() => api('/event/email', { method: 'PATCH', body: { email }, admin: true }), 'Email changed. We sent your code there.'); }}>
        <span className="eyebrow">Email</span>
        <div className="field"><label htmlFor="sEmail">Email for your code and reminders</label><input id="sEmail" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div><button className="btn small" disabled={busy || email === ev.email}>Change email</button></div>
      </form>
      <div className="card">
        <span className="eyebrow">Your admin code</span>
        {showCode ? <span className="code-inline">{fmtAdmin(adminCode.get())}</span> : <div><button className="btn ghost small" onClick={() => setShowCode(true)}>Show</button></div>}
      </div>
      </section>
      <section className="set-group" aria-labelledby="set-conn"><h3 id="set-conn" className="h-sm">Connections</h3>
      {!ev.org && <JoinOrg reload={reload} />}
      <ConnectorBlock ev={ev} reload={reload} />
      {ev.plan === 'full' && ev.jev_available && <JevSwitch on={!!ev.jev_on} changed={reload} />}
      </section>
      <div className="card">
        <span className="eyebrow">Delete event</span>
        {!askDel ? <div><button className="btn ghost small" onClick={() => setAskDel(true)}>Delete event…</button></div> : <>
          <p style={{ margin: 0 }}>Your album will disappear for guests at once and be deleted in 7 days. Until then you can restore it by signing in. After that it can't be recovered.</p>
          {ev.refundable && <p className="note" style={{ margin: 0 }}>You can ask for a refund before deleting: {SUPPORT}</p>}
          <div className="field"><label htmlFor="sDel">Type DELETE to confirm</label><input id="sDel" value={del} onChange={e => setDel(e.target.value)} autoComplete="off" /></div>
          <div className="btns"><button className="btn small danger" disabled={del !== 'DELETE' || busy} onClick={() => save(() => api('/event', { method: 'DELETE', body: { confirm: 'DELETE' }, admin: true }), 'Deletion scheduled')}>Delete event</button>
            <button className="btn ghost small" onClick={() => { setAskDel(false); setDel(''); }}>Cancel</button></div>
        </>}
      </div>
    </div>
  );
}

// calendar tile beside the names; parts come from the date string (UTC noon), not a zone-shifted Date
function Stamp({ date, tz, today }: { date: string; tz: string | null; today: boolean }) {
  const d = new Date(date + 'T12:00:00Z'), f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
  const yr = date.slice(0, 4) !== venueToday(tz).slice(0, 4);
  return (
    <time className={'stamp' + (today ? ' on' : '')} dateTime={date}>
      <span className="sr-only">{f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
      <span aria-hidden="true" className="stamp-m">{today ? 'Today' : f({ month: 'short' })}</span>
      <span aria-hidden="true" className="stamp-d">{d.getUTCDate()}</span>
      <span aria-hidden="true" className="stamp-w">{f({ weekday: 'short' })}{today && ' · ' + f({ month: 'short' })}</span>
      {yr && <span aria-hidden="true" className="stamp-w">{date.slice(0, 4)}</span>}
    </time>
  );
}

// a couple links their wedding to a planner or venue with the 8-character join code the business made
function JoinOrg({ reload }: { reload: () => Promise<unknown> }) {
  const [code, setCode] = useState(''), [busy, run] = useBusy();
  const join = () => run(async () => {
    try { const r = await api('/event/org/join', { body: { code: code.toUpperCase().replace(/[\s-]/g, '') }, admin: true }); await reload(); toast(`You're now planning with ${r.org.name}`); }
    catch (e) { toast((e as Error).message); }
  });
  return (
    <form className="card stack" onSubmit={e => { e.preventDefault(); join(); }}>
      <span className="eyebrow">Planner or venue</span>
      <div className="field"><label htmlFor="sJoin">Working with a planner or venue? Enter their join code.</label>
        <input id="sJoin" autoComplete="off" maxLength={9} placeholder="XXXXXXXX" style={{ textTransform: 'uppercase', letterSpacing: '.1em' }} value={code} onChange={e => setCode(e.target.value)} />
        <span className="hint">They can then edit your plan and run the day with you. They can't see your photos unless you share the album.</span></div>
      <div><button className="btn small" disabled={busy || code.trim().length < 8}>Join</button></div>
    </form>
  );
}
