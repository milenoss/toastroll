import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Nav, Link } from './ui';
import { Footer } from './Landing';
import { onColor } from './brand';
import { BrandPhone, SCREENS, still } from './BrandPhone';

// /sample-venue: what a planner, venue or hotel gets.
// Example data only, no API calls. The brand panel drives the phone so a business sees its name, colour and white label.
type Mode = 'planner' | 'venue' | 'hotel';
const MODES: Record<Mode, { label: string; note: string; name: string; word: string; used: string; pct: number; rows: string[]; t1: string; t2: string; s2: string; s2p: string; tpl: string; team: string; where: string; stay: string; book?: boolean }> = {
  planner: { label: 'Planner', note: 'Sample: Asha Events, a made-up wedding planner in Bali.', name: 'Asha Events', word: 'Planned by', used: '9 of 15 upcoming weddings', pct: 60,
    rows: ['Casa Lontar', 'Villa Damar', 'Beach club', 'Garden temple'], t1: 'Asha, founder', t2: 'Rio, coordinator',
    s2: 'Build your house plans', s2p: 'Your usual day, once per venue you work at.',
    tpl: 'Your usual day at one venue. Make one per venue you work at. Every new wedding starts from a copy.',
    team: 'Owner + 2 staff logins. Each sees every wedding and can tap Running late on the day. Staff can’t change billing or the brand.',
    where: 'Casa Lontar, Uluwatu', stay: 'Rooms nearby: see the list from the couple.' },
  venue: { label: 'Venue', note: 'Sample: Casa Lontar, a made-up cliffside venue in Uluwatu.', name: 'Casa Lontar', word: 'Hosted at', used: '9 of 50 this year', pct: 18,
    rows: ['Cliff garden', 'Pavilion', 'Cliff garden', 'Beach club'], t1: 'Wayan, events manager', t2: 'Kadek, coordinator',
    s2: 'Build your house plan', s2p: 'Your usual day, your places and rain plan, once.',
    tpl: 'Your standard day. Every new wedding starts from a copy of it. Changing a couple’s copy never changes yours.',
    team: 'Owner + 5 staff logins. Each sees every wedding and can tap Running late on the day. Staff can’t change billing or the brand.',
    where: 'Casa Lontar, Uluwatu', stay: 'Rooms nearby: see the list from the couple.' },
  hotel: { label: 'Hotel', note: 'Sample: Hotel Samudra, a made-up beach hotel in Sanur.', name: 'Hotel Samudra', word: 'Welcome to', used: '22 of 50 this year', pct: 44,
    rows: ['Grand ballroom', 'Ocean lawn', 'Ocean lawn', 'Rooftop'], t1: 'Made, wedding sales', t2: 'Putu, banquet captain',
    s2: 'Build your house plan', s2p: 'Your usual day, your function rooms and rain plan, once.',
    tpl: 'Your standard day across your function rooms. Put your room booking link in the Stay text and every guest page shows it.',
    team: 'Owner + 5 staff logins. Sales, banquets and front desk each see every wedding. Staff can’t change billing or the brand.',
    where: 'Hotel Samudra, Sanur', stay: 'Book your room at Hotel Samudra with the wedding rate.', book: true },
};
const COLORS: [string, string][] = [['#166534', 'Green'], ['#9f1239', 'Wine'], ['#1e40af', 'Blue'], ['#9a3412', 'Rust'], ['#6b21a8', 'Plum'], ['#2c2c26', 'Charcoal']];
const WORDS = ['Hosted at', 'Planned by', 'Welcome to'];
const PLAN_ROWS: [couple: string, date: string, page: [string, string], photos: string, status: [string, string]][] = [
  ['Ayu & Daniel', '29 Nov', ['ok', 'Published'], '412', ['wait', 'Running 15 min late']],
  ['Priya & Tom', '6 Dec', ['ok', 'Published'], '—', ['mute', 'In 13 days']],
  ['Mei & Jonas', '14 Dec', ['wait', 'Not published'], '—', ['mute', 'Couple joined']],
  ['Sara & Luca', '2 Jan', ['mute', 'Not started'], '—', ['wait', 'Invite not opened']],
];

