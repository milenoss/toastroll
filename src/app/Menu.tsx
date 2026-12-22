// The dashboard's menu (docs/dashboard.md): a left rail on wide screens, a bar at the bottom of phones with the rest behind More.
// Both are always rendered; night.css shows one of them.
import { useEffect, useState, type ReactNode } from 'react';
import { go, Wordmark } from './ui';
import { adminCode, fmtAdmin } from './api';
import { Sheet } from './DayPlan';

export type Tab = 'day' | 'suppliers' | 'music' | 'shots' | 'budget' | 'plan' | 'photos' | 'voice' | 'replay' | 'guest' | 'invites' | 'claude' | 'settings';
export type View = Tab | 'home';
export const LABEL: Record<Tab, string> = { day: 'Your plans', suppliers: 'Suppliers', music: 'Music', shots: 'Must-take photos', budget: 'Budget', plan: 'Seating', photos: 'Photos', voice: 'Voice notes', replay: 'Replay', guest: 'Guest page', invites: 'Invitations', claude: 'Claude', settings: 'Settings' };
export const MEMBER_HIDDEN: Tab[] = ['photos', 'voice', 'replay', 'budget', 'invites', 'claude', 'settings']; // invitations hold guests' emails
// Replay is no longer a section: its moments are Photos' filters, its notes are Voice notes (#replay opens Photos)
const ALL: View[] = ['home', 'day', 'plan', 'photos', 'voice', 'suppliers', 'music', 'shots', 'budget', 'guest', 'invites', 'claude', 'settings'];

const ICON: Record<View | 'more', ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  day: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3.500 2" /></>,
  plan: <><circle cx="12" cy="12" r="4.600" /><circle cx="12" cy="3.600" r="1.300" /><circle cx="12" cy="20.400" r="1.300" /><circle cx="3.600" cy="12" r="1.300" /><circle cx="20.400" cy="12" r="1.300" /></>,
  photos: <><rect x="3.500" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.600" /><path d="M4.500 17l5-4 3.500 2.500 3-2.500 4 3.500" /></>,
  voice: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0013 0M12 18v3" /></>,
  replay: <><path d="M4.500 12a7.500 7.500 0 107.500-7.500H6M9 1.500L6 4.500l3 3" /><path d="M10.500 9.500v5l4-2.500z" /></>,
  suppliers: <><circle cx="9" cy="8.500" r="3.500" /><path d="M3 19.500c.5-3.500 3-5 6-5s5.500 1.500 6 5M16 5.500a3.200 3.200 0 010 6M18 14.800c1.800.7 2.800 2.200 3 4.700" /></>,
  music: <><circle cx="7.500" cy="17" r="2.800" /><circle cx="16.500" cy="15" r="2.800" /><path d="M10.300 17V6.500l9-2V15" /></>,
  shots: <><path d="M3.500 8h4l1.500-2.500h6L16.500 8h4v11h-17z" /><circle cx="12" cy="13" r="3.200" /></>,
  budget: <><rect x="3.500" y="6" width="17" height="12.500" rx="3" /><path d="M3.500 10.500h17M7.500 14.800h3" /></>,
  guest: <><rect x="7" y="2.800" width="10" height="18.400" rx="2.800" /><path d="M11 18h2" /></>,
  invites: <><rect x="3.500" y="6" width="17" height="12.500" rx="2.500" /><path d="M4 7l8 6 8-6" /></>,
  claude: <path d="M4 6.500A2.500 2.500 0 016.500 4h11A2.500 2.500 0 0120 6.500v7a2.500 2.500 0 01-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 014 13.500z" />,
  settings: <><path d="M4 7.500h9M17 7.500h3M4 16.500h3M11 16.500h9" /><circle cx="15" cy="7.500" r="2" /><circle cx="9" cy="16.500" r="2" /></>,
  more: <><circle cx="5.500" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18.500" cy="12" r="1" /></>,
};
const Icon = ({ of }: { of: View | 'more' }) => <svg viewBox="0 0 24 24" aria-hidden="true">{ICON[of]}</svg>;

export function Menu({ view, open, member, foot }: { view: View; open: (v: View) => void; member: boolean; foot: ReactNode }) {
  const [more, setMore] = useState(false);
  useEffect(() => { const shut = () => setMore(false); addEventListener('popstate', shut); return () => removeEventListener('popstate', shut); }, []);
  const all = ALL.filter(v => !member || !MEMBER_HIDDEN.includes(v as Tab));
  const bar: View[] = ['home', 'day', 'plan', member ? 'suppliers' : 'photos'], rest = all.filter(v => !bar.includes(v));
  // real links, so a section can open in a new tab
  // on the phone bar, Photos stands for Voice notes too (they are two halves of one switch there)
  const link = (v: View, text: string, inBar = false) => (
    <a key={v} href={v === 'home' ? location.pathname : '#' + v} aria-current={v === view || (inBar && v === 'photos' && view === 'voice') ? 'page' : undefined}
      onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); setMore(false); open(v); }}><Icon of={v} />{text}</a>
  );
  const name = (v: View) => v === 'home' ? 'Home' : LABEL[v];
  return <>
    <aside className="dn-side">
      <a href={location.pathname} className="mark" aria-label="Toast Roll, your wedding home" onClick={e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open('home'); }}><Wordmark /></a>
      <nav aria-label="Wedding">{all.map(v => link(v, name(v)))}</nav>
      <div className="dn-foot">{foot}{!member && <SignOut />}</div>
    </aside>
    <nav className="dn-bar" aria-label="Wedding">
      {bar.map(v => link(v, v === 'day' ? 'Day' : name(v), true))}
      <button aria-haspopup="dialog" aria-current={rest.includes(view) && !(view === 'voice' && bar.includes('photos')) ? 'page' : undefined} onClick={() => setMore(true)}><Icon of="more" />More</button>
    </nav>
    {more && <Sheet title="More" close={() => setMore(false)}>
      <nav className="dn-more" aria-label="More">{rest.map(v => link(v, name(v)))}</nav>
      {!member && <SignOut />}
    </Sheet>}
  </>;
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
