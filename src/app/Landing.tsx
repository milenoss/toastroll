import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, TableCard, toast, Wordmark } from './ui';
import { SUPPORT } from './api';
import { resetConsent } from './consent';

import { HOME_FAQ } from './faq';

// Light card footer (prototype 2026-11-20): an "ask" box that types example couples and opens /new, plus a mini dashboard that lights each part and its price.
const FOOT_LINES = ['Priya & Tom · 12 June 2027 · Lake Como', 'Ana & Sam · 120 guests · Cornwall', 'Lucy & Ben · plan the day, then the photos'];
const FOOT_PARTS: [string, string][] = [['Budget', 'Free'], ['Seating chart', 'Free'], ['Day plan', 'Free'], ['Guest photo album', '$39 once'], ['Full wedding day', '$79 once']];
const SOCIAL: [string, string][] = [['Instagram', 'https://www.instagram.com/toastroll/'], ['TikTok', 'https://www.tiktok.com/@toastrollweddings'], ['Pinterest', 'https://www.pinterest.com/toastrollweddings/']];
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
        <div><h4>Product</h4><Link to="/#product">Planning</Link><Link to="/#product">Suppliers</Link><Link to="/#product">On the day</Link><Link to="/#product">Guest album</Link><Link to="/#pricing">Pricing</Link><Link to="/#faq">FAQ</Link></div>
        <div><h4>Free tools</h4><Link to="/tools/wedding-qr-code-generator">QR code generator</Link><Link to="/tools/wedding-hashtag-generator">Hashtag generator</Link><Link to="/free-wedding-seating-chart">Seating chart maker</Link><Link to="/wedding-table-number-template">Table numbers &amp; place cards</Link><Link to="/wedding-day-timeline-template">Timeline template</Link><Link to="/wedding-order-of-the-day">Order of the day (UK)</Link><Link to="/sample-dashboard">Sample dashboard</Link><Link to="/sample-album">Sample album</Link></div>
        <div><h4>Guides</h4><Link to="/wedding-photo-qr-code">Wedding photo QR code</Link><Link to="/how-to-collect-wedding-photos-from-guests">Collecting guest photos</Link><Link to="/wedding-run-of-show">Supplier run of show</Link><Link to="/plan-your-wedding-with-ai">Plan with your AI assistant</Link><Link to="/live-wedding-slideshow">Live slideshow</Link><Link to="/guides/wedding-checklist">Wedding checklist</Link><Link to="/guides/average-wedding-cost-uk">Wedding cost (UK)</Link><Link to="/guides/best-man-speech">Speech guides (UK)</Link><Link to="/blog">Blog</Link></div>
        <div><h4>Compare</h4><Link to="/compare">All comparisons</Link><Link to="/compare/wedibox-alternative">Wedibox alternative</Link><Link to="/compare/guestpix-alternative">GuestPix alternative</Link><Link to="/compare/pov-alternative">POV alternative</Link><Link to="/compare/kululu-alternative">Kululu alternative</Link></div>
        <div><h4>Help</h4><Link to="/admin">Sign in</Link><Link to="/e">Guests: enter your code</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/faq">FAQ</Link><button type="button" className="ln" onClick={resetConsent}>Cookie settings</button></div>
      </nav>
      <div className="ft-base">
        <Link to="/" className="mark"><Wordmark /></Link>
        <span>{SUPPORT}</span><span>Made after our own wedding</span>
        <span className="ft-soc">{SOCIAL.map(([n, u]) => <a key={n} href={u} rel="me noopener" target="_blank">{n}</a>)}</span>
      </div>
    </div></div></footer>
  );
}