export const SAMPLE_VENUE_FAQ: [q: string, a: string][] = [
  ['How much is it?', 'Planner is $119 a month: up to 15 upcoming weddings, you plus 2 staff. Venue is $249 a month: 50 weddings a year, you plus 5 staff, and priority support. Hotels use the Venue plan. Monthly, cancel any time. Every couple you bring gets the Full wedding free.'],
  ['Can I take Toast Roll’s name off?', 'Yes, in both plans. Turn on white label and the “Made with Toast Roll” line comes off every guest and supplier page. Your name, logo and colour stay on top.'],
  ['Who owns the wedding and the photos?', 'The couple. They sign in with their own code, and you see and edit their plan and run the day. Your team sees guest photos only if the couple turns on “Share album” with you. They can remove you at any time.'],
  ['Can a couple who already has a wedding join?', 'Yes. Give them a join code from your dashboard and they enter it in Settings. If they already paid, we refund them.'],
  ['What if I go over my limit?', 'Planner: a 16th upcoming wedding waits until one of the others is over. Venue: past 50 weddings in a year we get in touch; nothing locks.'],
  ['What happens if I stop paying?', 'Couples keep their weddings, unchanged. Any wedding in its final week keeps running for your team. Your brand comes off and you can’t invite new couples until you subscribe again.'],
  ['Do my suppliers need an account?', 'No. Each gets one private link per wedding, in their own language, with your name on top.'],
  ['Can I try it first?', 'Yes. Set up one wedding free before you pay. We check each business is real and unlock it by hand, usually within one working day.'],
  ['Is there a separate hotel plan?', 'No. Hotels use the Venue plan at the same price. Put your room booking link in your house plan’s Stay text and every guest page shows it.'],
];

// Everything in the Full wedding, as the couple's dashboard has it, and who uses each part on a business wedding
type Who = 'You' | 'Couple' | 'Suppliers' | 'Guests';
const FEATURES: [icon: string, title: string, text: string, who: Who[]][] = [
  ['🗓️', 'Day plan', 'The whole day as a timeline, from your house plan. Several days for destination weddings, places and plan B for each moment.', ['You', 'Couple']],
  ['⏱️', 'Running late', 'One tap moves the rest of the day. Every supplier page updates at once. Undo if you tapped too soon.', ['You']],
  ['🌦️', 'Weather and plan B', 'The forecast for every outdoor moment, with a warning when rain or wind is coming and your plan B ready.', ['You', 'Couple']],
  ['🤝', 'Suppliers', 'Photographer, florist, band and the rest in one list, with contacts, call times and handovers.', ['You', 'Couple']],
  ['📲', 'Supplier pages', 'Each supplier gets one private link in their own language: their times, the rules, the songs and the shots. No account. Your name on top.', ['Suppliers']],
  ['🕒', 'Call times', 'An AI reads the plan, the forecast and the sunset and suggests when each supplier should arrive. You approve before anything is saved.', ['You']],
  ['🎵', 'Music for the DJ', 'Walk-in, first dance, cake cut: every song under its moment, sent to the DJ’s page.', ['Couple', 'Suppliers']],
  ['📸', 'Must-take photos', 'The shots the photographer can’t miss, grouped by moment, ticked off on the day.', ['Couple', 'Suppliers']],
  ['🪑', 'Seating', 'Guest list, tables and drag-and-drop seating, with printable table plans and place cards.', ['You', 'Couple']],
  ['💰', 'Budget', 'Every cost and payment with due dates and reminders, in any currency. Private to the couple.', ['Couple']],
  ['📱', 'Guest page', 'One QR on the invitation: schedule, venue and map, what to wear, where to stay, RSVP and the photo upload.', ['Guests', 'You']],
  ['🖼️', 'Guest photo album', 'Guests scan the table card and add photos and videos, no app. Kept a year after the wedding.', ['Guests', 'Couple']],
  ['🎙️', 'Voice notes', 'Guests leave the couple a 60-second message from the photo page.', ['Guests', 'Couple']],
  ['🎞️', 'Replay', 'Every photo and voice note sorted under the moment it happened, so the day plays back in order.', ['Couple']],
  ['🤳', 'Pose ideas', 'Fun prompts on the photo page so guests take more than selfies.', ['Guests']],
  ['🤖', 'Ask your AI', 'The couple can run their plan from Claude or another AI assistant: “we’re 20 minutes late”, “add the florist”.', ['Couple']],
];
const BUSINESS: [string, string, string][] = [
  ['📋', 'All your weddings', 'One list with dates, guest page status and who is running late.'],
  ['🏛️', 'House plans', 'Your usual day once, copied into every new wedding.'],
  ['✉️', 'Invites and join codes', 'Start a couple’s wedding for them, or link one they already made.'],
  ['👥', 'Staff logins', 'Each person has their own code. Remove someone and they’re out at once.'],
  ['🎨', 'Your brand and white label', 'Name, logo and colour on every guest and supplier page.'],
  ['🔒', 'Couple-first privacy', 'Budget, photos and settings stay the couple’s. They can share the album with you in one tap.'],
];

