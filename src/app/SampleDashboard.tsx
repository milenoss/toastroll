import { useEffect, useState, type ReactNode } from 'react';
import { Nav, Link } from './ui';
import { Footer } from './Landing';
import { AskDemo, ConnectSteps } from './AskDemo';

// /sample-dashboard: the couple's home dashboard with example data, no sign-up and no API calls (prototype 2026-11-19).
// Same couple as /sample-album (Tim & Kylie), shown two weeks before the day. Cards are read-only; the toggle shows a supplier's page.
type C = { icon: string; title: string; meta?: string; body: ReactNode };
const CARDS: C[] = [
  { icon: '💰', title: 'Budget', meta: 'EUR', body: <>
    <span className="home-big">€11,200 <span className="note">paid of €24,600 agreed</span></span>
    <span className="home-bar" role="img" aria-label="46% of agreed budget paid"><i style={{ width: '46%' }} /></span>
    <span className="home-next"><span className="eyebrow">Next payment</span><span>€1,400 · Photographer balance · 29 Sep</span></span></> },
  { icon: '🗓️', title: 'Day plan', meta: '14 moments', body: <>
    <span className="note">Next: 15:30 Ceremony · 16:15 Aperitivo · 18:00 Dinner</span>
    <span className="note">⚠️ Rain at Aperitivo · no plan B yet</span></> },
  { icon: '🤝', title: 'Suppliers', meta: '5 suppliers', body: <div className="home-rows">
    {[['Marco · Photographer', 'Opened'], ['Luca · DJ', 'Opened'], ['Sapori · Caterer', 'Sent']].map(([a, b]) =>
      <span key={a} className="home-row split"><span>{a}</span><span className="note">{b}</span></span>)}</div> },
  { icon: '🖼️', title: 'Guest photos', meta: 'Opens on the day', body: <>
    <span className="sd-thumbs">{['toast', 'dance', 'sparklers'].map(f => <img key={f} src={`/sample/${f}-t.jpg`} alt="" width="120" height="120" loading="lazy" />)}</span>
    <span className="note">QR cards ready to print · guests upload from the table</span></> },
  { icon: '🪑', title: 'Seating', meta: '11 tables', body: <>
    <span className="home-big">84 <span className="note">of 96 guests seated</span></span>
    <span className="home-bar" role="img" aria-label="88% of guests seated"><i style={{ width: '88%' }} /></span></> },
  { icon: '🎵', title: 'Music', meta: '9 songs', body: <><span>Entrance · “At Last”</span><span className="note">Luca sees every cue on his page</span></> },
  { icon: '📸', title: 'Must-take photos', meta: '12 photos', body: <><span>Nonna with all the grandchildren</span><span className="note">Marco sees these on his page</span></> },
  { icon: '⏱️', title: 'Running late', body: <><span>One tap moves the rest of the day. Fixed moments like the fireworks stay put.</span><span className="note">Suppliers see the new times on their pages.</span></> },
  { icon: '🤳', title: 'Pose ideas', meta: 'On', body: <><span>3 of your own ideas for guests</span><span className="note">“Recreate our first photo”</span></> },
];

export function SampleDashboard() {
  const [dj, setDj] = useState(false), [msg, setMsg] = useState('');
  useEffect(() => { if (location.hash === '#dj') setDj(true); }, []); // home "See what your DJ sees" link
  return (
    <>
      <Nav />
      <div className="sample-banner"><div className="in">
        <p><b>Sample dashboard.</b> This is what you see after you create your wedding. Example couple and numbers; nothing you tap here saves.</p>
        <Link to="/new">Make one for your wedding →</Link>
      </div></div>
      <main><section className="screen sd">
        <div className="sd-head">
          <div><span className="eyebrow">Full wedding · two weeks to go</span><h1 className="h-lg">Tim &amp; Kylie</h1>
            <span className="note">Sat 10 Oct 2026 · Italy · Europe/Rome · <Link to="/sample-album">See their photo album</Link></span></div>
          <div className="seg" role="group" aria-label="Whose view">
            <button type="button" aria-pressed={!dj} onClick={() => { setDj(false); setMsg(''); }}>What you see</button>
            <button type="button" aria-pressed={dj} onClick={() => { setDj(true); setMsg(''); }}>What your DJ sees</button>
          </div>
        </div>
        {dj ? <div className="sd-phone">
          <span className="note">🇮🇹 Pagina in italiano, per Luca</span>
          <span className="eyebrow">Matrimonio di Tim &amp; Kylie</span>
          <h2 className="h-md">Ciao Luca, ecco la tua giornata.</h2>
          <span className="note">Sabato 10 ottobre 2026</span>
          <div className="home-rows">
            {[['Arrivo e montaggio', '14:30'], ['Ingresso sposi · “At Last”', '15:30'], ['Primo ballo', '20:40'], ['Fuochi d’artificio (fisso)', '23:30']].map(([a, b]) =>
              <span key={a} className="home-row split"><span>{a}</span><b>{b}</b></span>)}
          </div>
          <span className="note">Se la giornata è in ritardo, gli orari qui si aggiornano da soli.</span>
          <p className="note sd-cap">Each supplier gets one link in their own language, with only their part of the day. No account for them either.</p>
        </div> : <>
          <section className="card home-needs" aria-labelledby="sd-needs"><h2 id="sd-needs" className="eyebrow">Needs you</h2>
            <div>{['Photographer balance due in 3 days', '12 guests not seated', 'Rain likely at Aperitivo'].map(t => <span key={t} className="sd-need"><i />{t}</span>)}</div>
          </section>
          <p className="note sd-msg" aria-live="polite">{msg}</p>
          <div className="home-grid">
            {CARDS.map(c => <button key={c.title} type="button" className="card home-card" onClick={() => setMsg(`${c.title} opens in your real dashboard. In the sample, cards are read-only.`)}>
              <span className="home-top"><span className="home-h"><span aria-hidden="true">{c.icon} </span>{c.title}</span>{c.meta && <span className="note">{c.meta}</span>}</span>
              {c.body}
            </button>)}
            <div className="card home-card dark sd-ai-card">
              <span className="home-top"><span className="home-h"><span aria-hidden="true">🤖 </span>AI assistant</span><span className="tag">Connected</span></span>
              <span>Tim &amp; Kylie run their plan from Claude: “The speeches are running 20 minutes late.”</span>
              <a href="#ai" className="link home-go">See how it works ↓</a>
            </div>
          </div>
        </>}
        <section id="ai" className="sd-ai" aria-labelledby="sd-ai-h">
          <span className="eyebrow">Works with Claude</span>
          <h2 id="sd-ai-h" className="h-md">Ask about your wedding. Watch your plan update.</h2>
          <AskDemo />
          <ConnectSteps />
          <Link to="/plan-your-wedding-with-ai" className="lp-more">Full guide: Claude Code, Cursor and what it can and can’t do →</Link>
        </section>
      </section>
      <section className="lp-end in"><div className="lp-in">
        <h2>Want this for <em>your</em> wedding?</h2>
        <p className="sample-endp">Planning is free. Photos are $39 once; Full wedding with supplier pages and Claude is $79 once.</p>
        <div className="lp-endcta"><Link to="/new" className="btn lp-y lp-big">Create your wedding, free →</Link><span>No card needed</span></div>
      </div></section></main>
      <Footer />
    </>
  );
}