// "How it works": what each part does and what it costs; every tab ends in a "see it" link (prototype 2026-11-19).
// The cards copy the logged-in dashboard's look. Example data: the hero couple (Priya & Tom), not the sample-page couple.
type Area = { name: string; price: string; title: [string, string]; body: string; points: string[]; see: [string, string][]; screen: string; card: () => ReactNode };
const Row = ({ l, r, next }: { l: ReactNode; r: ReactNode; next?: boolean }) => <div className={next ? 'lp-drow next' : 'lp-drow'}><span>{l}</span><b>{r}</b></div>;
const AREAS: Area[] = [
  { name: 'Guests', price: 'Photos · $39 once', title: ['One QR per table.', 'Every angle you missed.'], body: 'Guests scan and upload from their phone’s browser, at original quality.',
    points: ['No app or sign-up for guests', 'Original quality photos and videos', 'Album open for a year'], see: [['/sample-album', 'See a sample album →']], screen: 'guest photos',
    card: () => <><div className="lp-dtop"><span className="lp-dh">Guest photos</span><span className="note">248 photos · 31 guests</span></div>
      <span className="lp-thumbs">{['toast', 'dance', 'sparklers'].map(p => <img key={p} src={`/sample/${p}-t.jpg`} alt="" width="120" height="120" loading="lazy" />)}</span>
      <Row l="Videos" r="12" /><Row l="Album open for guests" r="361 days left" /></> },
  { name: 'Plan', price: 'Free forever', title: ['Budget, seating and the day plan,', 'in one place.'], body: 'Track every quote and payment, seat guests table by table, and build the plan everyone follows.',
    points: ['Budget with payment reminders and receipts', 'Seat planner for every table', 'Day plan and supplier list'], see: [['/sample-dashboard', 'See a sample dashboard →']], screen: 'the budget',
    card: () => <><div className="lp-dtop"><span className="lp-dh">Budget</span><span className="note">USD</span></div>
      <span className="lp-dbig">$9,800 <span className="note">paid of $21,500 agreed</span></span><span className="home-bar"><i style={{ width: '46%' }} /></span>
      <Row l="Seating" r="84 of 96 seated" /><Row l="Day plan" r="14 moments" /><Row l="Suppliers" r="5 · 4 pages opened" /></> },
  { name: 'On the day', price: 'Full wedding · $79 once', title: ['Running late?', 'Every supplier knows within 30 seconds.'], body: 'Each supplier gets a private page in their language. Tap Running late and every later moment moves.',
    points: ['One link per supplier, no login, 8 languages', 'Running late: +5, +10, +15, +30 or your own', 'Music cues, must-take photos, plan B for rain'], see: [['/sample-dashboard#dj', 'See what your DJ sees →'], ['/sample-dashboard', 'Sample dashboard →']], screen: 'a DJ’s page in Italian after running 20 minutes late',
    card: () => <><div className="lp-dtop"><span className="lp-dh">Ciao Luca</span><span className="tag dark">+20 min</span></div>
      <Row l="Ingresso sposi · “At Last”" r="✓ Fatto" /><Row l="Discorsi" r="20:00 → 20:20" /><Row next l="Primo ballo · Prossimo" r="21:00 → 21:20" /><Row l="Fuochi d’artificio (fisso)" r="23:30" />
      <span className="note">Italiano · DJ</span></> },
];

const COMPARE = [
  ['Where the plan lives', 'One dashboard', 'Spreadsheet, notes app, email threads'],
  ['Telling suppliers about changes', 'Tap Running late; their page updates within 30 seconds', 'Six separate WhatsApp messages'],
  ['Language', 'Each supplier’s page labels in their language', 'Whatever you typed'],
  ['Guest photos', 'QR on the table, no app', 'Ask everyone to install something'],
  ['Cost', 'Free, or pay once', 'Several subscriptions'],
];