// faq: the page's <Faq>, rendered by pages.tsx so its FAQPage JSON-LD and the visible list share one source
export function SampleVenue({ faq }: { faq: ReactNode }) {
  const [mode, setMode] = useState<Mode>('venue');
  const x = MODES[mode];
  const [name, setName] = useState(x.name), [word, setWord] = useState(x.word), [color, setColor] = useState(COLORS[0][0]), [wl, setWl] = useState(false), [sent, setSent] = useState(false);
  const pick = (m: Mode) => { setMode(m); setName(MODES[m].name); setWord(MODES[m].word); setSent(false); };
  const shown = name.trim() || 'your business', fg = onColor(color);
  // the phone plays on its own (screens, then colours) until the visitor touches the brand panel
  const [view, setView] = useState(0), [demo, setDemo] = useState(true);
  const touch = <T,>(f: (v: T) => void) => (v: T) => { setDemo(false); f(v); };
  useEffect(() => {
    if (!demo || still()) return;
    let n = 0; const t = setInterval(() => { n++; if (n % 3 === 0) setView(v => (v + 1) % SCREENS.length); if (n % 4 === 2) setColor(c => COLORS[(COLORS.findIndex(([k]) => k === c) + 1) % COLORS.length][0]); }, 2200);
    return () => clearInterval(t);
  }, [demo]);
  return (
    <>
      <Nav />
      <main><section className="screen sv">
        <header className="sv-head">
          <span className="eyebrow">For wedding planners, venues and hotels</span>
          <h1 className="h-lg">Every wedding you run, under your name</h1>
          <p className="sub">One monthly fee. Every couple you bring gets the Full wedding free, and every guest and supplier sees your name, not ours.</p>
          <div className="sv-row">
            <div className="sv-seg" role="group" aria-label="Who is this for">
              {(Object.keys(MODES) as Mode[]).map(m => <button key={m} type="button" aria-pressed={m === mode} onClick={() => pick(m)}>{MODES[m].label}</button>)}
            </div>
            <span className="note">{x.note}</span>
          </div>
          <div className="btns"><Link to="/pro" className="btn">Start with one wedding free</Link></div>
        </header>

        <section className="sv-sec" aria-labelledby="sv-how">
          <h2 id="sv-how" className="h-sm">How it works</h2>
          <ol className="sv-steps">
            <li><b>Add your brand</b><span>Name, logo, colour. Turn on white label to take Toast Roll off guest and supplier pages.</span></li>
            <li><b>{x.s2}</b><span>{x.s2p}</span></li>
            <li><b>Invite a couple</b><span>They get their own account, the Full wedding, and your plan to start from.</span></li>
            <li><b>Run the day</b><span>See every wedding in one list. Tap Running late and every supplier knows.</span></li>
          </ol>
        </section>

        <div className="sv-grid">
          <div className="sv-col">
            <section className="card sv-brandcard" aria-labelledby="sv-brand">
              <h2 id="sv-brand" className="h-sm">Your brand</h2>
              <div className="field"><label htmlFor="sv-name">Business name</label><input id="sv-name" className="sv-bigname" value={name} maxLength={60} onChange={e => touch(setName)(e.target.value)} /></div>
              <div className="field"><span className="sv-lab" id="sv-wlab">Shown as</span>
                <div className="sv-chips" role="group" aria-labelledby="sv-wlab">{WORDS.map(w => <button key={w} type="button" className="chip" aria-pressed={w === word} onClick={() => touch(setWord)(w)}>{w} …</button>)}</div></div>
              <div className="field"><span className="sv-lab" id="sv-clab">Colour</span>
                <div className="sv-swatches" role="group" aria-labelledby="sv-clab">
                  {COLORS.map(([c, n]) => <button key={c} type="button" aria-label={n} aria-pressed={c === color} style={{ background: c }} onClick={() => touch(setColor)(c)} />)}
                  <label className="sv-custom" aria-pressed={!COLORS.some(([c]) => c === color)}><input type="color" aria-label="Your own colour" value={color} onChange={e => touch(setColor)(e.target.value)} /><span aria-hidden="true">+</span></label>
                </div></div>
              <label className={'sv-wltile' + (wl ? ' on' : '')}>
                <input type="checkbox" role="switch" checked={wl} onChange={e => touch(setWl)(e.target.checked)} />
                <span className="sv-wltext"><b>White label</b><span className="note">Take “Made with Toast Roll” off every guest and supplier page. Only your name shows.</span></span>
                <span className="sv-ba" aria-hidden="true"><s>Made with Toast Roll</s> → {shown} only</span>
              </label>
              <div className="field"><span className="sv-lab" id="sv-slab">Your brand shows on · tap to preview</span>
                <div className="sv-surf" role="group" aria-labelledby="sv-slab">{SCREENS.map(([t, sub], i) => <button key={t} type="button" aria-pressed={i === view} onClick={() => touch(setView)(i)} style={{ '--brand': color } as CSSProperties}>
                  <span className={'sv-mini' + (i === 1 ? ' qr' : '')} aria-hidden="true">{i === 1 ? <span /> : <><i /><u /></>}</span><b>{t}</b><small>{sub}</small></button>)}</div></div>
            </section>

            <section className="card" aria-labelledby="sv-all">
              <h2 id="sv-all" className="h-sm">All your weddings</h2>
              <div className="sv-meter"><span className="note">{x.used}</span><span className="home-bar" role="img" aria-label={x.used}><i style={{ width: x.pct + '%' }} /></span></div>
              <div className="sv-tbl"><table>
                <thead><tr><th>Couple</th><th>Date</th><th>Guest page</th><th>Photos</th><th>Status</th></tr></thead>
                <tbody>{PLAN_ROWS.map(([c, d, [pk, pt], ph, [sk, st]], i) => <tr key={c}>
                  <td>{c}<small>{x.rows[i]}</small></td><td>{d}</td><td><span className={'sv-pill ' + pk}>{pt}</span></td><td>{ph}</td><td><span className={'sv-pill ' + sk}>{st}</span></td>
                </tr>)}</tbody>
              </table></div>
              <p className="note">Red means someone should look: a day running late, a guest page not out before invitations, an invite nobody opened.</p>
            </section>

            <section className="card" aria-labelledby="sv-tpl">
              <h2 id="sv-tpl" className="h-sm">{mode === 'planner' ? 'Your house plans' : 'Your house plan'}</h2>
              <p className="note">{x.tpl}</p>
              <div className="sv-list">
                {[['15:30', 'Guests arrive, welcome drinks', 'Cliff garden'], ['16:00', 'Ceremony', 'Cliff garden · rain: Pavilion'], ['17:45', 'Sunset photos', 'Lookout'], ['19:00', 'Dinner and speeches', 'Pavilion'], ['21:30', 'First dance, party', 'Beach club']]
                  .map(([t, w, p]) => <div key={t}><b>{t}</b>{w}<span>{p}</span></div>)}
              </div>
              <p className="note">Also copied: your suppliers, music cues, must-take photos and the guest page text for what to wear and where to stay.</p>
            </section>

            <section className="card" aria-labelledby="sv-inv">
              <h2 id="sv-inv" className="h-sm">Invite a couple</h2>
              <form className="sv-row sv-inv" onSubmit={e => { e.preventDefault(); setSent(true); }}>
                <div className="field"><label htmlFor="sv-em">Couple’s email</label><input id="sv-em" type="email" defaultValue="mei.jonas@example.com" /></div>
                <div className="field"><label htmlFor="sv-dt">Wedding date</label><input id="sv-dt" defaultValue="14 Dec 2026" /></div>
                <button className="btn">Send invite</button>
              </form>
              <p className="note" role="status">{sent ? 'Sample only, nothing was sent. In your dashboard the couple gets the Full wedding with your house plan, and never pays.' : ''}</p>
              <p className="note">The couple owns their wedding and signs in with their own code. You see and edit their plan and run the day. Guest photos stay theirs unless they share the album with you.</p>
            </section>

            <section className="card" aria-labelledby="sv-team">
              <h2 id="sv-team" className="h-sm">Your team</h2>
              <div className="sv-list">
                <div><b>Owner</b>{x.t1}<span>Billing, brand, all weddings</span></div>
                <div><b>Staff</b>{x.t2}<span>All weddings</span></div>
              </div>
              <p className="note">{x.team}</p>
            </section>
          </div>

          <aside className="sv-aside" aria-label="What a guest sees">
            <span className="eyebrow">{SCREENS[view][0]} · live preview</span>
            <BrandPhone word={word} name={shown} color={color} fg={fg} wl={wl} view={view} setView={touch(setView)} where={x.where} stay={x.stay} book={x.book} place={x.rows[0]} />
          </aside>
        </div>

        <section className="sv-sec" aria-labelledby="sv-full">
          <h2 id="sv-full" className="h-sm">Every wedding gets the Full wedding</h2>
          <p className="note">Couples you bring never pay. Each of their weddings has everything below, the same as a couple who pays $79. See it for yourself: the <Link to="/sample-dashboard" className="link">couple’s dashboard</Link> and the <Link to="/sample-album" className="link">guest album</Link>.</p>
          <div className="sv-feats">{FEATURES.map(([i, t, text, who]) => (
            <div key={t} className="card sv-feat">
              <h3 className="sv-fh"><span aria-hidden="true">{i} </span>{t}</h3>
              <p className="note">{text}</p>
              <span className="sv-who">{who.map(w => <span key={w} className="pill">{w === 'You' ? (mode === 'planner' ? 'Your team' : `${x.label} staff`) : w}</span>)}</span>
            </div>))}</div>
        </section>

        <section className="sv-sec" aria-labelledby="sv-biz">
          <h2 id="sv-biz" className="h-sm">Only for your business</h2>
          <div className="sv-feats">{BUSINESS.map(([i, t, text]) => (
            <div key={t} className="card sv-feat">
              <h3 className="sv-fh"><span aria-hidden="true">{i} </span>{t}</h3>
              <p className="note">{text}</p>
            </div>))}</div>
        </section>

        <section className="sv-sec" aria-labelledby="sv-price">
          <h2 id="sv-price" className="h-sm">Price</h2>
          <div className="sv-prices">
            {([['planner', 'Planner', '$119', ['Up to 15 upcoming weddings', 'You + 2 staff logins', 'Your brand and white label', 'House plans, one per venue you use', 'Couples get the Full wedding free']],
              ['venue', 'Venue', '$249', ['50 weddings a year', 'You + 5 staff logins', 'Your brand and white label', 'House plan with your spaces and rain plan', 'Couples get the Full wedding free', 'Priority support: a reply within a day']],
              ['hotel', 'Hotel', '$249', ['The Venue plan, same price', 'Your room booking link on every guest page', 'Weddings across your function rooms', 'Your brand and white label', 'Couples get the Full wedding free']]] as [Mode, string, string, string[]][])
              .map(([m, n, p, ticks]) => <div key={m} className={'card sv-price' + (m === mode ? ' on' : '')}>
                <span className="eyebrow">{n}</span><p className="sv-amt">{p} <small>/ month</small></p>
                <ul>{ticks.map(t => <li key={t}>{t}</li>)}</ul>
              </div>)}
          </div>
          <p className="note">Monthly, cancel any time. Your first wedding is free while we check your business. Couples who come on their own still pay $39 or $79 once.</p>
          <div className="btns"><Link to="/pro" className="btn">Start with one wedding free</Link></div>
        </section>

        <section className="sv-sec prose flush">{faq}</section>
      </section></main>
      <Footer />
    </>
  );
}
