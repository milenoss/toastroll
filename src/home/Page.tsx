// The homepage. Rendered to plain HTML at build time (scripts/prerender.mjs): React never reaches the browser on this page.
// The scripts in this folder find these elements by id and class, so renaming one means changing it there too.
import { HOME_FAQ } from '../app/faq';
import { FOOT_LINKS, SOCIAL } from '../app/links';
import { SUPPORT } from '../app/api';
import qr from './qr.svg?raw';

// Only the first view's pictures are in the HTML; stage.js fetches the rest (data-src) once those are on screen
const Pic = ({ n, cls, alt = '', first }: { n: string; cls: string; alt?: string; first?: boolean }) => (
  <picture className={cls}>{first
    ? <><source media="(max-aspect-ratio: 4/5)" srcSet={`/home/${n}-s.webp`} /><img src={`/home/${n}.webp`} alt={alt} fetchPriority="high" draggable={false} /></>
    : <><source media="(max-aspect-ratio: 4/5)" data-srcset={`/home/${n}-s.webp`} /><img data-src={`/home/${n}.webp`} alt={alt} draggable={false} /></>}</picture>
);
const Tick = () => <svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Arrow = ({ back }: { back?: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>;
const Name = () => <>t<i className="lens" />astr<i className="bubble" />ll</>;
const LATE = [5, 10, 15, 30];

const Header = () => (
  <header className="nav dark">
    <a className="mark" href="/" aria-label="Toast Roll home"><Name /></a>
    <nav aria-label="Main"><a className="wide" href="#photos">Photos</a><a className="wide" href="#pricing">Pricing</a><a className="wide" href="/sample-venue">For planners</a><a href="/admin">Sign in</a><a className="btn" href="/new">Start free</a></nav>
  </header>
);

/* The phone in the scene: one screen each for suppliers, running late, songs and voice notes */
const Phone = () => (
  <div className="space"><div className="screen" id="screen" role="group" aria-label="Toast Roll on a phone" inert>
    <div className="bar" aria-hidden="true"><span id="clock">17:15</span><i /><svg viewBox="0 0 46 12"><rect x="0" y="7" width="3" height="5" rx="1" /><rect x="5" y="4.5" width="3" height="7.5" rx="1" /><rect x="10" y="2" width="3" height="10" rx="1" /><rect x="22" y="1" width="20" height="10" rx="3" fill="none" stroke="currentColor" /><rect x="24" y="3" width="14" height="6" rx="1.5" /><rect x="43" y="4" width="2" height="4" rx="1" /></svg></div>
    <div className="view" id="v-sup">
      <div className="who"><img id="face" alt="" src="/home/luca.webp" loading="lazy" /><div><b id="sname" /><span id="srole" /></div><em id="slang" /></div>
      <div className="nowbig"><small id="snext" /><strong className="roll" id="s0" data-t="1200" /><b id="s0t" /><span id="snote" /><u id="smoved" /></div>
      <div id="srows" /><div className="callp"><span id="scall" /><b>Giulia, wedding planner</b></div>
    </div>
    <div className="view" id="v-late">
      <h3>Running late?</h3>
      <div className="chips" role="group" aria-label="Minutes late">{LATE.map(m => <button key={m} type="button" data-m={m}>{`+${m}`}</button>)}</div>
      {([['Speeches', 1200], ['Cake', 1245], ['First dance', 1260]] as const).map(([n, t]) => <p key={n} className="r t"><span>{n}</span><b className="roll" data-t={t} /></p>)}
      <p className="r fixed"><span>Fireworks<small>Fixed time</small></span><b>23:30</b></p>
      <p className="told" id="told" role="status">Tap once. Everything after moves.</p><button type="button" className="undo" id="undo">Undo</button>
    </div>
    <div className="view" id="v-song">
      <h3>First dance</h3><div className="song"><div className="wave" id="wave" aria-hidden="true" /><b>“At Last”</b><span>Start when they reach the floor</span></div>
      <p className="r"><span>Wide shot, all the lights</span><Tick /></p><p className="r"><span>Both sets of parents</span><Tick /></p><p className="r"><span>The dip at the end</span><svg className="tick open" viewBox="0 0 24 24" aria-hidden="true" /></p>
      <p className="nexts"><small>Then, everyone joins in</small><b>“September”</b></p>
    </div>
    <div className="view" id="v-voice">
      <h3>Leave a voice note</h3><div className="song"><div className="wave" id="vwave" aria-hidden="true" /><b id="vhead" /><span id="vsub" /></div>
      <button type="button" className="vgo" id="vgo" /><p className="told">Only the couple hears it.</p><button type="button" className="undo" id="vagain">Record again</button>
    </div>
    <div className="glare" aria-hidden="true" />
  </div></div>
);

const Day = () => (
  <section className="day" id="top" aria-label="One wedding day, from golden hour to fireworks">
    <span className="anchor start" id="product" /><span className="anchor" id="photos" />
    <div className="stage">
      <div className="frame bg"><Pic n="bg-day" cls="sunlit" first /><Pic n="bg-night" cls="night" /><div className="dusk" /></div>
      <div className="shade" />
      <canvas id="back" aria-hidden="true" />
      <div className="frame word" aria-hidden="true"><div className="name"><span className="half"><i className="l">t</i><i className="l lens" /><i className="l">a</i><i className="l">s</i><i className="l">t</i></span><span className="half"><i className="l">r</i><i className="l bubble" /><i className="l">l</i><i className="l">l</i></span></div></div>
      <div className="frame fg"><Pic n="fg-day" cls="sunlit" alt="A long candlelit wedding table in a garden at sunset" first /><Pic n="fg-night" cls="night" alt="The same table at night, full of guests" /><img className="glow" data-src="/home/glow.webp" alt="" draggable={false} /><div className="flames" aria-hidden="true" /><div className="names" /></div>
      <div className="veil" />
      <div className="cast" id="cast"><canvas id="clay" aria-hidden="true" /></div>
      <div className="frame close"><Pic n="close" cls="shot" alt="A card with a QR code standing on the wedding table" /><div className="print"><b>Tim &amp; Kylie</b><span>Share your photos</span><span className="qr" dangerouslySetInnerHTML={{ __html: qr }} /><span className="sm">No app. Just your camera.</span></div></div>
      <div className="foot" />
      <div className="pile" id="pile" />
      <canvas id="front" aria-hidden="true" />
      <canvas id="gl" aria-hidden="true" />
      <Phone />
      <div className="notes" id="notes" aria-hidden="true" />

      <div className="copy">
        <div className="say mid"><h1>One app runs the whole wedding day.</h1><p>A QR code on every table for guest photos. Planning, seating and suppliers too.</p><div className="cta"><a className="btn big" href="/new">Create your wedding</a><a className="text" href="/sample-dashboard">See a sample</a></div></div>
        <div className="say scan"><h2>Guests scan. You get every photo.</h2><p>This code works. Point your phone at it.</p><p className="more2"><a href="/sample-album">Sample album</a><a href="/e">Guest? Enter your code</a></p></div>
        <div className="say"><h2>Everyone has a chair.</h2><p>Guests RSVP from their own link, and every yes lands here with their food needs. Tap a chair to move someone, or <a href="/sample-dashboard#invites">see the invitations</a>.</p><div className="cta"><button type="button" className="btn big" id="openseats">Open the seat planner</button></div></div>
        <div className="say"><h2>Suppliers know where to be.</h2><p>One private link each, in their own language. Tap someone, or <a href="/sample-dashboard#dj">see a DJ’s page</a>.</p></div>
        <div className="say"><h2>Speeches run long. Tap once.</h2><p>Your planner moves the day. Every supplier’s page follows within 30 seconds.</p><div className="cta"><button type="button" className="btn big" id="openday">Open the day planner</button></div></div>
        <div className="say"><h2>The right song, at the right second.</h2><p>Your DJ gets the cue. Your photographer gets the shot list.</p></div>
        <div className="say"><h2>Keep their voices too.</h2><p>Guests leave you a message, up to a minute long, from the same page as the photos.</p><div className="cta"><button type="button" className="btn big" id="openvoice">Listen to the voice notes</button></div></div>
        <div className="say fin"><h2 id="late">Right on time.</h2><p>The fireworks were booked for 23:30, so they never moved. Tap the sky.</p></div>
      </div>

      <label className="rail"><span className="sr">Time of day</span><input type="range" id="scrub" min="0" max="7" step="0.01" defaultValue="0" aria-valuetext="17:15" /><span className="ends" aria-hidden="true"><span>Golden hour</span><span id="cue">Scroll, or drag the sun</span><span>Midnight</span></span></label>
    </div>
  </section>
);

const Planners = () => (
  <>
    <dialog className="plan" id="plan" aria-labelledby="ptitle">
      <canvas id="planner" aria-hidden="true" /><div className="tags" id="tags" />
      <div className="phead"><h2 id="ptitle">Seat planner</h2><p id="pnote" role="status" /></div>
      <button type="button" className="btn" id="pdone">Done</button>
      <div className="pfoot"><div className="tray" id="tray" /><div className="pnav"><button type="button" className="round" id="pprev" aria-label="Previous table"><Arrow back /></button><button type="button" className="ptable" id="pall">All tables</button><button type="button" className="round" id="pnext" aria-label="Next table"><Arrow /></button></div></div>
    </dialog>
    <dialog className="plan world" id="world" aria-labelledby="wtitle">
      <canvas id="wcanvas" aria-hidden="true" /><div className="tags" id="wtags" />
      <div className="phead"><h2 id="wtitle">Day planner</h2><p id="wnote" role="status" /></div>
      <button type="button" className="btn done" id="wdone">Done</button>
      <div className="pfoot"><p className="cap" id="wcap" /><div className="tray" id="wtray"><div className="lates" id="wchips" role="group" aria-label="Minutes late"><span>Running late?</span>{LATE.map(m => <button key={m} type="button" data-l={m}>{`+${m}`}</button>)}</div><button type="button" className="undo" id="wundo">Undo</button><button type="button" className="playb" id="wplay" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path className="a" d="M8 5.5v13l11-6.5z" /><path className="b" d="M7 6h4v12H7zM13 6h4v12h-4z" /></svg></button></div><div className="pnav"><button type="button" className="round" id="wprev" aria-label="Previous"><Arrow back /></button><button type="button" className="ptable" id="wall" /><button type="button" className="round" id="wnext" aria-label="Next"><Arrow /></button></div></div>
    </dialog>
  </>
);

// Keep true to the product: the same three plans as Settings and the checkout
const PLANS: [name: string, price: string, items: [text: string, to?: string][]][] = [
  ['Planning', 'Free', [['Budget with payment reminders'], ['Seating plan for every table', '/free-wedding-seating-chart'], ['Timeline and supplier list'], ['RSVP invitations, by link or email'], ['Guest page for your invitations']]],
  ['Guest photos', '$39', [['One album, unlimited guests'], ['Full-size photos and videos'], ['Printable table cards'], ['Open for a year of uploads']]],
  ['The day itself', '+ $40', [['Phone pages for every supplier, in 8 languages'], ['Running late, with one-tap undo'], ['Forecast and plan B'], ['Music cues and must-take photos'], ['Voice notes, kept with the photos'], ['Replay: every photo under its moment'], ['Works with Claude and other AI assistants', '/plan-your-wedding-with-ai'], ['2-hour replies in your wedding week']]],
];
const Price = () => (
  <section className="price" id="pricing">
    <div className="dawn">
      <div className="sum">
        <h2><span id="phead">The whole day for</span> <span className="amt" id="amt">$79</span></h2><p id="pline">Once. Not per month, not per guest.</p>
        <div className="plans" id="plans" role="group" aria-label="Choose a plan"><button type="button">Just planning</button><button type="button">Just photos</button><button type="button">The whole day</button></div>
        <a className="btn big" id="pcta" href="/new">Create your wedding</a>
      </div>
      <div className="pst" id="pst" role="img" aria-label="A small stage. The couple and their plan, then guest photos on a line, then every supplier"><img src="/home/stage-2.webp" alt="" loading="lazy" /><canvas id="pstage" /></div>
    </div>
    <div className="groups"><div className="in">
      {PLANS.map(([name, price, items]) => <div key={name} className="grp"><h3>{name}<b>{price}</b></h3><ul>{items.map(([t, to]) => <li key={t}>{to ? <a href={to}>{t}</a> : t}</li>)}</ul></div>)}
      <p className="refund">Start free, no card needed, and add the rest when you want it. Full refund any time before the first guest photo arrives.</p>
    </div></div>
  </section>
);

const Why = () => (
  <section className="why"><div className="in">
    <figure>
      <div className="shot2"><img src="/home/p-album.webp" alt="A bride and groom raising a glass under string lights" width="1066" height="1600" loading="lazy" /><canvas id="fcanvas" role="img" aria-label="A bride and groom raising a glass under string lights" /></div>
      <figcaption>An illustration, not our wedding photo</figcaption>
    </figure>
    <div>
      <blockquote>We got married in October 2026, and pulling the day together was harder than it should have been. Toast Roll is the tool I wish we’d had.</blockquote><p>Founder, Toast Roll</p>
      <div className="faq" id="faq">{HOME_FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}<p className="more"><a href="/faq">More questions</a></p></div>
    </div>
  </div></section>
);

export const Foot = () => (
  <footer>
    <nav className="links" aria-label="Footer"><div className="in">
      {FOOT_LINKS.map(([title, links]) => <div key={title}><h3>{title}</h3>
        {links.map(([to, label]) => <a key={label} href={to}>{label}</a>)}
        {title === 'Product' && <a href="/sample-venue">For planners and venues</a>}
        {title === 'Help' && <button type="button" id="cookies">Cookie settings</button>}
      </div>)}
    </div></nav>
    <div className="base"><a href={`mailto:${SUPPORT}`}>{SUPPORT}</a>{SOCIAL.map(([n, u]) => <a key={n} href={u} rel="me noopener" target="_blank">{n}</a>)}<span>Example wedding. The venue pictures are AI-generated. The people are 3D models.</span></div>
  </footer>
);

export const Cookies = () => (
  <div className="cookie" id="cookie" role="region" aria-label="Cookie choice" hidden>
    <p>We use Google Analytics cookies to see how people use our pages. <a href="/privacy">Privacy</a></p>
    <button type="button" data-v="no">Decline</button><button type="button" data-v="yes">Accept</button>
  </div>
);

export const Page = () => <><Header /><main><Day /><Planners /><Price /><Why /></main><Foot /><Cookies /></>;