const PLANS = [
  {
    name: 'Plan',
    price: 'Free',
    desc: 'Every planning tool for your wedding, free forever with no card needed.',
    ticks: ['Budget in any currency, with payment reminders', 'Seating planner for every table', 'Day plan with ready-made templates', 'Supplier list and checklist', 'Guest page for your invitations'],
    cta: 'Start planning',
  },
  {
    name: 'Photos',
    price: '$39',
    desc: 'One QR code per table so every guest shares their best photos and videos.',
    ticks: ['Everything in Plan', 'Unlimited guests, no app or sign-up', 'Original-quality photos and videos', 'Printable QR table cards', 'Album open for a year, one-click download'],
    cta: 'Get the album',
  },
  {
    name: 'Full wedding',
    price: '$79',
    full: true,
    desc: 'Run the wedding day live with every supplier on their phone in their language.',
    ticks: ['Everything in Photos', 'A private phone page for every supplier, in their language', 'Running late moves every moment in 30 seconds', 'Music cues and must-take photos', 'Weather alerts, plan B and 2-hour wedding-week support', 'Replay: every photo under its moment', 'Works with Claude and other AI assistants'],
    cta: 'Unlock the full day',
  },
];
const TICK_LINKS: Record<string, string> = { 'Seating planner for every table': '/free-wedding-seating-chart', 'Works with Claude and other AI assistants': '/plan-your-wedding-with-ai' };

function Header() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc);
  }, [open]);
  return (
    <header className="lp-head">
      <Link to="/" className="mark"><Wordmark /></Link>
      <nav aria-label="Main" className="lp-nav">
        <button type="button" className="lp-menu" aria-expanded={open} aria-controls="lp-links" onClick={() => setOpen(!open)}>
          <span className="sr-only">Menu</span><span aria-hidden="true">{open ? '✕' : '☰'}</span>
        </button>
        <div id="lp-links" className="lp-links" data-open={open} onClick={e => { if ((e.target as HTMLElement).closest('a')) setOpen(false); }}>
          <Link to="/#product">Product</Link><Link to="/#pricing">Pricing</Link><Link to="/sample-venue">For planners</Link><Link to="/#faq">FAQ</Link><Link to="/admin">Sign in</Link>
        </div>
        <Link to="/new" className="btn lp-y">Start free</Link>
      </nav>
    </header>
  );
}

// Hero (prototype 2026-11-20, light window): a guest album that fills as guests upload from their tables.
// Example couple and photos. Prerender and reduced motion show the resting album; the table card's QR opens the sample album.
const HERO_TILES: [string, string][] = [['/sample/toast-t.jpg', 'Priya'], ['/sample/sparklers-t.jpg', 'Ben'], ['/sample/ceremony-t.jpg', 'Lucy'], ['/sample/dance-t.jpg', 'Marco'], ['/sample/speech-t.jpg', 'Ana'], ['/landing/cake.jpg', 'Uncle Tom']];
const HERO_EVENTS: [where: string, who: string, src: string, n: number][] = [
  ['Table 4', 'Jess', '/landing/selfie.jpg', 6], ['Table 9', 'Uncle Tom', '/landing/couple.jpg', 3], ['Table 2', 'Marco', '/landing/dance.jpg', 11],
  ['Bar', 'Aisha', '/landing/party.jpg', 4], ['Table 7', 'Ana', '/landing/ready.jpg', 2], ['Table 1', 'Sam', '/sample/fireworks-t.jpg', 8],
];
type Up = { k: number; where: string; who: string; n: number; done: boolean };
function HeroAlbum() {
  const [feed, setFeed] = useState<Up[]>([{ k: -2, where: 'Table 3', who: 'Lucy', n: 5, done: true }, { k: -1, where: 'Table 6', who: 'Ben', n: 9, done: true }]);
  const [tiles, setTiles] = useState(HERO_TILES.map(([src, by], k) => ({ k, src, by })));
  const [lit, setLit] = useState<number | null>(null), [count, setCount] = useState(248);
  useEffect(() => {
    if (still()) return;
    let i = 0, key = 100; const later: number[] = [];
    const step = () => {
      const [where, who, src, n] = HERO_EVENTS[i++ % HERO_EVENTS.length], k = key++;
      setFeed(f => [...f, { k, where, who, n, done: false }].slice(-4));
      later.push(window.setTimeout(() => {
        setFeed(f => f.map(x => x.k === k ? { ...x, done: true } : x));
        setTiles(t => [{ k, src, by: who }, ...t].slice(0, 6)); setLit(k); setCount(c => c + n);
      }, 1100));
    };
    const t = window.setInterval(step, 2600);
    return () => { clearInterval(t); later.forEach(clearTimeout); };
  }, []);
  return (
    <div className="lp-stage">
      <div className="lp-win" role="img" aria-label="Example: guests at Priya and Tom’s wedding upload photos from their tables, and each one lands in the album.">
        <div className="lp-wtop"><i className="lp-dot" /><span>Priya &amp; Tom · Guest album</span><span className="lp-pill">Live · 31 guests</span></div>
        <div className="lp-wbody">
          <div className="lp-feed">
            <p className="lp-q">Where do we upload?</p>
            {feed.map(u => <span key={u.k} className={u.done ? 'lp-chip done' : 'lp-chip'}><i /><span><span className="note">{u.where} ·</span> {u.who} added {u.n} photo{u.n > 1 ? 's' : ''}</span></span>)}
          </div>
          <div className="lp-tiles">{tiles.map(t => <figure key={t.k} className={t.k === lit ? 'lp-tile lit' : 'lp-tile'}><img src={t.src} alt="" width="120" height="120" /><figcaption>{t.by}</figcaption></figure>)}</div>
        </div>
        <div className="lp-wfoot"><span>Scan the card on your table. No app.</span><b>{count}</b></div>
      </div>
      <div className="lp-tuck" aria-hidden="true"><TableCard code="SAMPLE00" names="Priya & Tom" url="https://toastroll.com/sample-album" /></div>
    </div>
  );
}

