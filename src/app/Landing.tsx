import { useEffect, useState } from 'react';
import { Link, Wordmark } from './ui';
import { SUPPORT } from './api';
import { resetConsent } from './consent';
import { FOOT_LINKS, SOCIAL } from './links';

// Light card footer (prototype 2026-11-20): an "ask" box that types example couples and opens /new, plus a mini dashboard that lights each part and its price.
const FOOT_LINES = ['Priya & Tom · 12 June 2027 · Lake Como', 'Ana & Sam · 120 guests · Cornwall', 'Lucy & Ben · plan the day, then the photos'];
const FOOT_PARTS: [string, string][] = [['Budget', 'Free'], ['Seating chart', 'Free'], ['Day plan', 'Free'], ['Guest photo album', '$39 once'], ['Full wedding day', '$79 once']];
const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
function FootAsk() {
  const [line, setLine] = useState(0), [chars, setChars] = useState(FOOT_LINES[0].length);
  const [started, setStarted] = useState(false);
  useEffect(() => { if (!still()) { setChars(0); setStarted(true); } }, []);
  useEffect(() => {
    if (!started) return;
    const s = FOOT_LINES[line];
    const t = chars < s.length ? setTimeout(() => setChars(chars + 1), 45) : setTimeout(() => { setLine((line + 1) % FOOT_LINES.length); setChars(0); }, 2600);
    return () => clearTimeout(t);
  }, [started, line, chars]);
  return (
    <Link to="/new" className="ft-ask">
      <span className="ft-inp" aria-hidden="true">{FOOT_LINES[line].slice(0, chars)}{started && <b className="ft-caret" />}</span>
      <span className="ft-go">Create your wedding, free <span aria-hidden="true">↑</span></span>
    </Link>
  );
}
function FootDash() {
  const [lit, setLit] = useState(3);
  useEffect(() => { if (still()) return; const t = setInterval(() => setLit(l => (l + 1) % FOOT_PARTS.length), 1400); return () => clearInterval(t); }, []);
  return (
    <ul className="ft-dash" aria-label="What it costs">
      {FOOT_PARTS.map(([k, v], i) => <li key={k} className={i === lit ? 'lit' : undefined}><b>{k}</b><span>{v}</span></li>)}
    </ul>
  );
}
export function Footer() {
  return (
    <footer className="site"><div className="in"><div className="ft-card">
      <div className="ft-top"><i className="ft-live" aria-hidden="true" /><span>Toast Roll</span><span className="ft-pill">Planning free · Photos $39 · Full wedding $79 · pay once</span></div>
      <div className="ft-hero">
        <div className="ft-lead">
          <h2>Start with the plan. <em>End with every photo.</em></h2>
          <FootAsk />
          <p className="note">No card needed · Guests: <Link to="/e">enter your table code</Link></p>
        </div>
        <FootDash />
      </div>
      <nav className="ft-cols" aria-label="Footer">
        {FOOT_LINKS.map(([title, links]) => <div key={title}><h4>{title}</h4>{links.map(([to, label]) => <Link key={label} to={to}>{label}</Link>)}{title === 'Help' && <button type="button" className="ln" onClick={resetConsent}>Cookie settings</button>}</div>)}
      </nav>
      <div className="ft-base">
        <Link to="/" className="mark"><Wordmark /></Link>
        <span>{SUPPORT}</span><span>Made after our own wedding</span>
        <span className="ft-soc">{SOCIAL.map(([n, u]) => <a key={n} href={u} rel="me noopener" target="_blank">{n}</a>)}</span>
      </div>
    </div></div></footer>
  );
}
