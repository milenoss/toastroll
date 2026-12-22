import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fraunces/300.css';
import '@fontsource/fraunces/400.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/bricolage-grotesque/latin-800.css';
import './styles.css';
import { PAGES, NotFound, titleFor } from './pages';
import { Create, SignIn, Recover } from './Couple';
import { Dashboard } from './Dashboard';
import { Guest, GuestEntry } from './Guest';
import { Supplier } from './Supplier';
import { Show } from './Show';
import { Pro } from './Pro';
import { Connect } from './Connect';
import { ConfirmEmail } from './Invites';
import { Toast } from './ui';
import { adminCode, member, visit, visitSrc } from './api';
import { addPages, marketingPage, consent, choose, pageView, dropCookies } from './consent';

function route(path: string) {
  if (path === '/new') return <Create />;
  if (path === '/admin') return member.active() || adminCode.get() ? <Dashboard /> : <SignIn />;
  if (path === '/pro') return <Pro />;
  if (path === '/oauth/authorize') return <Connect />;
  if (path === '/admin/recover') return <Recover />;
  if (path === '/admin/confirm') return <ConfirmEmail />;
  if (path === '/pro/recover') return <Recover pro />;
  if (path === '/e' || path === '/e/') return <GuestEntry />;
  const m = /^\/e\/([^/]+)$/.exec(path);
  if (m) return <Guest code={decodeURIComponent(m[1])} />;
  const s = /^\/s\/([^/]+)$/.exec(path);
  if (s) return <Supplier token={decodeURIComponent(s[1])} />;
  const sh = /^\/show\/([^/]+)$/.exec(path);
  if (sh) return <Show token={decodeURIComponent(sh[1])} />;
  return PAGES[path]?.render() ?? <NotFound />;
}

// Analytics consent: marketing pages only, until a choice is stored
function ConsentBar({ path }: { path: string }) {
  const [, redraw] = useState(0), ref = useRef<HTMLDivElement>(null);
  const show = marketingPage(path) && consent() === null;
  useEffect(() => { const on = () => redraw(n => n + 1); addEventListener('consent', on); return () => removeEventListener('consent', on); }, []);
  useEffect(() => { // keep the footer and buttons reachable under the fixed bar
    document.body.style.paddingBottom = show ? ref.current!.offsetHeight + 'px' : '';
  }, [show]);
  if (!show) return null;
  const pick = (v: 'yes' | 'no') => { choose(v); if (v === 'yes') pageView(path); };
  return (
    <div ref={ref} className="consent" role="region" aria-label="Cookie choice">
      <p>We use Google Analytics cookies to see how people use our pages. <a href="/privacy" className="link">Privacy</a></p>
      <div className="btns"><button className="btn ghost small" onClick={() => pick('no')}>Decline</button><button className="btn ghost small" onClick={() => pick('yes')}>Accept</button></div>
    </div>
  );
}

function App() {
  const [nav, setNav] = useState(0); // bump on every navigation: go('/admin') from /admin (sign out) must re-route too
  const path = location.pathname;
  useEffect(() => { const on = () => setNav(n => n + 1); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  useEffect(() => { document.title = titleFor(path); pageView(path); }, [path]);
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [nav]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); if (consent() !== 'yes') dropCookies(); }, []); // also catches cookies GA rewrote while unloading
  return <>{route(path)}<Toast />{mounted && <ConsentBar path={path} />}</>;
}

// a member's preview opens in a new tab, which has no session: the wedding id rides along as ?m=
{ const m = new URLSearchParams(location.search).get('m'); if (m && member.get()) member.open(m); }
addPages(Object.keys(PAGES));
visit.start(visitSrc(location.pathname, document.referrer, Object.keys(PAGES)));
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