function Tabs() {
  const [tab, setTab] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const a = AREAS[tab];
  const key = (e: KeyboardEvent) => {
    const n = { ArrowRight: tab + 1, ArrowLeft: tab - 1, Home: 0, End: AREAS.length - 1 }[e.key];
    if (n === undefined) return;
    e.preventDefault();
    const i = (n + AREAS.length) % AREAS.length;
    setTab(i); refs.current[i]?.focus(); refs.current[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  return (
    <>
      <div role="tablist" aria-label="Product areas" className="lp-tabs" onKeyDown={key}>
        {AREAS.map((x, i) => <button key={x.name} ref={el => { refs.current[i] = el; }} type="button" role="tab" id={`lp-tab${i}`} aria-controls="lp-panel"
          aria-selected={i === tab} tabIndex={i === tab ? 0 : -1} onClick={() => setTab(i)}>0{i + 1} {x.name}<small>{x.price}</small></button>)}
      </div>
      <div role="tabpanel" id="lp-panel" aria-labelledby={`lp-tab${tab}`} className="lp-panel">
        <div className="lp-ptext">
          <span className="lp-price">{a.price}</span>
          <h3>{a.title[0]} <em>{a.title[1]}</em></h3>
          <p>{a.body}</p>
          <ul>{a.points.map(p => <li key={p}><span aria-hidden="true">✓</span>{p}</li>)}</ul>
          <div className="btns">{a.see.map(([to, label], i) => <Link key={to} to={to} className={i ? 'btn ghost small' : 'btn small'}>{label}</Link>)}</div>
        </div>
        <div className="lp-pscreen">
          <div className="lp-mini lp-dcard" role="img" aria-label={`Example screen: ${a.screen}`}>{a.card()}</div>
        </div>
      </div>
    </>
  );
}

export function Landing() {
  return (
    <>
      <div className="lp-headbar"><div className="lp-in"><Header /></div></div>
      <section className="lp-hero">
        <div className="lp-in">
          <div className="lp-herogrid">
            <div className="lp-copy">
              <p className="lp-eye"><i className="lp-dot" />Wedding guest photo album</p>
              <h1 className="lp-h1">One QR on every table. <em>Every guest’s photos in one album.</em></h1>
              <p className="lp-sub">Guests scan the card on their table and upload from their phone’s browser. No app, original quality, unlimited guests, $39 once. Budget, seating and the day plan are free.</p>
              <div className="lp-cta">
                <div className="lp-ctas"><Link to="/new" className="btn lp-y lp-big">Create your wedding, free <span aria-hidden="true">→</span></Link><Link to="/sample-album" className="btn lp-line lp-big">Sample album</Link><Link to="/sample-dashboard" className="btn lp-line lp-big">Sample dashboard</Link></div>
                <p>No card needed · Pay once, never monthly · <Link to="/e">Guest? Enter your code</Link></p>
              </div>
            </div>
            <HeroAlbum />
          </div>
          <dl className="lp-facts">
            {[['Guests', 'Unlimited'], ['Apps to install', 'Zero'], ['Album', 'Open a year'], ['Pay', 'Once']].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </div>
      </section>
      <main className="lp-main">
        <section id="product" className="lp-sec">
          <div className="lp-in">
            <div className="lp-hd"><span className="eyebrow">How it works</span><h2>From the first budget line <em>to the last photo upload.</em></h2></div>
            <Tabs />
          </div>
        </section>
        <section className="lp-sec">
          <div className="lp-in">
            <div className="lp-hd"><span className="eyebrow">Why couples switch</span><h2>Toast Roll vs the usual wedding stack.</h2></div>
            <table className="lp-cmp">
              <thead><tr><td /><th scope="col">Toast Roll</th><th scope="col">Spreadsheet + WhatsApp + photo app</th></tr></thead>
              <tbody>{COMPARE.map(([k, us, them]) => <tr key={k}>
                <th scope="row">{k}</th>
                <td data-l="Toast Roll">{us}</td><td data-l="Usual stack">{them}</td>
              </tr>)}</tbody>
            </table>
            <Link to="/compare" className="lp-more">Compare with Zola, The Knot, POV, Kululu and more →</Link>
          </div>
        </section>
        <section className="lp-sec lp-why lp-top0">
          <div className="lp-in">
            <figure><img src="/landing/our-wedding.jpg" alt="A couple watching fireworks at their wedding" width="1066" height="1600" loading="lazy" /><figcaption>Our wedding, October 2026</figcaption></figure>
            <div className="lp-whyt">
              <span className="eyebrow">Why I built this</span>
              <p>We got married in October 2026, and pulling the day together was harder than it should have been. Toast Roll is the tool I wish we’d had: one place for the plan, one link for every supplier, and every guest’s photos in one album.</p>
              <p className="lp-sig">Founder, Toast Roll</p>
            </div>
          </div>
        </section>
        <section id="pricing" className="lp-sec lp-white">
          <div className="lp-in">
            <div className="lp-hd lp-c"><span className="eyebrow">Pricing</span><h2>Start free. <em>Pay once if you want more.</em></h2></div>
            <div className="lp-prices">
              {PLANS.map(p => <div key={p.name} className={p.full ? 'lp-pc full' : 'lp-pc'}>
                <div className="lp-pch"><div><span className="eyebrow">{p.name}</span><p className="lp-amt">{p.price}{p.price !== 'Free' && <small>once</small>}</p></div>{p.full && <span className="lp-badge">Recommended</span>}</div>
                <p>{p.desc}</p>
                <ul>{p.ticks.map(t => <li key={t}>✓ {TICK_LINKS[t] ? <Link to={TICK_LINKS[t]}>{t}</Link> : t}</li>)}</ul>
                <Link to="/new" className={p.full ? 'btn lp-y' : 'btn ghost'}>{p.cta}</Link>
              </div>)}
            </div>
            <p className="note lp-c">No card needed to start. Full refund any time before the first guest photo arrives. Already on Photos? The upgrade is $40.</p>
            <p className="note lp-c">Wedding planner, venue or hotel? <Link to="/sample-venue">See plans for businesses →</Link></p>
          </div>
        </section>
        <section id="faq" className="lp-sec">
          <div className="lp-in lp-narrow">
            <div className="lp-hd lp-c"><span className="eyebrow">Questions</span><h2>Everything you’d ask.</h2></div>
            <div className="faq">
              {HOME_FAQ.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
            <Link to="/faq" className="lp-more">More questions →</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
