// The sample dashboard (/sample-dashboard). Rendered to plain HTML at build time (scripts/prerender.mjs): React never reaches the browser on this page.
// What guests without JavaScript and crawlers read. src/dash/main.ts runs the page and replaces the inside of <main id="main"> and fills the two menus.
// The scripts in this folder find these elements by id and class, so renaming one means changing it there too.
import { Foot, Cookies } from '../home/Page';

const MENU: ([id: string, label: string] | null)[] = [['home', 'Home'], ['day', 'Day plan'], ['seating', 'Seating'], ['photos', 'Photos'], ['voice', 'Voice notes'], null, ['suppliers', 'Suppliers'], ['budget', 'Budget'], ['invites', 'Invitations'], ['guest', 'Guest page'], ['claude', 'Claude']];

const Sections = () => (
  <>
    <section id="home">
      <h1>Tim &amp; Kylie</h1>
      <p>A sample wedding in the Toast Roll dashboard. Look around, tap anything, change anything. Nothing is saved.</p>
      <p>Their guests’ pictures are in the <a href="/sample-album">sample photo album</a>.</p>
      <div>
        <h2>Want this for your wedding?</h2>
        <p>Planning, seating, suppliers and guest photos, free to start.</p>
        <a href="/new">Create your wedding</a>
      </div>
    </section>
    <section id="day"><h2>Day plan</h2><p>Every moment of the day in order, with who is there. Running late? Pick a moment, tap 5, 10, 15 or 30 minutes, and everything after it moves. Fixed moments like the fireworks stay put.</p></section>
    <section id="seating"><h2>Seating</h2><p>Twelve tables and a guest list you can search. Tap a guest, then a table, and they have a chair.</p></section>
    <section id="photos"><h2>Photos</h2><p>Guest photos sorted by moment, with a slideshow. Guests add them from their phones with no app.</p></section>
    <section id="voice"><h2>Voice notes</h2><p>Messages guests leave for the couple, up to a minute long, kept with the photos. You can play them and record a test note that stays in your browser.</p></section>
    <section id="suppliers"><h2>Suppliers</h2><p>Each supplier gets one private link with only their part of the day, in their own language. Times follow the plan when it runs late. <a href="#dj">See Luca’s page</a>.</p></section>
    <section id="budget"><h2>Budget</h2><p>What each cost was agreed at, what is paid and what is left, with payment dates.</p></section>
    <section id="invites"><h2>Invitations</h2><p>Each household gets its own link, by email or message. Guests answer yes or no and add any food needs. Every yes goes onto the seating plan.</p></section>
    <section id="guest"><h2>Guest page</h2><p>One QR code for the invitation and the tables. Choose what guests see: the schedule, the venue, what to wear, where to stay.</p></section>
    <section id="claude"><h2>Claude</h2><p>Ask for a change in your own words and watch the sample wedding change. The real thing runs in your own Claude app. <a href="/plan-your-wedding-with-ai">How to connect Claude</a>.</p></section>
    <section id="dj">
      <h2>Pagina del DJ</h2>
      <p>Matrimonio di Tim &amp; Kylie. Ciao Luca, ecco la tua giornata.</p>
      <ul><li>Arrivo e montaggio 16:00</li><li>Cerimonia 17:00</li><li>Aperitivo 17:45</li><li>Cena 18:30</li><li>Discorsi 20:00</li><li>Taglio della torta 20:45</li><li>Primo ballo 21:00</li><li>Stelle scintillanti 21:30</li><li>Fuochi d’artificio (fisso) 23:30</li></ul>
      <p>Se la giornata è in ritardo, gli orari qui si aggiornano da soli.</p>
    </section>
  </>
);

export const Page = () => (
  <>
    <div className="sky" aria-hidden="true"><img className="d" src="/home/bg-day.webp" alt="" /><img className="n" src="/home/bg-night.webp" alt="" /><i className="shade" /></div>
    <a className="skip" href="#main">Skip to content</a>
    <aside className="side">
      <a className="logo" href="#home" aria-label="Toast Roll, dashboard home">t<i className="o" />astr<i />ll</a>
      <nav id="nav" aria-label="Wedding">{MENU.map(x => x ? <a key={x[0]} href={`#${x[0]}`}>{x[1]}</a> : <hr key="hr" />)}</nav>
      <p className="proto">Sample wedding. Nothing here is saved.</p>
      <a className="make" href="/new">Create your wedding</a>
    </aside>
    <main id="main" tabIndex={-1}><Sections /></main>
    <Foot />
    <nav className="tabs" id="tabs" aria-label="Wedding" />
    <div className="toast" id="toast" role="status" />
    <dialog className="view" id="viewer" aria-label="Photo" />
    <Cookies />
  </>
);
