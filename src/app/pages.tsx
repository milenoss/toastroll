// Public, crawlable pages: one source for routing, <title>/description, the prerender and the sitemap.
import { Fragment, type ReactNode } from 'react';
import { Nav, Link } from './ui';
import { Footer } from './Landing';
import { ALL_FAQ, FAQ_GROUPS } from './faq';
import { SUPPORT, OPERATOR, adminCode } from './api';
import { Planner } from './Planner';
import { SampleAlbum } from './Sample';
import { Page as DashPage } from '../dash/Page';
import { SampleVenue, SAMPLE_VENUE_FAQ } from './SampleVenue';
import { AskDemo } from './AskDemo';
import { QrTool } from './QrTool';
import { HashtagTool } from './HashtagTool';
import { CardTool } from './CardTool';
import { SpeechWriter } from './SpeechWriter';
import { SPEECHES, DELIVERY, STEPS, type Speech } from './speeches';
import { ConnectorReference } from './ConnectorReference';
import { WeddingChecklist } from './WeddingChecklist';
import { US_SAMPLES, UK_SAMPLES, SampleList, PrintTimeline } from './timelines';
import { parsePost, renderBlocks, type PostHead, type Block } from './blogmd';

export const SITE = 'https://toastroll.com';
export const DEFAULT_TITLE = 'Toast Roll · Wedding guest photo album, plus free planning';
const APP_TITLES: Record<string, string> = { '/oauth/authorize': 'Connect an assistant · Toast Roll' }; // app screens that are not in PAGES
export const titleFor = (path: string) => PAGES[path]?.title ?? APP_TITLES[path] ?? DEFAULT_TITLE;

const Page = ({ eyebrow, h1, children }: { eyebrow: string; h1: string; children: ReactNode }) => (
  <>
    <Nav />
    <main><article className="screen prose">
      <span className="eyebrow">{eyebrow}</span>
      <h1 className="h-lg">{h1}</h1>
      {children}
    </article></main>
    <Footer />
  </>
);
const Cta = ({ text = 'Create your event', to = '/new' }: { text?: string; to?: string }) => <p><Link to={to} className="btn">{text}</Link></p>;
const Updated = ({ checked = 'October 2, 2026' }: { checked?: string }) => <p className="note">Prices and features checked {checked}, from each company’s public site. Tell us at {SUPPORT} if something has changed.</p>;

// One list for the /compare hub and the cross-links between comparisons.
type Kind = 'planner' | 'photo';
const VS: [path: string, name: string, summary: string, kind: Kind][] = [
  ['/vs/zola', 'Zola', 'Free planner built around its store and registry.', 'planner'],
  ['/vs/the-knot', 'The Knot', 'Free planner with a large US vendor marketplace.', 'planner'],
  ['/vs/joy', 'Joy', 'Free wedding website, registry and app with RSVPs.', 'planner'],
  ['/vs/bridebook', 'Bridebook', 'Free planner with a venue and supplier directory.', 'planner'],
  ['/compare/wedibox-alternative', 'Wedibox', 'QR upload with no app; has a free tier for small events and up to two years of storage.', 'photo'],
  ['/compare/guestpix-alternative', 'GuestPix', 'QR albums with custom themes, a written and video guestbook and up to 3 galleries, from $49.', 'photo'],
  ['/compare/pov-alternative', 'POV', 'Disposable-camera game with limited shots per guest, priced by guest count.', 'photo'],
  ['/vs/wedshoots', 'WedShoots', 'Free, but every guest has to install the app.', 'photo'],
  ['/compare/kululu-alternative', 'Kululu', 'Live slideshow and branding; $39 buys 500 uploads and a one-month upload window.', 'photo'],
  ['/vs/weduploader', 'WedUploader', 'QR uploads straight into your Google Drive; uses your Google Drive storage quota.', 'photo'],
];
// Same kind as the current page first (photo pages by default), then the other kind.
const VsLinks = ({ except }: { except?: string }) => {
  const kind = VS.find(v => v[0] === except)?.[3] ?? 'photo';
  const list = VS.filter(([p]) => p !== except).sort((a, b) => +(b[3] === kind) - +(a[3] === kind));
  return <p>{except ? 'Other comparisons: ' : ''}{list.map(([p, name]) => <span key={p}><span className="nw"><Link to={p}>vs {name}</Link></span> · </span>)}<span className="nw"><Link to="/compare">All comparisons</Link></span></p>;
};

// Planner rows: same 10 on every planner page; each competitor object feeds its /vs page and the /compare grid.
const NL = 'Not listed on the pages we checked';
const PROWS = ['Price for couples', 'How they make money', 'Planning tools', 'Day plan shared with suppliers', 'Supplier pages in their language', 'Running late on the day', 'Music cues and must-take photos', 'Guest photo album', 'Weather and plan B', 'Wedding website and registry'];
const FW = ' (Full wedding, $79)';
const PLAN = [
  'Planning free; Photos $39 once; Full wedding $79 once', 'Couples pay once; no vendor ads', 'Budget with reminders and receipts, RSVP invitations, seating chart, day plan, supplier list',
  'Yes: each supplier gets a phone page with their part of the day' + FW, 'Yes, 8 languages' + FW, 'Yes: one tap moves the rest of the day and every supplier page updates' + FW,
  'Yes, music cues for the DJ or band and must-take photos for the photographer' + FW, 'QR album, no app or account, unlimited guests ($39)',
  'Rain and wind warnings for outdoor moments, plan B places, sunset and golden hour' + FW, 'No',
];
const alt = (n: string) => ` If you’re looking for a ${n} alternative for the wedding day itself, here’s the difference.`;
const PC = [
  { path: '/vs/zola', name: 'Zola', url: 'https://www.zola.com/wedding-planning',
    cells: ['Planning tools free; makes money from its store', 'Products it sells, such as gifts and stationery', 'Budget, guest list and RSVP, checklist, seating chart tool', NL, NL, NL, NL, 'Disposable camera: link or QR, no app', NL, 'Yes: free website and registry'],
    intro: 'Zola is a free wedding planner built around its store and registry: budget, guest list, checklist and a wedding website. Toast Roll is free to plan too; for $79 once it adds what Zola doesn’t list: your suppliers get the day on their phones, in their language, and it updates live.',
    fit: 'you want to run the day itself: send each supplier their timeline, songs and must-take photos, move everything with one tap when you’re running late, and collect guest photos in the same place.',
    them: 'you want a wedding website, a big gift registry and stationery in one shop. Plenty of couples use Zola for the registry and Toast Roll for the day.' },
  // Price source: https://www.theknot.com/content/the-knot-budget-advisor and their help centre.
  { path: '/vs/the-knot', name: 'The Knot', url: 'https://www.theknot.com',
    cells: ['Planning tools free', 'Vendors pay to advertise there', 'Budget Advisor, guest list and RSVP', NL, NL, NL, NL, NL + '; their guide points to third-party QR albums', NL, 'Yes: free wedding website'],
    intro: 'The Knot is a free planner with a large US vendor marketplace, where vendors pay to advertise. Toast Roll shows no vendor ads; it’s for the suppliers you’ve already booked, giving each one the day on their phone.',
    fit: 'you’ve booked your suppliers and want one place to share the timeline, music cues and must-take photos with them, and keep them in step on the day.',
    them: 'you’re still finding vendors and want reviews, quotes and local price estimates. Many couples find vendors on The Knot, then run the day with Toast Roll.' },
  { path: '/vs/joy', name: 'Joy', url: 'https://www.withjoy.com/pricing',
    cells: ['Free; paid extras such as stationery and a custom domain', 'Registry purchases, vendor connections, paid extras', 'Guest list and RSVP, multiple editors', NL, NL, NL, NL, 'Shared photo album', NL, 'Yes: free website, registry and app'],
    intro: 'Joy is a free wedding website, registry and app with RSVPs and a shared photo album. Toast Roll is the behind-the-scenes side: the day plan your suppliers follow, in their language, with live changes.',
    fit: 'your suppliers need the plan: the DJ’s songs and cues, the photographer’s must-take photos, and an update on everyone’s phone the moment the day shifts.',
    them: 'you want a beautiful guest-facing website, invitations and a registry. Keep Joy for guests and use Toast Roll for your suppliers.' },
  { path: '/vs/bridebook', name: 'Bridebook', url: 'https://bridebook.com/uk/wedding-planning-tools',
    cells: ['Free for couples', 'Suppliers pay for listings', 'Budget, guest list and RSVP, checklist', NL, NL, NL, NL, NL, NL, NL],
    intro: 'Bridebook is a free planner with a venue and supplier directory, where suppliers pay for listings. Toast Roll has no directory: it runs the day with the suppliers you’ve booked, in 8 languages, which helps for weddings abroad.',
    fit: 'you’re marrying abroad or with suppliers who speak another language, and want each of them to see their part of the day in their own language.',
    them: 'you’re still searching for a venue or suppliers in the UK, Ireland or another Bridebook country and want showrounds and enquiries in one place.' },
];

// The /compare list: price and upload window per photo app. Keep in step with each comparison page (same facts, same check dates).
const HUB: [path: string, price: string, window: string][] = [
  ['/compare/wedibox-alternative', 'Free tier; $49 or $79', '6 or 12 months'],
  ['/compare/guestpix-alternative', 'Free tier; $49 to $119', '3, 12 or 24 months'],
  ['/compare/kululu-alternative', 'Free tier; $39 or $99', '1 or 3 months'],
  ['/compare/pov-alternative', 'By guest count', 'Not listed'],
  ['/vs/wedshoots', 'Free; guests install an app', 'Not listed'],
  ['/vs/weduploader', 'Free basic; paid Premium', 'Not listed'],
];
const name = (p: string) => VS.find(v => v[0] === p)![1];

type Row = [string, string, string];
function Versus({ path, name, url, intro, rows, fit, them, checked, extra, afterFit, h1, why, faq }: { path: string; name: string; url: string; intro: string; rows: Row[]; fit: string; them: string; checked?: string; extra?: ReactNode; afterFit?: ReactNode; h1?: string; why?: ReactNode; faq?: QA }) {
  return (
    <Page eyebrow="Compare" h1={h1 ?? `Toast Roll vs ${name}`}>
      <p className="lead">{intro}</p>
      <div className="tbl-wrap"><table className="cmp">
        <thead><tr><th></th><th>Toast Roll</th><th><a href={url} rel="nofollow noopener">{name}</a></th></tr></thead>
        <tbody>{rows.map(([k, a, b]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
      </table></div>
      <h2>Pick Toast Roll if</h2><p>{fit}</p>
      {afterFit}
      <h2>Pick {name} if</h2><p>{them}</p>
      <Updated checked={checked} />
      {why}
      {extra}
      {faq && <Faq items={faq} />}
      <VsLinks except={path} />
      <Cta />
    </Page>
  );
}
const US: Record<string, string> = {
  price: '$39 once per event', app: 'No app or account for guests', guests: 'Unlimited', video: 'Yes, up to 3 minutes',
  quality: 'Original files', time: '365 days after the wedding or payment (whichever is later) + 30 days to download', planner: 'Free, plus budget, day plan and suppliers',
};

const planner = (path: string): { title: string; description: string; render: () => ReactNode } => {
  const c = PC.find(x => x.path === path)!;
  const { name } = c;
  return {
    title: `${name} Alternative: Toast Roll vs ${name} Compared`,
    description: `Toast Roll vs ${name}: free planning, plus supplier phone pages in their language, running late, music cues and must-take photos. Pay once, no ads.`,
    render: () => <Versus path={path} name={name} url={c.url} checked="November 3, 2026" intro={c.intro + alt(name)}
      rows={PROWS.map((k, i): Row => [k, PLAN[i], c.cells[i]])} fit={c.fit} them={c.them}
      afterFit={<p>Planning seating? Try the <Link to="/free-wedding-seating-chart">free wedding seating chart maker</Link>{path === '/vs/bridebook' && <>, or the UK <Link to="/wedding-seating-plan">wedding table plan template</Link></>}.</p>} />,
  };
};

// Per-page SEO extras. faq feeds both the visible <Faq> and the FAQPage JSON-LD, so they can't disagree.
// alt pairs a US page with its UK twin: prerender writes reciprocal hreflang, and the page shows <AltLink>.
export type QA = [q: string, a: string][];
export type PageDef = { title: string; description: string; render: () => ReactNode; faq?: QA; alt?: { hreflang: 'en-us' | 'en-gb'; path: string }; ld?: object[]; updated?: string };
export const Faq = ({ items }: { items: QA }) => (
  <>
    <h2>Questions</h2>
    <div className="faq">{items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
  </>
);
export const AltLink = ({ to, uk }: { to: string; uk: boolean }) => <p className="note">{uk ? 'In the UK? ' : 'In the US? '}<Link to={to}>{uk ? 'See the UK version' : 'See the US version'}</Link></p>;
// Old URL → new URL. Prerender writes a single-hop 301 for the path and its trailing-slash form.
export const MOVED: Record<string, string> = { '/vs/wedibox': '/compare/wedibox-alternative', '/vs/pov': '/compare/pov-alternative', '/vs/kululu': '/compare/kululu-alternative', '/vs/guestpix': '/compare/guestpix-alternative' };

// /wedding-photo-qr-code: setup steps feed both the page and its HowTo JSON-LD; the FAQ feeds both the page and FAQPage.
const QR_STEPS: [string, string][] = [
  ['Create your wedding', 'It’s free and takes your names and date. You get an admin code instead of a password.'],
  ['Open the photo album', 'Unlock Photos for $39 once, or the Full wedding for $79. You get a full refund any time before the first guest photo arrives.'],
  ['Print the table cards', 'Four cards to a page on A4 or Letter, each with your names, the QR code with your initials in the middle, and the short link. Slot them into table number holders or small frames.'],
  ['Test a printed card', 'Scan it with an iPhone and an Android phone and check that your page opens. There’s no need to upload a test photo.'],
  ['Tell guests once', 'Ask your MC to mention it after the speeches, and print the short link in the order of service or on the menu.'],
  ['Download everything', 'Download all saves every photo and video as ZIP files, one folder per guest.'],
];
const QR_FAQ: QA = [
  ['Do guests need an app to use the wedding QR code?', 'No. Scanning the code with the phone camera opens your upload page in the browser. Guests don’t install an app or make an account.'],
  ['Does it work on iPhone and Android?', 'Yes. The iPhone Camera app reads QR codes, and on Android guests can use the camera app or Google Lens. The upload page works in any modern phone browser, and anyone who can’t scan can type the short link printed under the code.'],
  ['Are the photos compressed?', 'No. You get the original files: up to 50 MB per photo and 3 minutes or 1 GB per video, with fair use of 100 GB per wedding.'],
  ['Who can see the photos?', 'You choose. With guest viewing on, anyone with your wedding’s code can see the album. Turn it off and only you can. You can also hide or delete any photo, and guest pages are kept out of search engines.'],
  ['What happens to the album after the wedding?', 'Guests can keep uploading until the album closes, 365 days after your wedding date or payment date, whichever is later. You then have 30 more days to download, and we email you 30, 7 and 3 days before it closes.'],
  ['Can guests upload videos?', 'Yes. Guests can upload videos up to 3 minutes or 1 GB each, at original quality, alongside their photos.'],
  ['Can we use one QR code for every table?', 'Yes. There’s one code per wedding, so the same card goes on every table, at the bar and on the welcome sign. Every upload lands in the same album.'],
  ['What if the venue’s signal is weak?', 'Guests need mobile data or Wi-Fi to upload, so if the signal is poor, ask the venue for a guest Wi-Fi password and print it near the code. If a guest closes the page or their phone locks mid-upload, the photos that were waiting carry on uploading when they open the page again, and anything that didn’t finish is marked so they can choose it again. Guests can also upload later from home with the short link.'],
  ['How much does a wedding photo QR code cost?', 'Planning is free. The guest photo album is $39 once per wedding, and the Full wedding with the day planner and supplier pages is $79 once. Guests never pay.'],
];

const GEN_FAQ: QA = [
  ['Is this wedding QR code generator free?', 'Yes. There’s no sign-up, no trial and no watermark. Make as many codes as you like and download them as PNG or SVG.'],
  ['Do the QR codes expire?', 'No. These are static codes: the link is stored in the pattern itself, so the code keeps working as long as the link does. There’s no subscription and nothing to renew.'],
  ['Can I change the link after printing?', 'Not with a static code. If the link might change, point the code at a page you control, such as your wedding website, and update that page instead.'],
  ['Will a logo or initials in the middle stop it scanning?', 'Not usually. When you add something to the middle, the generator switches to the highest error correction level, so the code still scans with part of it covered. Test a printed copy before you print the rest.'],
  ['What size should I print a wedding QR code?', 'A common rule of thumb is at least 2.5 cm (1 inch) wide for scanning at arm’s length, and bigger for a sign people read from a distance. Keep the white margin around the code.'],
];

const HT_FAQ: QA = [
  ['Is this wedding hashtag generator free?', 'Yes. There’s no sign-up and no limit. The ideas are made in your browser, so the names you type aren’t sent anywhere.'],
  ['How do we know if our wedding hashtag is taken?', 'Search for it on Instagram and TikTok. If other couples have used it, add your year, initials or surname, or pick another idea. Nobody owns a hashtag, so check again shortly before the wedding.'],
  ['Should our wedding hashtag use first names or our surname?', 'Either works. First names suit couples keeping their own surnames, and surname hashtags like #TheGarcias are easy for older guests to remember. Choose whichever is easier to spell.'],
  ['Where should we put our wedding hashtag?', 'On your wedding website, a welcome sign, a small card on each table or at the bar, and the menu or order of service. Ask your MC or DJ to mention it once.'],
  ['What should a wedding hashtag sign say?', 'One short line and the hashtag, such as “Share your photos with #TheGarciaWedding”. Make the hashtag the largest text, capitalize each word so it’s easy to read, and add your names or the date if there’s room.'],
  ['Will a wedding hashtag collect all our photos?', 'No. A hashtag only finds photos guests post publicly, at social-media quality. Private accounts and the photos people never post don’t show up. A QR photo album collects everything at original quality.'],
];

const TN_FAQ: QA = [
  ['Are these table number templates free?', 'Yes. Type your table numbers or names and your guests, choose a style and print as many as you like. There’s no sign-up and no watermark, and nothing you type leaves your browser.'],
  ['What size are the table numbers?', 'Each one is 7 × 5 inches (178 × 127 mm), printed two to a page on A4 or Letter. That size fits common 5 × 7 frames and table number stands. Print at 100%, not “fit to page”.'],
  ['How do the place cards fold?', 'Each place card prints as a tent, with the guest’s name on both halves. Cut along the dashed outline, fold along the dashed line in the middle, and the name reads from both sides of the table.'],
  ['What paper should we print on?', 'Thick card stands up best, but check that your printer can feed it. Matte card is easier to read under venue lights than glossy paper. Print one page on plain paper first to check the layout.'],
  ['Can we use names instead of numbers?', 'Yes. Type a name on each line, such as a place you’ve traveled together or a favorite song. Short names print largest, and longer names shrink to fit the card.'],
];

const WC_FAQ: QA = [
  ['When should we start planning a wedding?', 'About a year ahead is common, and it gives you the widest choice of venues and suppliers. Many weddings are planned in six months or less; you just decide faster and book the venue first.'],
  ['What should we do first after getting engaged?', 'Agree on a budget, write a rough guest list and choose a few possible dates. Those three decide which venues fit, and the venue decides almost everything else.'],
  ['When should we send wedding invitations?', 'About 8 to 12 weeks before the wedding, with an RSVP date a month or so before the day. For a destination wedding, send save the dates up to a year ahead.'],
  ['Are our ticks saved?', 'Yes, in this browser on this device. They aren’t sent anywhere, so if you switch phones or clear your browsing data, the ticks won’t follow you.'],
  ['Can we print the checklist?', 'Yes. Choose A4 or Letter and press Print. Every task prints with a box, and anything you’ve ticked shows a tick.'],
];

const BB = 'https://bridebook.com/uk/article/how-much-does-a-wedding-cost-the-uk-average';
const HI = 'https://www.theknotww.com/press-releases/the-average-cost-of-a-wedding-in-2026-around-21990-according-to-hitched';
const COST_FAQ: QA = [
  ['What is the average cost of a wedding in the UK in 2026?', 'Two large surveys put it at around £21,000: £20,604 in Bridebook’s 2026 UK Wedding Report and £21,990 in the Hitched Wedding Industry Report. Bridebook’s figure excludes the honeymoon and engagement ring.'],
  ['Why do Bridebook and Hitched give different figures?', 'They ask different people different questions. Bridebook surveyed about 7,000 newly married and planning couples; Hitched used data from 2,020 newlyweds. What each includes in the total also differs, so treat both as a range rather than one exact number.'],
  ['What is the biggest wedding cost?', 'The venue and the food. In Bridebook’s report the venue averages £6,040 before catering, and reception catering £5,406, with evening food another £2,002.'],
  ['How much does a wedding cost per guest in the UK?', 'Hitched puts the average spend per guest at £272, up from £261 the year before. Multiplying by your guest count is a quick way to sanity-check a budget.'],
  ['Where are weddings most expensive in the UK?', 'London, in both surveys: £26,986 on average in Bridebook’s report and £24,622 in Hitched’s.'],
];

// From the page's Apple Support citation (checked November 5, 2026); no new facts.
const ICLOUD_FAQ: QA = [
  ['How many people can be in one iCloud Shared Album?', 'An iCloud Shared Album can have up to 100 subscribers, and you can send at most 200 invites a day, according to Apple Support. At a wedding with more than 100 guests, not everyone can join.'],
  ['Can Android guests add photos to an iCloud Shared Album?', 'No. With Public Website turned on, Android guests can view the album in a browser, but only people invited with an Apple Account on an iPhone, iPad or Mac can add photos and videos.'],
  ['Does an iCloud Shared Album keep full-resolution photos?', 'Legacy Shared Albums shrink photos to 2048 pixels on the long edge and cap videos at 720p. Upgraded Shared Albums keep the original files, but uploads count against the album owner’s iCloud storage.'],
];

// SEO batch C: every answer restates facts already on the site (linked guides, comparison rows, QR_FAQ); no new claims.
const COLLECT_FAQ: QA = [
  ['What is the best way to collect wedding photos from guests?', 'A QR code on every table that opens an upload page in the phone’s browser. Guests don’t install an app or make an account, and you get the original files. Shared albums, hashtags and group chats each lose some photos along the way.'],
  ['Can guests upload wedding photos without an app?', 'Yes, with a QR code that opens a web upload page. Toast Roll, Wedibox, GuestPix, WedUploader and POV all work this way. WedShoots asks every guest to install its app.'],
  ['Will a shared Google Photos or iCloud album work for a wedding?', 'For a small group, yes. Adding photos to a Google Photos album asks guests to sign in with a Google Account. An iCloud Shared Album has a 100-subscriber cap, only Apple devices can add photos, and legacy shared albums keep reduced-resolution copies.'],
  ['How do we get the photos in original quality?', 'Use a method that uploads files rather than messages. Messaging apps compress photos and videos unless guests pick HD or send them as documents, and a hashtag only finds photos at social-media quality. A QR upload page keeps the original files.'],
  ['When should we ask guests for their photos?', 'Twice: on the night, with a QR card on every table and one mention from the MC after the speeches, and again the morning after, when guests look through what they took.'],
  ['How much does it cost to collect wedding photos from guests?', 'Shared albums and group chats are free. Toast Roll’s guest photo album is $39 once per wedding, with unlimited guests, and guests never pay.'],
];
const GROUP_FAQ: QA = [
  ['What is the easiest way to collect photos from a group?', 'One link that opens an upload page in the phone’s browser, with no app or account. Everyone uses the same link, so all the photos end up in one place at full quality.'],
  ['How do I collect photos from people who don’t have a Google or Apple account?', 'Use a method that needs no account: a Dropbox file request (Dropbox says anyone can send files to you, whether they have a Dropbox account or not) or a QR upload page. Adding to a Google Photos album asks people to sign in.'],
  ['Why are the photos from our group chat lower quality?', 'Chat apps may send smaller, compressed copies unless the sender picks a high-quality option. For the full-size files, ask people to upload them somewhere that keeps the originals.'],
  ['Can I use Toast Roll for a party or a trip, not a wedding?', 'Yes. It’s built for weddings, so the sign-up form and emails say wedding, but it works for any event dated up to two years ahead. People scan a QR code and upload in the browser, and it’s $39 once.'],
];
const HUB_FAQ: QA = [
  ['What is the cheapest wedding photo sharing app?', 'WedShoots is free, but every guest installs its app. Wedibox, GuestPix and Kululu have free plans with limits: Wedibox’s takes 50 uploads, GuestPix’s 50 photos, and Kululu’s keeps photos for 7 days. Paid plans start at $39: Kululu Plus caps uploads at 500, and Toast Roll has no upload cap.'],
  ['Do guests need an app to share wedding photos?', 'Not with most of them. Toast Roll, Wedibox, GuestPix, Kululu, POV and WedUploader work from a QR code or link in the phone browser. WedShoots asks every guest to install its app.'],
  ['Which wedding photo apps have a live slideshow?', 'Kululu on every plan, GuestPix on every paid plan, Wedibox on its $49 Wedding and $79 All-In-One plans, and WedUploader in its Premium package. Toast Roll includes one with the $39 album.'],
  ['How long can guests keep uploading?', 'It depends on the plan: Wedibox 3 to 12 months, GuestPix 3, 12 or 24 months, and Kululu 1 or 3 months on paid plans. Toast Roll takes uploads until 365 days after your wedding or payment, whichever is later.'],
];
const KG_FAQ: QA = [
  ['Is Kululu or GuestPix cheaper?', 'Kululu’s paid plans start lower: Plus is $39 and Pro $99, one-time. GuestPix’s paid plans are $49, $89 and $119, one-time. Kululu Plus caps uploads at 500.'],
  ['Which has the longer upload window, Kululu or GuestPix?', 'GuestPix: 3 months on Classic, 12 on Signature and 24 on the Signature Bundle. Kululu takes uploads for 1 month on Plus or 3 months on Pro.'],
  ['Do Kululu and GuestPix both have a live slideshow?', 'Yes. Kululu includes one on every plan and GuestPix on every paid plan.'],
  ['Do guests need an app for Kululu or GuestPix?', 'No. Both work from a QR code or link in the phone browser.'],
  ['What do the free plans include?', 'Kululu’s free plan takes 100 uploads with a 24-hour upload window and keeps them for 7 days. GuestPix’s free plan takes 50 photos with a 30-day upload window.'],
];

const ALT_COMMON = (name: string): [string, string][] => [
  [`Is Toast Roll a good ${name} alternative for a big wedding?`, 'Yes. Toast Roll has no guest limit and no upload cap, with fair use of 100 GB per wedding, for $39 once.'],
  ['Do guests need an app?', 'No. Guests scan the QR code on their table with the phone camera and upload in the browser. No app and no account.'],
  ['What does Toast Roll cost in total?', 'Planning is free. The guest photo album is $39 once, and the Full wedding with supplier pages is $79 once, or $40 to upgrade from Photos. There’s no subscription, and guests never pay.'],
  ['Can we try it before paying?', 'Yes. Creating your wedding is free, and the seating chart, budget and day plan work without paying. Scan the card on the sample album page to see exactly what guests get. You pay only when you open the album.'],
];
const WEDIBOX_FAQ: QA = [...ALT_COMMON('Wedibox'),
  ['How long can guests upload to Toast Roll?', 'Until the album closes, 365 days after your wedding date or payment date, whichever is later. Wedibox’s Wedding plan accepts uploads for 6 months.'],
  ['Does Toast Roll have an audio guestbook like Wedibox?', 'Yes, on the Full wedding ($79 once). Guests record a voice note of up to 60 seconds on the photo page, and only the couple hears it. Wedibox includes an audio guestbook in its $49 Wedding plan.']];
const POV_FAQ: QA = [...ALT_COMMON('POV'),
  ['Can guests upload videos?', 'Yes. Toast Roll takes videos up to 3 minutes (1 GB) each, at original quality.'],
  ['Can we keep the disposable-camera feel?', 'Toast Roll shows photos as they arrive rather than revealing them later. If the reveal is what you want, POV does that well, and you can use both at the same wedding.']];
const GUESTPIX_FAQ: QA = [...ALT_COMMON('GuestPix'),
  ['How long can guests upload to Toast Roll?', 'Until the album closes, 365 days after your wedding date or payment date, whichever is later. GuestPix’s Classic plan accepts uploads for 3 months, Signature for 12 and the Signature Bundle for 24.'],
  ['Does Toast Roll have a guestbook like GuestPix?', 'Not a separate one. Guests can upload video messages up to 3 minutes to your album, and on the Full wedding they can leave voice notes of up to 60 seconds. If a written or video guestbook matters most to you, GuestPix includes one on every paid plan.']];
const KULULU_FAQ: QA = [...ALT_COMMON('Kululu'),
  ['Does Toast Roll have a live slideshow like Kululu’s photo wall?', 'Yes. A live slideshow for a venue screen is included with the photo album, at no extra cost.'],
  ['Can we moderate photos?', 'You can hide any photo from guests or delete it, and turn guest viewing off entirely. There’s no approve-before-showing queue like Kululu Pro’s moderation.']];

// The free seating planner, shared by the US chart page and the UK plan page.
function SeatingPage({ eyebrow, h1, lead, paper, printTitle, alt, children }: { eyebrow: string; h1: string; lead: string; paper: 'A4' | 'letter'; printTitle: string; alt: ReactNode; children: ReactNode }) {
  return (
    <>
      <Nav />
      <main>
        <article className="screen prose flush intro">
          <span className="eyebrow">{eyebrow}</span>
          <h1 className="h-lg">{h1}</h1>
          <p className="lead">{lead}</p>
          {alt}
        </article>
        <section className="free-planner">
          {/* No planner in the prerender (Node has no document); the client uses createRoot, so there's nothing to hydrate. */}
          {typeof document === 'undefined' ? <div style={{ minHeight: 480 }} /> : <>
            {adminCode.get() && <p className="note">You already have an event. <Link to="/admin">Open your seat planner</Link></p>}
            <Planner local paper={paper} printTitle={printTitle} blanks />
            <div className="btns" style={{ alignItems: 'center' }}>
              <Link to="/new" className="btn">Save it to your event</Link>
              <span className="note">Free. Keeps your plan on every device and lets your partner edit it.</span>
            </div>
          </>}
        </section>
        <article className="screen prose flush">
          {children}
          <Cta text="Save it to your event" />
        </article>
      </main>
      <Footer />
    </>
  );
}
const SEAT_US_FAQ: QA = [
  ['When should we make our wedding seating chart?', 'Start a rough version once invitations are out, and finish it after final RSVPs, usually two to three weeks before the wedding. Your venue and caterer will want the final chart about a week before.'],
  ['How many guests should sit at each table?', 'It depends on your venue’s tables. Ask how many each one seats comfortably, then set that number in the planner. Full tables are marked, so you can’t overfill one by accident.'],
  ['Should our seating chart be alphabetical or by table?', 'By table works well for smaller weddings and is what your venue needs. For a big guest list, an alphabetical chart by last name with table numbers is quicker for guests to read. Many couples show guests the alphabetical version and give the venue the by-table printout.'],
  ['Do we need escort cards and place cards?', 'Escort cards tell each guest their table; place cards mark their exact seat. You need at least one way to show tables. Place cards matter most when meals were chosen in advance, so servers know who ordered what.'],
  ['What if someone RSVPs late or cancels?', 'Leave a seat or two free across the room for late replies. In the planner, move a guest to another table or back to the unseated list in a tap, then reprint the chart for the venue.'],
];
const SEAT_UK_FAQ: QA = [
  ['When should we do the table plan?', 'Once your RSVPs are in and you’ve given the caterer final numbers for the wedding breakfast. Venues usually ask for the final table plan a week or two before the day.'],
  ['What is the traditional top table order?', 'From the left as guests look at it: chief bridesmaid, groom’s father, bride’s mother, groom, bride, bride’s father, groom’s mother, best man. Many couples change it to suit their families.'],
  ['Do evening guests need to be on the table plan?', 'No. Evening guests arrive after the wedding breakfast, so they don’t need an assigned seat. Leave some spare chairs around the room for them.'],
  ['How many people should we put on each table?', 'Ask your venue how many each table seats comfortably, and set that number in the planner. Full tables are marked, so you can’t overfill one by mistake.'],
  ['Can we print a blank table plan template?', 'Yes. Add your tables and set the seats on each, then print on A4 before seating anyone. Every seat prints as a line to write a name on.'],
];

const RSVP_FAQ: QA = [
  ['Is the wedding RSVP really free?', 'Yes. RSVP invitations are part of the free planning tools on every wedding, with no card needed. Paid plans add the guest photo album and supplier pages; the RSVP works without them.'],
  ['Do guests need an app or an account?', 'No. Each household opens its own link in any phone or computer browser, answers yes or no for each person, and adds any food needs.'],
  ['Can we send the RSVP links ourselves?', 'Yes. Copy any household’s link into WhatsApp, a text message or your own email, or let Toast Roll email it for you. Both work the same way.'],
  ['Can guests bring a plus-one?', 'If you allow it for that household. The guest can then add their plus-one’s name, and they appear on your seating plan too.'],
  ['How do we get numbers for the caterer?', 'The invitations page counts everyone coming and everyone with food needs, and lists the food needs by name. You can download the list as a spreadsheet file.'],
];
const GUESTINFO_FAQ: QA = [
  ['Is the wedding guest information page free?', 'Yes. The guest page is part of the free planning tools on every wedding. You can publish it months before the wedding, without paying for the photo album.'],
  ['Do we need a wedding website as well?', 'Not for the practical details. The guest page covers what guests actually look up: the schedule, the venue with a map link, what to wear, where to stay and how to get there, plus links for your RSVP and honeymoon fund. If you want a long love story and a photo gallery, a full wedding website does that better.'],
  ['Can we add a gift registry?', 'There is one link button for a honeymoon fund or cash fund, which can point to any page that starts with https. There is no registry list built in, so put your registry’s own link there if you use one.'],
  ['What do guests see if we haven’t paid for the album?', 'They see the guest page as normal, with a line saying photos open on the day. If you add the album later, the same QR code starts taking photos too, so nothing needs reprinting.'],
  ['Can guests see our suppliers or budget?', 'No. The guest page is built field by field from what you choose: ticked schedule items, the venue, what to wear, stay and travel, and the two links. Suppliers, budget, seating, plan B notes and unticked schedule items never appear.'],
];
const POSES_FAQ: QA = [
  ['How do pose ideas reach the guests?', 'When the guest photo album is open, the upload page shows one pose idea at a time with an Another idea button. Guests see it before they upload and again on the thank-you screen, so a group that just uploaded gets a reason to take one more.'],
  ['Can we write our own pose ideas?', 'Yes, up to 5, each up to 100 characters. Inside jokes work best: a family saying, a nickname, a moment from your story. If you leave them empty, guests see five built-in ideas instead, and you can switch the card off.'],
  ['Do pose ideas cost extra?', 'No. They come with the guest photo album ($39 once, or $79 with the full wedding day). Everything on this page is free to read and use however you collect photos.'],
  ['What makes a good pose idea for guests?', 'Something a group can do in five seconds without moving furniture, that still works if one person is holding the phone at arm’s length. One clear instruction, a little silly, and no props you would need to hand out.'],
];
const VOICE_FAQ: QA = [
  ['How does an audio guestbook work without a phone?', 'Guests scan your table QR code and tap Record on their own phone. They can listen back, record again, then send. The note goes straight to you. There is no handset to rent, set up, charge or post back.'],
  ['How long can a voice note be?', 'Up to 60 seconds each, with a countdown and an automatic stop. On the day, the hint suggests 20 seconds, which is about right for a toast or a memory.'],
  ['Who can hear the voice notes?', 'Only the two of you. Voice notes never show in the guest album, on the slideshow or to suppliers.'],
  ['Which plan includes voice notes?', 'The Full wedding, $79 once. It also includes the guest photo album and private pages for each supplier. The $39 album on its own takes photos and videos, not voice notes.'],
  ['Can we download the voice notes?', 'Yes. Download one note at a time, or use Download all on the Photos screen, which includes every voice note with the photos and videos.'],
];
const BUDGET_FAQ: QA = [
  ['Is the wedding budget tracker free?', 'Yes, on every wedding, with no card. Both of you sign in to the same wedding and see the same numbers, so there is no spreadsheet to keep in sync.'],
  ['Can we use different currencies?', 'Yes. Each cost has its own currency, so a villa in euros and flights in pounds sit side by side. Totals show in the home currency you pick, converted at daily European Central Bank rates, marked as approximate with the date of the rate.'],
  ['Does it remind us when a payment is due?', 'Yes. Add a due date to a payment and Toast Roll emails you 7 days before it is due and again the day before. Tick it as paid and the reminders stop.'],
  ['Can we keep receipts and contracts with each cost?', 'Yes. Attach a photo or a PDF to any cost, up to 10 per cost and 10 MB each, so the deposit receipt is next to the deposit.'],
  ['What happens when we add a supplier?', 'If you give a supplier a price, a budget line appears for them in the Supplier category, linked to the supplier, so you never type the same cost twice.'],
];
const SHOTS_FAQ: QA = [
  ['How many shots should a wedding shot list have?', 'Fewer than you think: 10 to 20 must-haves is plenty, mainly family groups and personal details. They will capture the ceremony, the kiss and the first dance anyway, so the list is for what they can’t guess: which relatives, which heirloom, which friends.'],
  ['Is the shot list free?', 'Yes. The shot list and the must-play song list are part of the free planning tools. Sending them to your photographer and DJ on their own private pages, where they tick each item off on the day, comes with the Full wedding ($79 once).'],
  ['How does the photographer get the list?', 'On the Full wedding, each supplier has a private link with only their part of the day. Photographers and videographers see the shot list in order of the day, with the people in each photo, and tick each one as it is taken. You see the tick and the time.'],
  ['How do we tell the DJ which songs to play?', 'Add each must-play song to a moment of your day plan: the walk down the aisle, the cake, the first dance. Say when it starts and who gives the signal. The DJ or band sees the list on their page and ticks each song as it plays.'],
  ['Can we add a playlist?', 'Yes, one share link per day from Spotify, Apple Music or YouTube Music. The DJ gets an Open playlist button next to the must-play list.'],
];
const TL_US_FAQ: QA = [
  ['How far in advance should we make our wedding day timeline?', 'Start a draft two to three months before the wedding, once your main vendors are booked, and finish it about two weeks before. Send each vendor their part a week out.'],
  ['What time should the ceremony start?', 'Work back from dinner and from sunset. A 3pm or 4pm ceremony puts dinner at a normal time; for outdoor portraits in golden hour, end the ceremony 30 to 60 minutes before sunset.'],
  ['How long should a wedding reception be?', 'Four to five hours is common for a reception with dinner and dancing. Check your venue’s finish time and any noise curfew first.'],
  ['When should toasts happen?', 'Either right after the grand entrance, before dinner, or between courses. Both keep food from waiting in the kitchen while speeches run long.'],
  ['What if the wedding runs late?', 'Build in 10 to 15 minutes of slack before the ceremony and before dinner. In Toast Roll, one tap moves every later moment and updates each vendor’s page, while fixed times stay put.'],
];
const TL_UK_FAQ: QA = [
  ['What is an order of the day?', 'It’s the schedule for your wedding day, from guests arriving to the end of the night. It’s different from the order of service, which covers the ceremony itself.'],
  ['What order do the wedding speeches go in?', 'Traditionally the father of the bride, then the groom, then the best man. Many couples now add the maid of honour or the bride, and change the order to suit their families.'],
  ['What time do evening guests usually arrive?', 'Around 7:30pm is common, after the wedding breakfast and speeches, and in time for the cake cutting and first dance.'],
  ['How long should the drinks reception be?', 'About 1.5 to 2 hours. It covers group photos and your couple portraits, and it gives the venue time to set up for the wedding breakfast.'],
  ['Who needs a copy of the order of the day?', 'Your venue coordinator, caterer, photographer, band or DJ, and whoever is running the day for you, such as an usher or a friend. Give each of them the parts they need, plus their arrival time.'],
  ['Can we print the order of the day?', 'Yes. Choose a sample above and print it on A4. It has blank rows at the end for anything you want to add.'],
];

// /blog: posts answer a question and point to a tool. Newest first. Each post's own PageDef carries its BlogPosting ld via post().
type PostMeta = { path: string; h1: string; date: string; iso: string; summary: string };
// Markdown posts from content/blog/*.md (written by the weekly routine), merged with the JSX posts below.
const MD_RAW = import.meta.glob('/content/blog/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const MD_POSTS: { slug: string; head: PostHead; blocks: Block[] }[] = Object.entries(MD_RAW)
  .map(([file, raw]) => ({ slug: file.split('/').pop()!.replace(/\.md$/, ''), ...parsePost(raw, file) }));
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
export const POSTS: PostMeta[] = [
  ...MD_POSTS.map(({ slug, head }) => ({ path: `/blog/${slug}`, h1: head.h1, date: longDate(head.date), iso: head.date, summary: head.summary })),
  { path: '/blog/wedding-guest-book-alternatives', h1: 'Wedding guest book alternatives: 15 ideas', date: 'November 20, 2026', iso: '2026-11-20',
    summary: 'Fifteen guest book ideas, from instant photo books and signed prints to puzzles and wish jars, with what each takes to set up.' },
  { path: '/blog/best-free-wedding-qr-code-generators', h1: 'The best free wedding QR code generators, compared', date: 'November 20, 2026', iso: '2026-11-20',
    summary: 'Six free QR code generators, ours included, compared on sign-up, expiry, logos, colors and downloads, with what each one does best.' },
].sort((a, b) => b.iso.localeCompare(a.iso));
// The "## Blog" section of the built llms.txt (prerender appends it), so posts never need a hand edit there.
export const llmsBlog = () => `\n## Blog\n\n${POSTS.map(p => `- [${p.h1}](${SITE}${p.path}): ${p.summary}`).join('\n')}\n`;
// [name, what it is, what you need, effort]. No prices for other people's products: they vary too much to state.
const GB_IDEAS: [string, string, string, string][] = [
  ['Instant photo guest book', 'Guests take a photo of themselves with an instant camera, stick it in an album and write a line next to it. You end up with faces and words together, which is what most couples wish a guest book had.', 'An instant camera, plenty of film, an album with blank pages, photo corners or tape, and pens.', 'Medium. Film runs out fast at a busy wedding, so buy more than you think and ask someone to keep the table stocked.'],
  ['Signed print or photo mat', 'A large print, often an engagement photo, inside a wide mat or border that guests sign. Afterwards it goes straight into a frame.', 'The print, a wide mat or border, a frame for later, and fine-tip permanent pens.', 'Low. Order it a few weeks ahead so the printing and mat are ready.'],
  ['Drop box with wooden hearts', 'Guests write on small wooden hearts or tokens and drop them into a frame or box with a slot in the top. The filled frame becomes decoration at home.', 'The frame or box, enough tokens for every guest plus spares, and paint pens.', 'Low. Test the pens on a token first; some smudge on wood.'],
  ['Jigsaw puzzle guest book', 'Each guest signs a piece of a puzzle. Afterwards you put it together, and can glue and frame it.', 'A puzzle with roughly one piece per guest (custom photo puzzles are common), a tray, and pens.', 'Low on the day, a pleasant evening afterwards.'],
  ['Wish jar or advice cards', 'Small cards with a prompt, such as “Advice for the newlyweds” or “A wish for your first year”, that guests fill in and post into a jar or box.', 'Printed cards with one prompt each, a jar or box, pens and a sign.', 'Low. A good prompt gets better answers than a blank card.'],
  ['Letters for anniversaries', 'Guests write a note to be opened on a later anniversary: the first, fifth or tenth. Seal them in labeled envelopes and put them away.', 'Envelopes labeled with the years, writing cards, a box to keep them in, and a sign explaining the idea.', 'Low on the day; remember to open them on time.'],
  ['Wine bottles for milestones', 'Guests sign the labels of a few bottles, each marked for a milestone, like the first anniversary or the first home. You open each one when the day comes.', 'A few bottles that will keep, labels or tags, and paint pens that work on glass.', 'Low. Keep the bottles somewhere cool and dark afterwards.'],
  ['A signed globe or map', 'Guests sign where they traveled from, or where you met, honeymooned or plan to go. Good for weddings with guests from far away.', 'A globe or map with space to write, and fine paint pens.', 'Low. A light-colored globe shows signatures best.'],
  ['Signed record or album sleeve', 'Guests sign the sleeve of a record that matters to you, such as your first-dance song. It can be framed with the record.', 'The record, a record frame for later, and pens that work on the sleeve’s finish.', 'Low.'],
  ['Fingerprint tree', 'A print of a bare tree; guests add a fingerprint as a leaf and sign next to it. It fills up into a full tree by the end of the night.', 'The tree print, ink pads in one or two colors, wet wipes and fine pens.', 'Medium. Keep wipes on the table so nobody leaves inky prints elsewhere.'],
  ['Recipe cards', 'Guests write down a favorite recipe or a dish you should cook together. You end up with a small cookbook from the people you love.', 'Printed recipe cards, a box or ring binder, and pens. Some couples ask for recipes with the RSVP instead, so guests aren’t writing out ingredients at a party.', 'Low to medium.'],
  ['Stacking blocks', 'Guests sign wooden blocks from a stacking game, which you play with on anniversaries and game nights.', 'A set of wooden stacking blocks and fine permanent pens.', 'Low.'],
  ['Book of favorite books', 'Each guest brings or signs a book they love, writing a note inside the cover. You end up with a shelf of recommendations.', 'A note in the invitation if guests bring books, or a selection of books and pens on the day.', 'Low to medium, depending on who supplies the books.'],
  ['Signed tablecloth or quilt squares', 'Guests sign a plain tablecloth or fabric squares with fabric markers. Afterwards someone with a sewing machine can stitch the squares into a quilt, or embroider over the signatures.', 'A plain cloth or squares, fabric markers, and someone willing to sew afterwards.', 'Medium to high, mostly after the wedding.'],
  ['A photo album guests fill from their phones', 'Instead of signing, guests add the photos and videos they took during the day, and short video messages, to one shared album. It’s the one guest book that fills itself while people are busy enjoying the party. With Toast Roll, guests scan a QR code on their table and upload in the browser, with no app or account, and you get the original files.', 'A QR code on each table and a sign.', 'Low on the day: nothing to restock, and guests can keep adding photos for a year.'],
];
const GB_FAQ: QA = [
  ['Do we need a guest book at our wedding?', 'No. It’s a tradition, not a rule. Many couples skip it or pick one alternative they’ll actually keep, such as a signed print or a photo album guests add to.'],
  ['Where should the guest book table go?', 'Somewhere guests wait or pass naturally: by the drinks reception, near the bar or on the way into dinner. Avoid the exit, where people are in a hurry.'],
  ['How do we get guests to sign it?', 'Make it obvious and quick: a short sign that says exactly what to do, plenty of the right pens, and one mention from your MC after dinner.'],
  ['What can guests write if they don’t know what to say?', 'Give them a prompt, such as advice for your first year, a favorite memory with you, or a wish for your future. Prompts get more personal answers than a blank page.'],
  ['Can we combine a guest book with photos?', 'Yes. An instant photo guest book puts faces next to messages, and a shared photo album collects every photo and short video message guests take on their phones.'],
];
const postLd = (m: PostMeta) => [{ '@type': 'BlogPosting', headline: m.h1, datePublished: m.iso, dateModified: m.iso, url: `${SITE}${m.path}`, mainEntityOfPage: `${SITE}${m.path}`,
  author: { '@type': 'Organization', name: 'Toast Roll', url: SITE }, publisher: { '@type': 'Organization', name: 'Toast Roll', logo: { '@type': 'ImageObject', url: `${SITE}/icon-512.png` } } }];
const Post = ({ path, children }: { path: string; children: ReactNode }) => {
  const m = POSTS.find(p => p.path === path)!;
  return (
    <Page eyebrow="Blog" h1={m.h1}>
      <p className="note">Published {m.date} · Toast Roll</p>
      {children}
      <h2>More from the blog</h2>
      <ul className="posts">{POSTS.filter(p => p.path !== path).slice(0, 3).map(p => (
        <li key={p.path}><Link to={p.path}><b>{p.h1}</b></Link><span>{p.summary}</span></li>))}</ul>
      <p><Link to="/blog">All posts on the Toast Roll blog</Link></p>
    </Page>
  );
};

type Gen = { name: string; url: string; signup: string; expiry: string; colors: string; logo: string; frame: string; files: string; good: string; check: string };
// Each row from the tool's own page, checked November 20, 2026. "Not stated" = the page doesn't say.
const GENS: Gen[] = [
  { name: 'Toast Roll', url: '/tools/wedding-qr-code-generator', signup: 'No', expiry: 'Static, never expire', colors: 'Yes, plus 5 wedding presets', logo: 'Yes, free: initials, a heart or your logo', frame: 'Yes: names, caption and the link', files: 'PNG (2048 px), SVG, print 4 per page', good: 'Made for wedding stationery: a ready card with your names and a caption, and a warning when colors might not scan.', check: 'No PDF or EPS, no dynamic codes and no scan tracking.' },
  { name: 'QRCode Monkey', url: 'https://www.qrcode-monkey.com/', signup: 'Not mentioned', expiry: 'Static, “will work forever”', colors: 'Yes, including gradients', logo: 'Yes, free (PNG, JPG, GIF or SVG up to 2 MB)', frame: 'Not mentioned', files: 'PNG, SVG, PDF, EPS', good: 'The most download formats, gradients, and free commercial use.', check: 'PDF and EPS files are plain codes, without the design and logo.' },
  { name: 'Canva', url: 'https://www.canva.com/qr-code-generator/', signup: 'Not stated; it works inside a Canva design', expiry: 'Won’t expire; static or dynamic', colors: 'Yes: colors, corners and patterns', logo: 'Free, Pro and Education codes show a Canva logo by default; your own icon on Business or Enterprise', frame: 'Your whole Canva design', files: 'PNG, JPG, SVG, PDF', good: 'The code goes straight into the invitation or sign you’re already designing, and you can make dynamic codes.', check: 'Codes carry a Canva logo unless you’re on a Business or Enterprise plan.' },
  { name: 'Adobe Express', url: 'https://www.adobe.com/express/feature/image/qr-code-generator', signup: 'Not stated', expiry: '“Never expire”', colors: 'Yes', logo: 'Yes, in the center', frame: 'Yes, plus templates', files: 'PNG, JPEG, PDF', good: 'A library of designed templates and a custom frame.', check: 'SVG isn’t listed for QR codes.' },
  { name: 'QRCodeChimp', url: 'https://www.qrcodechimp.com/', signup: 'Not for static codes; yes to save or for dynamic', expiry: 'Not stated for static; 10 dynamic codes free', colors: 'Yes', logo: 'Yes', frame: 'Yes, call-to-action stickers', files: 'SVG, EPS, PNG (256 to 4096 px)', good: 'Up to 10 free dynamic codes, so you can change the link after printing.', check: 'Dynamic codes depend on its server and your account, so read the plan terms.' },
  { name: 'QR Code Generator (Bitly)', url: 'https://www.qr-code-generator.com/', signup: 'Only to download PNG, SVG or EPS', expiry: 'Static, “will never expire”', colors: 'Yes, with frames', logo: 'Needs a PRO account', frame: 'Yes', files: 'JPG free; PNG, SVG, EPS with an account', good: 'Editable, trackable dynamic codes if you pay, and a 14-day trial of everything.', check: 'Static codes are free, but the logo, PNG and SVG need an account. The page doesn’t say what happens to trial codes afterwards.' },
];
const BEST_FAQ: QA = [
  ['What is the best free QR code generator for a wedding?', 'It depends on where the code goes. For a ready-made card with your names, use a wedding-specific generator like ours. For a code inside a Canva invitation, use Canva’s. For PDF or EPS files for a printer, QRCode Monkey offers both.'],
  ['Do free QR codes expire?', 'Static codes don’t: the link is stored in the pattern itself. Dynamic codes point at the generator’s own server first, so they keep working only as long as that service and your account do. Read the terms before printing a dynamic code.'],
  ['Is it safe to put a logo in the middle of a QR code?', 'Usually, yes. QR codes have error correction, so part of the code can be covered and still scan. Keep the logo small and test a printed copy with an iPhone and an Android phone before printing the rest.'],
  ['Which file format should we send to our stationer?', 'Ask them. Most printers are happy with a large PNG; designers and print shops often prefer a vector file such as SVG, PDF or EPS, which stays sharp at any size.'],
  ['Can we change the link after the invitations are printed?', 'Not with a static code. Either make a dynamic code and keep that account going, or point a static code at a page you control, such as your wedding website, and update that page.'],
];

// UK speech guides: one layout, content in speeches.ts.
function SpeechGuide({ s }: { s: Speech }) {
  return (
    <Page eyebrow="Speech guide" h1={s.h1}>
      <p className="lead">{s.lead}</p>
      {s.intro.map(p => <p key={p}>{p}</p>)}
      <h2>A structure that works</h2>
      <div className="tbl-wrap"><table className="cmp">
        <thead><tr><th>Part</th><th>Time</th><th>What to say</th></tr></thead>
        <tbody>{s.structure.map(([part, mins, what]) => <tr key={part}><th scope="row">{part}</th><td className="nw">{mins}</td><td>{what}</td></tr>)}</tbody>
      </table></div>
      <p className="note">Aim for five to seven minutes in total. At a common speaking pace of about 130 words a minute, that’s roughly 650 to 900 words.</p>
      <h2>{s.path === '/guides/groom-speech' ? 'Groom speech writer' : 'Speech writer'}: fill in the blanks</h2>
      <p>Fill in each box and your speech writes itself below. Then rewrite any line that doesn’t sound like you. It’s a starting point, not a script.</p>
      <SpeechWriter slug={s.path.split('/').pop()!} template={s.template} />
      <h2>How to write it, step by step</h2>
      <ol>{STEPS.map(m => <li key={m}>{m}</li>)}</ol>
      <h2>Who to thank</h2>
      <ul>{s.thank.map(([who, why]) => <li key={who}><b>{who}:</b> {why}</li>)}</ul>
      {s.sections.map(([h, ps]) => <div key={h}><h2>{h}</h2>{ps.map(p => <p key={p}>{p}</p>)}</div>)}
      <h2>Common mistakes</h2>
      <ul>{s.mistakes.map(m => <li key={m}>{m}</li>)}</ul>
      <h2>Delivering it on the day</h2>
      <ul>{DELIVERY.map(m => <li key={m}>{m}</li>)}</ul>
      <p>Not sure when the speeches happen? See the <Link to="/wedding-order-of-the-day">wedding order of the day</Link>, with sample timings for a civil and a church wedding.</p>
      <Faq items={s.faq} />
      <h2>The other speeches</h2>
      <ul>{SPEECHES.filter(x => x.path !== s.path).map(x => <li key={x.path}><Link to={x.path}>{x.h1.split(':')[0]}</Link></li>)}</ul>
      <p>Want the speeches on video? Guests can upload clips, up to 3 minutes each, to your <Link to="/wedding-photo-qr-code">wedding photo album</Link> by scanning a QR code on their table.</p>
      <Cta text="Create your wedding, free" />
    </Page>
  );
}
const speechPages = Object.fromEntries(SPEECHES.map(s => [s.path, { title: s.title, description: s.description, faq: s.faq, updated: '2026-12-22', render: () => <SpeechGuide s={s} /> } satisfies PageDef]));

export const PAGES: Record<string, PageDef> = {
  ...speechPages,
  '/tools/wedding-qr-code-generator': {
    title: 'Free Wedding QR Code Generator (Custom Colors) · Toast Roll',
    description: 'Free wedding QR code generator: custom colors, dot styles, initials or your logo in the middle. Download a PNG or SVG, or print 4 per page. No sign-up.',
    faq: GEN_FAQ,
    ld: [{ '@type': 'WebApplication', name: 'Wedding QR code generator', url: `${SITE}/tools/wedding-qr-code-generator`, applicationCategory: 'DesignApplication', operatingSystem: 'Web', browserRequirements: 'Requires JavaScript',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } }],
    render: () => (
      <>
        <Nav />
        <main>
          <article className="screen prose flush intro">
            <span className="eyebrow">Free tool</span>
            <h1 className="h-lg">Free wedding QR code generator</h1>
            <p className="lead">Make a QR code for your wedding website, RSVP form or playlist. Pick the colors and dot style, put your initials or a logo in the middle, add your names, and download it. No sign-up.</p>
          </article>
          <section className="free-planner">
            {/* Client-only tool, like the seating planner: the prerender keeps its space so nothing jumps. */}
            {typeof document === 'undefined' ? <div style={{ minHeight: 640 }} /> : <QrTool />}
          </section>
          <article className="screen prose flush">
            <h2>What to put a QR code on at a wedding</h2>
            <ul>
              <li><b>Save the dates and invitations:</b> a code for your wedding website, so guests find the date, venue, travel and hotel details without typing a long address.</li>
              <li><b>The RSVP card:</b> a code straight to your RSVP form saves postage and chasing.</li>
              <li><b>Welcome and seating signs:</b> the day’s schedule, a map of the venue or the menu.</li>
              <li><b>Tables:</b> a song request form, the playlist, or a photo album guests can add to.</li>
              <li><b>Thank-you cards:</b> a link to the photos or the video once they’re ready.</li>
            </ul>
            <h2>How to make your wedding QR code</h2>
            <ol>
              <li><b>Paste your link.</b> Any web address works: a wedding website, a Google or Typeform RSVP, a Spotify playlist, a registry. If you leave out https://, it’s added for you.</li>
              <li><b>Choose colors.</b> Start from a preset or pick your own. Keep the dots darker than the background; the generator warns you if a combination might not scan.</li>
              <li><b>Pick a dot and corner style.</b> Square looks classic, dots and rounded look softer. All of them scan the same.</li>
              <li><b>Add something to the middle,</b> if you like: your initials, a heart, or your own logo or monogram. The code switches to its strongest error correction so it still reads.</li>
              <li><b>Put it on a card.</b> Add your names above and a caption below, such as “Scan to RSVP”. The link is printed underneath for anyone who can’t scan.</li>
              <li><b>Download or print.</b> PNG (2048 pixels) for invitations and printing services, SVG for designers and Canva, or print four to a page on A4 or Letter.</li>
            </ol>
            <h2>Size and printing tips</h2>
            <ul>
              <li>A common rule of thumb is at least 2.5 cm (1 inch) wide for something held in the hand, like an invitation or a table card. Signs read from a few steps away need to be much bigger.</li>
              <li>Keep the white margin around the code. Phones use it to find the edges, which is why every download includes one.</li>
              <li>Dark on light scans best. Light dots on a dark background, or pale colors close together, fail on some phones.</li>
              <li>Matte paper avoids glare from venue lights and candles.</li>
              <li>The SVG stays sharp at any size. Use it when a designer or print shop asks for a vector file.</li>
            </ul>
            <h2>Test before you print the lot</h2>
            <p>Print one copy at the real size. Scan it with an iPhone camera and an Android phone (the camera app or Google Lens), in normal room light, from the distance guests will use. Check that the right page opens. Then print the rest. This matters most with a logo in the middle, custom colors, or a long link.</p>
            <h2>Static vs “dynamic” QR codes</h2>
            <p>The codes made here are static: your link is stored in the pattern itself. They work forever, there’s nothing to log in to, and no company sits between your guests and your page. Some generators sell “dynamic” codes, which point at their own server first so you can change the destination later. Those usually need a subscription, and if it lapses, the printed code can stop working. For a wedding, the simplest fix is a static code that points at a page you control, like your wedding website, which you can update any time.</p>
            <h2>Keep the link short</h2>
            <p>The longer the link, the more dots the code needs, and a dense code is harder to scan from a distance. Long form links with tracking parameters are the usual culprit. If the generator tells you the link is long, use the shortest version of the address that still works, or a link shortener you trust.</p>
            <h2>Want every guest’s photos too?</h2>
            <p>A QR code on each table can also collect the photos guests take. Toast Roll gives you printed table cards with a code that opens an upload page: no app, original files, everything in one album. <Link to="/wedding-photo-qr-code">How the wedding photo QR code works</Link>. It’s $39 once.</p>
            <Faq items={GEN_FAQ} />
            <p>Printing table numbers too? Try the free <Link to="/wedding-table-number-template">table number and place card templates</Link>.</p>
            <p>Comparing tools? See <Link to="/blog/best-free-wedding-qr-code-generators">the best free wedding QR code generators, compared</Link>, ours included.</p>
            <p>More free tools: <Link to="/tools/wedding-hashtag-generator">wedding hashtag generator</Link> · <Link to="/free-wedding-seating-chart">free wedding seating chart maker</Link> · <Link to="/wedding-day-timeline-template">wedding day timeline template</Link></p>
            <Cta text="Create your wedding, free" />
          </article>
        </main>
        <Footer />
      </>
    ),
  },
  '/tools/wedding-hashtag-generator': {
    title: 'Free Wedding Hashtag Generator & Creator · Toast Roll',
    description: 'Free wedding hashtag generator: enter both names for simple, punny and last-name ideas in seconds. Copy one, check it on Instagram, then print your sign.',
    faq: HT_FAQ,
    updated: '2026-11-20',
    ld: [{ '@type': 'WebApplication', name: 'Wedding hashtag generator', url: `${SITE}/tools/wedding-hashtag-generator`, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Web', browserRequirements: 'Requires JavaScript',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } }],
    render: () => (
      <>
        <Nav />
        <main>
          <article className="screen prose flush intro">
            <span className="eyebrow">Free tool</span>
            <h1 className="h-lg">Wedding hashtag generator</h1>
            <p className="lead">Type both first names, and your shared surname if you have one, to get dozens of wedding hashtag ideas: simple, punny and short. Tap any idea to copy it, then check it on Instagram before you print it. No sign-up.</p>
          </article>
          <section className="free-planner"><HashtagTool /></section>
          <article className="screen prose flush">
            <h2>How to choose your wedding hashtag</h2>
            <p>A good wedding hashtag is one your guests can remember after one glance at a sign, and type on a phone without checking the spelling. Run your favorites through these checks:</p>
            <ul>
              <li><b>Say it out loud.</b> If you have to spell it for someone, it’s too hard. Names with unusual spellings are fine, but don’t add a pun on top of one.</li>
              <li><b>Keep it short.</b> Under 20 characters is easy to type. Long phrases get mistyped, and every typo is a photo you won’t find.</li>
              <li><b>Read it in lowercase.</b> Hashtags are often typed all in lowercase, and words can run together into something you didn’t mean. Check where one word ends and the next begins.</li>
              <li><b>Capitalize each word when you print it.</b> #TheGarciaWedding is easier to read than #thegarciawedding, and screen readers read it as separate words. Search treats both the same, so guests can type it either way.</li>
              <li><b>Watch for look-alike letters.</b> A capital I and a lowercase l look the same in many fonts, and so do 0 and O. If your hashtag has them, print it in a font that tells them apart.</li>
              <li><b>Make it yours.</b> Generic tags like #WeddingDay already have millions of posts, so your photos would be lost among strangers’. Your names, surname or year make it unique.</li>
            </ul>
            <h2>Check it before you print it</h2>
            <p>Nobody owns a hashtag, so anyone can use the one you pick. Before it goes on your signs, search for it on Instagram and TikTok. If you find posts from another couple, add the year, your initials or your surname, or pick another idea from the list. The generator never claims a hashtag is free: it can’t see who has posted what, and Instagram may ask you to sign in before it shows results.</p>
            <p>Check it again a week or two before the wedding. Hashtags with a year in them, like #GarciaWedding2026, are the most likely to stay yours.</p>
            <h2>The kinds of wedding hashtag</h2>
            <ul>
              <li><b>Names:</b> #AnaAndSam, #AnaWedsSam. Clear and easy to type, the safest choice if your names aren’t common.</li>
              <li><b>Surname:</b> #TheGarcias, #MeetTheGarcias, #TheGarciaWedding. Good when you’ll share a surname after the wedding, and easy for older guests to remember.</li>
              <li><b>Punny:</b> #ToastToTheGarcias, #AllYouNeedIsStone, #SimplyStone. Fun when the pun works with your name. The generator only suggests a pun when your surname fits it, for example one-syllable names for #AllYouNeedIs.</li>
              <li><b>Short:</b> #AS26, #AS4ever. Quick to type, but short tags are the most likely to be in use already, so check them first.</li>
            </ul>
            <p>Many couples pick one main hashtag for the signs and keep a second as a backup. Print only one, though: two hashtags split your photos in two.</p>
            <h2>Where to put your wedding hashtag</h2>
            <ul>
              <li><b>Your wedding website:</b> guests can start using it for the engagement party or bachelor and bachelorette weekends.</li>
              <li><b>A welcome sign</b> at the entrance and a small card on each table or at the bar.</li>
              <li><b>The order of service or the menu,</b> next to your names.</li>
              <li><b>The photo booth,</b> if you have one, so the printed strips and the posts match.</li>
              <li><b>Your MC or DJ:</b> one mention after dinner is plenty.</li>
            </ul>
            <h2>Wedding hashtag signs</h2>
            <p>A sign is how most guests learn your hashtag, so it needs to be readable from a few steps away. Copy an idea above and press <b>Print a sign</b> for a simple page with your hashtag in large type, or use these tips for your own design.</p>
            <ul>
              <li><b>What to write:</b> keep it to one line and the hashtag. “Share your photos with #TheGarciaWedding”, “Caught a great moment? Tag it #AnaAndSam26” or “Help us remember today: #ToastToTheGarcias”.</li>
              <li><b>Where:</b> one large sign at the entrance or by the guest book, one at the bar, and a small card on each table.</li>
              <li><b>What size:</b> A5 (about 5 × 7 inches) in a frame on each table, and A4 or Letter or larger at the entrance and the bar.</li>
              <li><b>How to print it:</b> capitalize each word, use a plain font where a capital I and a lowercase l look different, and make the hashtag the biggest thing on the sign.</li>
            </ul>
            <h2>After the wedding</h2>
            <p>Search your hashtag in the days after the wedding, when most guests post, and again a week or two later. On Instagram you can save posts you love to a collection so they’re easy to find. A screenshot or a saved post is lower quality than the photo on the guest’s phone, so if you want to print one, ask the guest to send you the original file.</p>
            <h2>A hashtag only finds public posts</h2>
            <p>A hashtag finds the photos guests choose to post publicly, usually a few of the best ones, shared at social-media quality. Photos from private accounts don’t show up in hashtag searches, and the many shots guests take but never post stay on their phones. Some guests don’t use Instagram at all.</p>
            <p>To get everything, put a QR code on each table that opens an upload page: guests add their photos and videos at original quality, with no app and no account, and you get them all in one album. See how a <Link to="/wedding-photo-qr-code">wedding photo QR code for guests</Link> works, or see <Link to="/how-to-collect-wedding-photos-from-guests">every way to collect wedding photos from guests</Link>. Many couples use both: the hashtag for the posts, and the QR code for every photo.</p>
            <Faq items={HT_FAQ} />
            <p>More free tools: <Link to="/tools/wedding-qr-code-generator">wedding QR code generator</Link> · <Link to="/free-wedding-seating-chart">seating chart maker</Link> · <Link to="/wedding-day-timeline-template">wedding day timeline template</Link></p>
            <Cta text="Create your wedding, free" />
          </article>
        </main>
        <Footer />
      </>
    ),
  },
  '/blog': {
    title: 'Toast Roll Blog: Wedding Photo and Planning Ideas',
    description: 'Wedding photo and planning ideas from Toast Roll: honest comparisons, guest book alternatives and practical guides for couples planning their wedding.',
    updated: '2026-11-20',
    render: () => (
      <Page eyebrow="Blog" h1="Wedding photo and planning ideas">
        <p className="lead">Honest comparisons and practical ideas for couples planning a wedding, from the people who make Toast Roll. When we compare tools, ours included, every fact links to its source and the date we checked it.</p>
        <ul className="posts">{POSTS.map(p => (
          <li key={p.path}><span className="note">{p.date}</span><Link to={p.path}><b>{p.h1}</b></Link><span>{p.summary}</span></li>))}</ul>
        <h2>Guides and free tools</h2>
        <p><Link to="/wedding-photo-qr-code">Wedding photo QR code guide</Link> · <Link to="/how-to-collect-wedding-photos-from-guests">How to collect wedding photos from guests</Link> · <Link to="/tools/wedding-qr-code-generator">Wedding QR code generator</Link> · <Link to="/tools/wedding-hashtag-generator">Wedding hashtag generator</Link> · <Link to="/free-wedding-seating-chart">Seating chart maker</Link> · <Link to="/wedding-day-timeline-template">Wedding day timeline</Link> · <Link to="/guides/wedding-checklist">Wedding checklist</Link> · <Link to="/guides/average-wedding-cost-uk">Average wedding cost (UK)</Link></p>
        <Cta text="Create your wedding, free" />
      </Page>
    ),
  },
  '/blog/best-free-wedding-qr-code-generators': {
    title: 'Best Free Wedding QR Code Generators, Compared (2026)',
    description: 'We compared free wedding QR code generators on sign-up, expiry, logos, colors and downloads, our own included. What each does well and what to check first.',
    faq: BEST_FAQ,
    updated: '2026-11-20',
    ld: postLd(POSTS.find(p => p.path === '/blog/best-free-wedding-qr-code-generators')!),
    render: () => (
      <Post path="/blog/best-free-wedding-qr-code-generators">
        <p className="lead">We make one of the tools on this list, the free <Link to="/tools/wedding-qr-code-generator">wedding QR code generator</Link>, so read this knowing that. We compared it with five popular free generators on the things that matter for wedding stationery: whether you need an account, whether the code expires, colors, a logo in the middle, a frame, and the files you can download. Where another tool does something better, we say so.</p>
        <p>Every fact below comes from each tool’s own page, checked on November 20, 2026, and links to it. Where a page doesn’t say, we write “Not stated” rather than guess. Free plans change often, so check the page before you rely on a detail.</p>
        <h2>The short answer</h2>
        <ul>
          <li><b>A ready-made wedding card with your names on it:</b> <Link to="/tools/wedding-qr-code-generator">Toast Roll</Link>.</li>
          <li><b>A code inside an invitation you’re designing in Canva:</b> <a href="https://www.canva.com/qr-code-generator/" rel="nofollow noopener">Canva</a>, if you don’t mind its logo on the code.</li>
          <li><b>PDF or EPS files for a print shop:</b> <a href="https://www.qrcode-monkey.com/" rel="nofollow noopener">QRCode Monkey</a>.</li>
          <li><b>A link you can change after printing:</b> a dynamic code from <a href="https://www.qrcodechimp.com/" rel="nofollow noopener">QRCodeChimp</a> (10 free) or Canva, or a static code that points at your own wedding website.</li>
        </ul>
        <h2>Side by side</h2>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th>Tool</th><th>Sign-up</th><th>Expiry</th><th>Logo in the middle</th><th>Frame or text</th><th>Downloads</th></tr></thead>
          <tbody>{GENS.map(g => <tr key={g.name}><th scope="row">{g.url.startsWith('/') ? <Link to={g.url}>{g.name}</Link> : <a href={g.url} rel="nofollow noopener">{g.name}</a>}</th><td>{g.signup}</td><td>{g.expiry}</td><td>{g.logo}</td><td>{g.frame}</td><td>{g.files}</td></tr>)}</tbody>
        </table></div>
        <p className="note">Checked November 20, 2026, on each tool’s own page (linked). All six let you choose colors. None of the pages mention a watermark, apart from Canva’s default logo. Tell us at {SUPPORT} if something has changed.</p>
        <h2>What to check before you choose</h2>
        <h3>Static or dynamic</h3>
        <p>A static code stores your link in the pattern itself. It works as long as the link does, and no company sits in between. A dynamic code points at the generator’s server, which forwards guests to your link. That lets you change the link after printing and count scans, but the code depends on that service and, often, on your account or subscription. For a wedding, a static code pointing at a page you control, like your wedding website, gives you both: it never expires, and you can update the page any time.</p>
        <h3>What “free” covers</h3>
        <p>Several generators are free to make a code but ask for an account, or a paid plan, for the parts you’d want for a wedding: a logo, a PNG or SVG file, or a code without their branding. Read the small print before designing, not after.</p>
        <h3>The file your printer needs</h3>
        <p>A large PNG is fine for most printing. Stationers and designers often ask for a vector file (SVG, PDF or EPS), which stays sharp at any size. If your invitation is being designed for you, ask which format they want first.</p>
        <h3>Branding on the code</h3>
        <p>A tool’s logo in the middle of your code may not matter on a sign at the bar, but it will look odd on a letterpress invitation. Check what goes in the middle by default.</p>
        <h2>The six generators</h2>
        {GENS.map(g => <div key={g.name}>
          <h3>{g.name}</h3>
          <p><b>Good at:</b> {g.good} <b>Check:</b> {g.check}</p>
        </div>)}
        <h2>How we compared them</h2>
        <p>We read each tool’s own product page on November 20, 2026, and took only what it says. We didn’t sign up for paid plans, and we didn’t test how well each tool’s codes scan, which depends far more on size, contrast and printing than on the generator. That also means some details are missing where a page doesn’t say: if you need one, check it before you design around it.</p>
        <h2>Where couples use QR codes at a wedding</h2>
        <ul>
          <li><b>Save the dates and invitations:</b> a code for the wedding website, with travel and hotel details.</li>
          <li><b>RSVP cards:</b> a code straight to the RSVP form, which saves postage and chasing.</li>
          <li><b>Welcome signs and menus:</b> the schedule, a map of the venue or the playlist.</li>
          <li><b>Tables:</b> a song request form, or an album where guests add their photos.</li>
          <li><b>Thank-you cards:</b> a link to the photos or the video once they’re ready.</li>
        </ul>
        <h2>Wedding QR code tips, whichever tool you use</h2>
        <ul>
          <li>Print it at least 2.5 cm (1 inch) wide for anything held in the hand, and much bigger on signs.</li>
          <li>Keep dark dots on a light background, and keep the white margin around the code.</li>
          <li>Use the shortest link you can; long links make dense codes that are harder to scan.</li>
          <li>Print one copy at the real size and scan it with an iPhone and an Android phone before printing the rest.</li>
          <li>Print the link under the code for anyone whose camera won’t scan.</li>
        </ul>
        <h2>A QR code for the photos, too</h2>
        <p>The generators above make a code for any link: your website, RSVP form or playlist. If you want a code that collects the photos guests take, you need somewhere for them to go. Toast Roll’s table cards open an upload page with no app or account, and everything lands in one album at original quality, for $39 once. See how a <Link to="/wedding-photo-qr-code">wedding photo QR code for guests</Link> works, or pick a hashtag for the posts with the <Link to="/tools/wedding-hashtag-generator">wedding hashtag generator</Link>.</p>
        <Faq items={BEST_FAQ} />
        <Cta text="Make your QR code, free" to="/tools/wedding-qr-code-generator" />
      </Post>
    ),
  },
  '/wedding-table-number-template': {
    title: 'Wedding Table Number & Place Card Templates · Toast Roll',
    description: 'Free printable wedding table number and place card templates: type your table names and guests, pick a style, print on A4 or Letter. No sign-up needed.',
    faq: TN_FAQ,
    updated: '2026-11-20',
    render: () => (
      <>
        <Nav />
        <main>
          <article className="screen prose flush intro">
            <span className="eyebrow">Free template</span>
            <h1 className="h-lg">Free wedding table number and place card templates</h1>
            <p className="lead">Type your table numbers or names, add your guests for the place cards, and pick one of three styles: Classic, Modern or Botanical. Then print on A4 or Letter card at home. No sign-up, no watermark.</p>
          </article>
          <section className="free-planner">
            {/* Client-only: the printout is portalled to <body>. The prerender keeps its space so nothing jumps. */}
            {typeof document === 'undefined' ? <div style={{ minHeight: 620 }} /> : <CardTool />}
          </section>
          <article className="screen prose flush">
            <h2>What goes on a wedding table number</h2>
            <p>Keep it simple: guests read a table number from across the room while holding a drink, so the number or name should fill most of the card. A small word above it (“Table”) and a line of small print at the bottom, such as your names and the date, are plenty. Leave anything else, like the menu or a QR code, for separate cards.</p>
            <ul>
              <li><b>Numbers</b> are the quickest to find, and the order makes sense to staff serving the meal.</li>
              <li><b>Names</b> make the cards part of the decoration, but put the table number in the seating chart as well, or tell the venue which name is which table.</li>
              <li><b>The top table</b> often has no number at all. Type “Top table” or the couple’s names on its own line.</li>
            </ul>
            <h2>Table name ideas</h2>
            <p>If you’d rather name your tables, pick a theme with enough items for every table, and keep each name short enough to read at a glance:</p>
            <ul>
              <li>Places you’ve been together, or where each of you grew up.</li>
              <li>Songs that matter to you, or the albums you played on your first road trip.</li>
              <li>Flowers or herbs from your bouquet and centerpieces.</li>
              <li>Streets you’ve lived on, or the cafés where you had early dates.</li>
              <li>Wine regions or grape varieties, if wine is your thing.</li>
            </ul>
            <p>Avoid ranking themes, like favorite people, where a guest might wonder why they’re at table 9.</p>
            <h2>Choosing a style</h2>
            <p>Match the cards to your invitations. <b>Classic</b> uses a serif number inside a double frame and suits formal invitations and traditional venues. <b>Modern</b> sets the number in bold monospaced type over a heavy rule, for minimal, black-and-white stationery. <b>Botanical</b> adds a thin hand-drawn vine in sage green, which suits garden, barn and outdoor weddings. All three print well in black on white or cream card, and the sage vine also looks good on kraft paper.</p>
            <h2>Sizes</h2>
            <p>Table numbers print at 7 × 5 inches (178 × 127 mm), two to a page, which fits common 5 × 7 frames and wire table number stands. Place cards print six to a page; each folds into a tent about 9 cm (3.5 inches) wide, with the name on both sides so guests across the table can read it too.</p>
            <h2>How to print and fold</h2>
            <ol>
              <li><b>Print one test page on plain paper</b> and check the names and spelling with your partner.</li>
              <li><b>Set the print size to 100%</b> (sometimes called “actual size”), not “fit to page”, so the cards come out at the real size.</li>
              <li><b>Print on card.</b> Thick, matte card stands up best and reads well under venue lights. Check your printer can feed it, or take the file to a print shop as a PDF (choose “Save as PDF” in the print dialog).</li>
              <li><b>Cut along the dashed outline</b> with a ruler and a craft knife, or a paper trimmer for straight edges.</li>
              <li><b>Fold place cards along the middle line.</b> Score it first with the back of a knife against a ruler for a crisp fold.</li>
            </ol>
            <h2>Place cards or escort cards?</h2>
            <p>Place cards sit on the table and mark each guest’s seat. Escort cards, or a seating chart at the entrance, tell guests which table to go to. You need at least one way to show tables. Place cards matter most when guests chose their meals in advance, so the staff know who ordered what. Plan who sits where first with the free <Link to="/free-wedding-seating-chart">wedding seating chart maker</Link>, or the UK <Link to="/wedding-seating-plan">wedding table plan template</Link>, then type the names here.</p>
            <h2>Add a photo QR code to each table</h2>
            <p>Many couples add a small card next to the table number with a QR code guests scan to share their photos. Toast Roll prints those cards for you, four to a page, with your names, the code and a short link, and every photo lands in one album with no app for guests. <Link to="/wedding-photo-qr-code">See how the wedding photo QR code works</Link>, or make a code for any other link with the <Link to="/tools/wedding-qr-code-generator">free wedding QR code generator</Link>.</p>
            <Faq items={TN_FAQ} />
            <p>More free tools: <Link to="/tools/wedding-hashtag-generator">wedding hashtag generator</Link> · <Link to="/wedding-day-timeline-template">wedding day timeline template</Link> · <Link to="/wedding-order-of-the-day">order of the day (UK)</Link></p>
            <Cta text="Create your wedding, free" />
          </article>
        </main>
        <Footer />
      </>
    ),
  },
  '/blog/wedding-guest-book-alternatives': {
    title: 'Wedding Guest Book Alternatives: 15 Ideas · Toast Roll',
    description: 'Wedding guest book alternatives: 15 ideas from polaroid books and signed prints to puzzles, wish jars and photo albums, with what each costs you in effort.',
    faq: GB_FAQ,
    updated: '2026-11-20',
    ld: postLd(POSTS.find(p => p.path === '/blog/wedding-guest-book-alternatives')!),
    render: () => (
      <Post path="/blog/wedding-guest-book-alternatives">
        <p className="lead">A traditional guest book often ends up in a drawer with forty variations of “Congratulations!” in it. The alternatives below give guests something more fun to do, and give you something you’ll actually look at again. For each one we say what it is, what you need, and how much effort it takes from you before and after the day.</p>
        <p>We make a wedding photo album, and it’s on this list once, as idea 15. The other fourteen have nothing to do with us.</p>
        <h2>How to choose</h2>
        <ul>
          <li><b>Where will it live afterwards?</b> A framed print goes on a wall; a jar of notes goes on a shelf; a puzzle goes back in its box. Pick something you have a place for.</li>
          <li><b>How many guests?</b> Anything one person at a time, like an instant camera, needs a host nearby and a queue that moves. For 150 guests, choose something several people can do at once.</li>
          <li><b>Who will set it up?</b> Most ideas need a table, a sign, pens and someone to keep an eye on them. Ask a friend or your venue coordinator in advance.</li>
        </ul>
        <h2>15 wedding guest book alternatives</h2>
        {GB_IDEAS.map(([name, what, need, effort], i) => (
          <div key={name}>
            <h3>{i + 1}. {name}</h3>
            <p>{what}</p>
            <p className="note"><b>You need:</b> {need} <b>Effort:</b> {effort}{i === GB_IDEAS.length - 1 && <> <Link to="/wedding-photo-qr-code">See how the wedding photo QR code works</Link>.</>}</p>
          </div>
        ))}
        <h2>Tips that work for any of them</h2>
        <ul>
          <li><b>Put it where people wait,</b> such as near the bar or on the way into dinner, not by the exit where people are leaving in a hurry.</li>
          <li><b>Write a short sign</b> that says exactly what to do: “Take a photo, stick it in, write us a line.” Guests skip anything that needs explaining.</li>
          <li><b>Leave plenty of pens</b> of the right kind: paint pens for wood and glass, fine-tip permanent pens for photos and glossy card.</li>
          <li><b>Ask your MC to mention it</b> once, after dinner. A reminder doubles as permission to get up and do it.</li>
          <li><b>Give someone the job of packing it up</b> at the end of the night, so it comes home with you and not with the venue’s lost property.</li>
        </ul>
        <h2>Can we have more than one?</h2>
        <p>Yes, and many couples do: a quick one for everyone, like signing a print or dropping a note in a jar, plus a photo album that collects everything guests take. Two is plenty. More than that splits guests’ attention and leaves each one half-filled. Want spoken messages? An <Link to="/audio-guestbook-alternative">audio guestbook without the phone</Link> takes voice notes on guests’ own phones.</p>
        <p>Planning the rest of the day? See the <Link to="/wedding-day-timeline-template">wedding day timeline template</Link>, print <Link to="/wedding-table-number-template">table numbers and place cards</Link>, or read <Link to="/how-to-collect-wedding-photos-from-guests">how to collect wedding photos from guests</Link>.</p>
        <Faq items={GB_FAQ} />
        <Cta text="Create your wedding, free" />
      </Post>
    ),
  },
  '/guides/wedding-checklist': {
    title: 'Wedding Checklist: Month by Month, Printable · Toast Roll',
    description: 'Free wedding checklist, month by month: tick tasks off as you go, from 12 months out to the morning of the wedding, and print it on A4 or Letter paper.',
    faq: WC_FAQ,
    updated: '2026-11-20',
    render: () => (
      <Page eyebrow="Guide" h1="Wedding checklist, month by month">
        <p className="lead">Everything to do before your wedding, in order, from a year out to the morning of the day. Tick tasks off as you go; your ticks are saved in this browser, and you can print the list on A4 or Letter paper with the ticks showing.</p>
        <p>Nothing here is a rule. Every wedding is different, so skip what doesn’t apply, and if you have less than a year, start at the top anyway and work faster. There’s a section below on planning in six months or less.</p>
        <WeddingChecklist />
        <h2>How to use this checklist</h2>
        <ul>
          <li><b>Start with the first three items:</b> the budget, the guest list and the date. Almost every other decision depends on them.</li>
          <li><b>Book the hardest-to-get suppliers first.</b> Popular venues and photographers often book a year or more ahead, especially for summer Saturdays.</li>
          <li><b>Split the list.</b> Go through it together and put a name next to each task, so nothing waits on the other person.</li>
          <li><b>Send the invitations with personal links.</b> A <Link to="/free-wedding-rsvp">free wedding RSVP</Link> gives each household its own link and counts the replies for you.</li>
          <li><b>Check in once a week</b> for twenty minutes. It’s easier than a weekend of catching up every few months.</li>
          <li><b>Add your own tasks</b> in the margins of the printout. Every wedding has a few that no list predicts, like a dog that needs a sitter or a relative who needs a lift from the station.</li>
        </ul>
        <h2>Planning in six months or less</h2>
        <p>A short engagement is very doable; you just make decisions faster and accept fewer options. In the first two weeks, settle the budget, the guest list and the date, then book the venue and the ceremony. In the next two, book the photographer, the food and the music. Send invitations as soon as you have a venue, rather than save the dates, and keep the design simple so printing doesn’t hold you up. A weekday or an off-season date opens up far more venues and suppliers.</p>
        <h2>The tasks people forget</h2>
        <ul>
          <li><b>The legal side.</b> The paperwork for a legal marriage has deadlines that vary by country and region. Check them early, especially if you’re marrying abroad.</li>
          <li><b>Feeding your suppliers.</b> The photographer, band and coordinator usually work through the meal. Ask what they need and include it in your numbers.</li>
          <li><b>Final payments.</b> Many suppliers want the balance a few weeks before the wedding, or on the day. Write down who, how much and when.</li>
          <li><b>A wet-weather plan</b> for anything outdoors, agreed with the venue in advance.</li>
          <li><b>The morning after.</b> Who returns rentals, collects the gifts and takes the leftover cake home?</li>
          <li><b>Thank-you notes.</b> Keep a list of gifts as you open them, so writing the notes is quick.</li>
        </ul>
        <h2>Questions to ask every supplier before you book</h2>
        <ul>
          <li>Are you free on our date, and how long will you hold it before we pay a deposit?</li>
          <li>What exactly is included, and what costs extra, such as travel, overtime or setup?</li>
          <li>How much is the deposit, when is the balance due, and what happens if we cancel or move the date?</li>
          <li>Who will actually be there on the day, and what’s their phone number?</li>
          <li>When do you arrive, how long do you need to set up, and do you need power, a table or a meal?</li>
          <li>Do you have insurance, and does the venue need a copy?</li>
        </ul>
        <p>Get the answers in writing, and add every payment date to your budget as soon as you book.</p>
        <h2>If you’re marrying abroad</h2>
        <p>Move the legal paperwork and the venue to the top of the list, and give everything a little longer. Rules for a legal marriage differ by country, and some couples hold the legal ceremony at home and the celebration abroad. Book suppliers who know the venue, ask how they prefer to communicate, and send each of them the timeline in plain, simple language. Tell guests about travel and accommodation early, and send save the dates up to a year ahead.</p>
        <h2>Who can help with what</h2>
        <p>Your wedding party and family usually want to help; they just need a clear job. Good tasks to hand over: chasing RSVPs, collecting the outfits, putting together the emergency kit, setting up table numbers and place cards on the morning, being the one contact suppliers call on the day, and packing up at the end of the night. Write each job on the timeline you send out, with a name next to it.</p>
        <h2>Keep the money and the plan in one place</h2>
        <p>A checklist tells you what to do; the details still need a home. Not sure what to budget? See the <Link to="/guides/average-wedding-cost-uk">average wedding cost in the UK</Link>. Plan the rest free in Toast Roll: a <Link to="/wedding-budget-tracker">wedding budget tracker</Link> with payment reminders and receipts, a seating chart, and a day plan you can share with your suppliers.</p>
        <p>More free tools: <Link to="/free-wedding-seating-chart">seating chart maker</Link> · <Link to="/wedding-day-timeline-template">wedding day timeline</Link> · <Link to="/wedding-order-of-the-day">order of the day (UK)</Link> · <Link to="/wedding-table-number-template">table numbers and place cards</Link> · <Link to="/tools/wedding-hashtag-generator">hashtag generator</Link></p>
        <Faq items={WC_FAQ} />
        <Cta text="Plan the rest free" />
      </Page>
    ),
  },
  '/guides/average-wedding-cost-uk': {
    title: 'Average Wedding Cost UK 2026: What Couples Spend',
    description: 'The average UK wedding cost in 2026 from two big surveys, Bridebook and Hitched, why their figures differ, what drives cost, and how to set your budget.',
    faq: COST_FAQ,
    updated: '2026-11-20',
    render: () => (
      <Page eyebrow="Guide" h1="Average wedding cost in the UK (2026)">
        <p className="lead">The average UK wedding costs around £21,000, according to two large surveys of UK couples: £20,604 in <a href={BB} rel="nofollow noopener">Bridebook’s 2026 UK Wedding Report</a> and £21,990 in the <a href={HI} rel="nofollow noopener">Hitched Wedding Industry Report</a>. Here’s what each survey measured, why they differ, where the money goes, and how to set a budget that fits your own wedding rather than the average.</p>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th></th><th>Bridebook</th><th>Hitched</th></tr></thead>
          <tbody>
            <tr><th scope="row">Average wedding cost</th><td>£20,604</td><td>£21,990</td></tr>
            <tr><th scope="row">Who was asked</th><td>About 7,000 newly married and actively planning couples</td><td>2,020 newlyweds (“post-nuptials data”)</td></tr>
            <tr><th scope="row">What the report is called</th><td>2026 UK Wedding Report</td><td>Wedding Industry Report, published January 2026</td></tr>
            <tr><th scope="row">Excludes</th><td>Honeymoon and engagement ring</td><td>Not stated</td></tr>
            <tr><th scope="row">London</th><td>£26,986</td><td>£24,622</td></tr>
            <tr><th scope="row">Per guest</th><td>Not given as a headline</td><td>£272 (up from £261)</td></tr>
          </tbody>
        </table></div>
        <p className="note">Figures checked on 20 November 2026 on each survey’s own page, linked above. Surveys are updated each year; tell us at {SUPPORT} if a figure has changed.</p>
        <h2>Why the two figures differ</h2>
        <p>Both are averages from large surveys, but they aren’t measuring quite the same thing:</p>
        <ul>
          <li><b>Who answered.</b> Bridebook surveyed couples who were newly married and couples still planning, whose numbers are partly estimates. Hitched based its figure on newlyweds, after the wedding.</li>
          <li><b>What counts.</b> Bridebook says its figure covers the wedding and not the honeymoon or engagement ring. Hitched’s release doesn’t say exactly what its total includes.</li>
          <li><b>How many.</b> About 7,000 couples against 2,020. Bigger samples smooth out the extremes, but both are large enough to be useful.</li>
          <li><b>Averages pull upwards.</b> A handful of very expensive weddings raises an average more than a handful of small ones lowers it, so the typical wedding can cost less than the headline.</li>
        </ul>
        <p>The sensible reading: a typical UK wedding costs somewhere around £20,000 to £22,000, and yours can sit well above or below that depending on a few big choices.</p>
        <h2>How to use these numbers</h2>
        <p>Use the averages to sanity-check quotes, not to set your budget. If a venue in your area quotes far above the regional figure, ask what’s included; if your whole budget is well below the average, you’re in good company, and the guide below shows where to focus. Both surveys are published by wedding planning platforms, so read the headlines as a guide, and trust the quotes you collect for your own date and guest list more than any national figure.</p>
        <h2>Is it going up?</h2>
        <p>Bridebook’s averages have been close to flat: £20,775 in 2024, £20,822 in 2025 and £20,604 in its 2026 report. Hitched reports that spend per guest rose 4%, to £272 from £261, which suggests couples are inviting fewer people and spending more on each of them. Its release puts it as “quality over quantity”.</p>
        <h2>Where the money goes</h2>
        <p>Bridebook breaks its average down by supplier. These are average spends among couples who used each one, so they don’t add up to the total:</p>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th>Item</th><th>Average spend (Bridebook)</th></tr></thead>
          <tbody>
            <tr><th scope="row">Venue, excluding catering</th><td>£6,040</td></tr>
            <tr><th scope="row">Reception catering</th><td>£5,406</td></tr>
            <tr><th scope="row">Evening food</th><td>£2,002</td></tr>
            <tr><th scope="row">Dress</th><td>£1,532</td></tr>
            <tr><th scope="row">Videographer</th><td>£1,514</td></tr>
            <tr><th scope="row">Photographer</th><td>£1,484</td></tr>
            <tr><th scope="row">Florist</th><td>£1,187</td></tr>
          </tbody>
        </table></div>
        <p>The venue and food together are the biggest share by far, which is why the guest list matters so much: every extra guest adds a meal, a drink and a chair.</p>
        <h2>Costs by region</h2>
        <p>Both surveys find London the most expensive place to marry. Bridebook’s regional averages run from £26,986 in London down to £17,342 in the North West of England, with Scotland at £22,987, Wales at £19,175 and Northern Ireland at £18,564. Hitched puts London at £24,622, followed by the South East (£23,589), the East of England (£23,350) and Scotland (£22,123), where it also finds the highest spend per guest, £293.</p>
        <h2>What drives the cost of a wedding</h2>
        <ul>
          <li><b>Guest numbers.</b> The single biggest lever. Hitched reports that weddings with more than 100 guests average £35,591, nearly 40% above its overall figure.</li>
          <li><b>The date.</b> Saturdays in summer are the most in demand. Weekdays, Sundays and the quieter months usually cost less, at the same venue.</li>
          <li><b>The venue type.</b> A venue that includes catering, furniture and staff can work out cheaper than a field or a marquee where everything is hired separately.</li>
          <li><b>Where you live.</b> As above, London and the South East cost more than the North and the Midlands.</li>
          <li><b>Who helps.</b> Hitched found that 61% of couples were given money by family towards the wedding, and that 56% overspent their original budget, while 32% stayed on it and 6% came in under.</li>
        </ul>
        <h2>How to set your wedding budget</h2>
        <ol>
          <li><b>Start with what you have,</b> not with the average. Add up savings, what you can put aside each month until the date, and any family contributions you’ve actually been offered.</li>
          <li><b>Decide your guest number,</b> then do the arithmetic: if your budget is £15,000 and you invite 75 guests, that’s £200 a head for everything.</li>
          <li><b>Rank your priorities.</b> Pick the two or three things that matter most, such as the food, the photographs or the band, and spend there. Go simpler on the rest.</li>
          <li><b>Keep a buffer,</b> for example 5 to 10%, for the things that always appear late: alterations, extra hours, delivery charges, a last-minute guest.</li>
          <li><b>Write down every payment date.</b> Deposits are spread across the year, and balances often fall due in the last few weeks, when money is tightest. A free <Link to="/wedding-budget-tracker">wedding budget tracker</Link> can email you before each one.</li>
        </ol>
        <h2>A worked example</h2>
        <p>Here’s one way a couple might split a £15,000 budget for 70 guests. It’s an illustration of the arithmetic, not survey data: your own split will depend on what you care about most.</p>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th>Item</th><th>Example</th><th>Share</th></tr></thead>
          <tbody>
            <tr><th scope="row">Venue and hire</th><td>£4,500</td><td>30%</td></tr>
            <tr><th scope="row">Food and drink (day and evening)</th><td>£5,250</td><td>35%</td></tr>
            <tr><th scope="row">Photography</th><td>£1,500</td><td>10%</td></tr>
            <tr><th scope="row">Outfits, hair and makeup</th><td>£1,500</td><td>10%</td></tr>
            <tr><th scope="row">Flowers, decoration and stationery</th><td>£750</td><td>5%</td></tr>
            <tr><th scope="row">Music</th><td>£750</td><td>5%</td></tr>
            <tr><th scope="row">Buffer for surprises</th><td>£750</td><td>5%</td></tr>
          </tbody>
        </table></div>
        <p>Food and drink for 70 guests at £5,250 works out at £75 a head. If quotes come in higher, the guest list or the evening food is usually the easiest place to find the difference.</p>
        <h2>Costs people forget</h2>
        <ul>
          <li>The legal fees for giving notice and for the registrar or officiant, which vary by area and by venue.</li>
          <li>Alterations to outfits, and outfits or gifts for the wedding party.</li>
          <li>Meals for suppliers who work through the day, such as the photographer and the band.</li>
          <li>Postage for invitations, and printing the order of the day, menus and signs.</li>
          <li>Travel and a room for the wedding night, if the venue doesn’t include one.</li>
          <li>Wedding insurance, and extra hours if the band or photographer stays later.</li>
          <li>Service charges and VAT, if a quote doesn’t already include them. Always ask.</li>
        </ul>
        <h2>Marrying abroad</h2>
        <p>Neither survey reports a figure for weddings abroad, and costs vary hugely by country. A smaller guest list often brings the total down, but travel, accommodation and a legal ceremony at home can add to it. If you’re comparing a UK wedding with one abroad, cost both with the same guest list and include everything you’ll pay for yourselves, not just the venue package.</p>
        <h2>Ways to spend less without it showing</h2>
        <ul>
          <li>Choose a Friday, a Sunday or an off-season date.</li>
          <li>Keep the evening guest list shorter, or serve one simple evening dish rather than a full buffet.</li>
          <li>Ask whether the venue’s package includes things you’d otherwise hire, such as chair covers, linen, a PA system or a cake stand.</li>
          <li>Print your own stationery, <Link to="/wedding-table-number-template">table numbers and place cards</Link>, and do the <Link to="/free-wedding-seating-chart">seating plan</Link> yourselves for free.</li>
          <li>Let guests share the photos they take; a <Link to="/wedding-photo-qr-code">photo QR code</Link> collects them all in one album and won’t replace your photographer, but it does cover every table.</li>
        </ul>
        <h2>Track it as you go</h2>
        <p>The average is a starting point; your own numbers are what count. Toast Roll’s free budget planner keeps every quote, deposit and balance in one place, and keeps receipts with each line. It works in pounds, or in euros and other currencies if you’re marrying abroad, with reminder emails 7 days and 1 day before each payment. For the rest of the year’s tasks, use the <Link to="/guides/wedding-checklist">wedding checklist, month by month</Link>.</p>
        <Faq items={COST_FAQ} />
        <Cta text="Start your budget, free" />
      </Page>
    ),
  },
  '/sample-album': {
    title: 'Sample Wedding Photo Album · See What Guests See',
    description: 'See a real Toast Roll wedding album: the QR table card, the page guests see when they scan it, and the photo album the couple gets. No sign-up.',
    render: () => <SampleAlbum />,
  },
  '/sample-dashboard': {
    title: 'Sample Wedding Planning Dashboard · Toast Roll',
    description: 'See a Toast Roll wedding dashboard with example data: budget, day plan, suppliers, seating, photos, and asking Claude to update the plan. No sign-up.',
    render: () => <DashPage />,
  },
  '/sample-venue': {
    title: 'Toast Roll for Wedding Planners, Venues and Hotels',
    description: 'Run every wedding under your name: your brand and white label on guest and supplier pages, house plans, couple invites, staff logins. From $119 a month.',
    faq: SAMPLE_VENUE_FAQ,
    render: () => <SampleVenue faq={<Faq items={SAMPLE_VENUE_FAQ} />} />,
  },
  '/faq': {
    title: 'Wedding Photo Album and Planner FAQ · Toast Roll',
    description: 'Toast Roll questions answered: prices and refunds, the guest photo album and QR cards, photo quality, supplier pages, running late, rain plans and budgets.',
    updated: '2026-12-02',
    faq: ALL_FAQ,
    render: () => (
      <Page eyebrow="FAQ" h1="Questions about Toast Roll.">
        <p className="lead">{FAQ_GROUPS.map((g, i) => <Fragment key={g.title}>{i > 0 && ' · '}<a href={`#${g.id}`}>{g.title}</a></Fragment>)}</p>
        {FAQ_GROUPS.map(g => (
          <section key={g.title}>
            <h2 id={g.id}>{g.title}</h2>
            <div className="faq">{g.items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
          </section>
        ))}
        <p>Wedding planner, venue or hotel? See <Link to="/sample-venue">plans for businesses</Link>. Still stuck? Email {SUPPORT}, or see <Link to="/#pricing">pricing</Link> and <Link to="/compare">all comparisons</Link>.</p>
      </Page>
    ),
  },
  '/free-wedding-rsvp': {
    title: 'Free Wedding RSVP: Personal Links and Email · Toast Roll',
    description: 'Free wedding RSVP: each household gets its own link by email or message, guests add food needs, and every yes goes straight onto your free seating plan.',
    faq: RSVP_FAQ,
    render: () => (
      <Page eyebrow="Free RSVP" h1="Free wedding RSVP, straight into your seating plan">
        <p className="lead">Send every household its own invitation link, by email or in a message. Guests tap yes or no for each person and tell you about any food needs. Every yes lands on your seating plan, waiting for a chair. It’s free on every wedding, with no app for guests and no account.</p>
        <p><Link to="/sample-dashboard#invites" className="btn">See it in the sample dashboard</Link></p>
        <h2>How it works</h2>
        <ol>
          <li><b>Add your guests by household.</b> “Rosa &amp; Theo”, “The Okafors”, “Sam, plus one”. A household is up to 8 names, and you choose who may bring a plus-one.</li>
          <li><b>Send the links.</b> Toast Roll can email each household for you, or you copy each link into WhatsApp, a text or your own email. Every link is private to that household.</li>
          <li><b>Guests reply on their phone.</b> They open a small invitation with your names, the date, the venue and your reply-by date, then answer yes or no for each person. No password, no download.</li>
          <li><b>Every yes goes onto the seating plan.</b> Each guest who says yes appears in your <Link to="/free-wedding-seating-chart">seating chart</Link> without a chair, with their food needs as a note. A no takes them off again.</li>
        </ol>
        <h2>Food needs, not a dinner menu</h2>
        <p>Most couples don’t know the menu when the invitations go out, and every wedding’s food is different. So the form asks one thing: does this person have food needs? Vegetarian, vegan, halal, a nut allergy, no shellfish. The answer is free text, so nobody is forced into a box.</p>
        <p>When you meet your caterer, the invitations page shows how many people are coming, how many have food needs, and the list with each name. Download it as a spreadsheet file and send it on.</p>
        <h2>Reminders that don’t nag</h2>
        <p>Your list shows who hasn’t opened the invitation, who has opened it and not answered, who is coming and who can’t. Tap Remind and the household gets a short note: you still need their reply by your date. Email reminders stop after two per household, at least three days apart, so nobody gets spammed.</p>
        <h2>What it costs</h2>
        <p>Nothing. RSVP invitations are part of the free planning tools, with the <Link to="/guides/wedding-checklist">wedding checklist</Link>, budget, day plan and seating chart. You pay only if you want the guest photo album ($39 once) or the full wedding day with supplier pages ($79 once). Up to 300 households per wedding, and up to 100 invitation emails a day.</p>
        <h2>Toast Roll RSVP compared with an RSVP form</h2>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th></th><th>A shared RSVP form</th><th>Toast Roll</th></tr></thead>
          <tbody>
            <tr><th scope="row">Who can answer</th><td>Anyone with the link, for anyone</td><td>Only that household, for its own names</td></tr>
            <tr><th scope="row">Duplicates and typos</th><td>Common: you match names by hand</td><td>None: names are yours, guests only pick yes or no</td></tr>
            <tr><th scope="row">Seating plan</th><td>Copy the answers over yourself</td><td>Every yes is already on it</td></tr>
            <tr><th scope="row">Reminders</th><td>Chase people one by one</td><td>One tap for everyone who hasn’t answered</td></tr>
            <tr><th scope="row">Caterer numbers</th><td>Count them up</td><td>Counted, with food needs by name</td></tr>
          </tbody>
        </table></div>
        <h2>Your guests’ details stay private</h2>
        <p>A guest only ever sees their own household’s names and reply, never who else is invited. Email addresses are used to send your invitation and reminders, nothing else, and every email has a link to stop them. You can delete a reply or a household at any time.</p>
        <p>For the details every guest asks about, such as the schedule, what to wear and where to stay, publish a free <Link to="/wedding-guest-information-page">wedding guest information page</Link> and put its QR code on the invitation. On the day itself, the same wedding has a <Link to="/wedding-photo-qr-code">QR code album</Link> for guest photos and a <Link to="/wedding-run-of-show">run of show</Link> for your suppliers. Start with the free planning tools and add those when you want them.</p>
        <Faq items={RSVP_FAQ} />
        <Cta text="Create your wedding, free" />
      </Page>
    ),
  },
  '/wedding-guest-information-page': {
    title: 'Wedding Guest Information Page, Free with a QR Code',
    description: 'A free wedding guest information page: schedule, venue map, what to wear, where to stay and your honeymoon fund, on one QR code that later collects photos.',
    faq: GUESTINFO_FAQ,
    render: () => (
      <Page eyebrow="Guest page" h1="A wedding guest information page, without building a website">
        <p className="lead">Guests ask the same five things: when does it start, where is it, what do I wear, where do I stay, and how do I get there. A Toast Roll guest page answers them on one short page behind one QR code. Put the code on your invitations now, and on the day the same code opens your guest photo album. It’s free on every wedding.</p>
        <h2>What goes on the page</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-guest-info-page-phone.webp" width="600" height="1231" loading="lazy" alt="A wedding guest page on a phone: the venue Villa Cimbrone with an Open in Maps link, what to wear, stay and travel with a hotel and shuttle times, and an Add to our honeymoon button." />
            <figcaption className="note">Ana and Leo’s guest page, from a test wedding.</figcaption>
          </figure>
          <ul>
            <li><b>The schedule.</b> Only the moments you tick show to guests, so hair and make-up or supplier setup stay private. Each one shows its time and place, and a weekend with a welcome dinner shows both days.</li>
            <li><b>Where.</b> Your venue, with an Open in Maps button that drops a pin in the right place.</li>
            <li><b>What to wear.</b> A dress code in your own words, up to 500 characters. Say why as well as what: “the ceremony is on grass” does more than “no stilettos”.</li>
            <li><b>Stay and travel.</b> Hotel blocks, shuttle times, ferries, parking. Links you paste become buttons guests can tap.</li>
            <li><b>RSVP and honeymoon fund.</b> Two buttons that open any page you choose, as long as the link starts with https.</li>
          </ul>
        </div>
        <h2>Why one page beats a group chat</h2>
        <p>The details for a wedding change. The shuttle moves to half past three, the dinner moves indoors, the dress code gets a note about the steps. In a group chat, the old message is still there and gets screenshot and forwarded. On a guest page, there is one current version: edit it and every guest who opens the link sees the change at once.</p>
        <p>Times are shown in the venue’s time zone, with a note saying so, which matters when guests are flying in. If you switch a moment to its plan B place because of the weather, the guest page shows the new place too.</p>
        <h2>One QR code from invitation to photos</h2>
        <p>The guest page lives at the same short link and QR code as your <Link to="/wedding-photo-qr-code">wedding photo QR code</Link>. Print it on the invitation or the save-the-date and guests can check the details any time. On the wedding day the page leads with a big button to add photos and videos, and the information sits underneath for anyone who still needs the address. Nobody has to keep track of two codes.</p>
        <p>If you don’t buy the photo album, the page still works: guests see the information and a line saying photos open on the day. You can add the album later without reprinting anything.</p>
        <h2>RSVP: a link or personal invitations</h2>
        <p>The RSVP button can point to any form you already use. If you send Toast Roll’s <Link to="/free-wedding-rsvp">free wedding RSVP</Link> invitations instead, each household replies with its own private link, so the guest page tells guests to use the link in their invitation rather than showing a shared form. Every yes then goes onto your seating plan with any food needs.</p>
        <h2>What guests never see</h2>
        <p>The page is built from the fields above and nothing else. Suppliers, call times, the budget, the seating plan, plan B notes and any moment you haven’t ticked stay in your dashboard. If a wedding planner or venue manages your wedding on Toast Roll, their team can edit the guest page for you, and nothing else of yours shows on it.</p>
        <h2>How to set it up</h2>
        <ol>
          <li><b>Create your wedding</b> with your names, date and venue. It’s free and takes a minute.</li>
          <li><b>Open the Guest page tab</b> and tick the moments guests should see.</li>
          <li><b>Write what to wear and stay and travel,</b> and paste your RSVP and honeymoon fund links if you have them.</li>
          <li><b>Preview it</b> exactly as a guest will see it, then press Publish. You can’t publish an empty page by mistake.</li>
          <li><b>Download the QR code</b> as an image for your invitations, or copy the link into a message.</li>
        </ol>
        <p>Unpublish takes the page down at once if plans change. The <Link to="/sample-dashboard#guest">sample dashboard</Link> shows the Guest page tab with an example wedding, and the <Link to="/wedding-photo-ideas-for-guests">pose ideas for guests</Link> sit on the same page once the album opens.</p>
        <h2>What to write in each section</h2>
        <h3>What to wear</h3>
        <p>Name the dress code, then add what guests can’t guess: the ground (grass, sand, cobbles), the temperature after dark, whether the ceremony is in a church that expects covered shoulders, and any colours you’d rather they avoided. Two or three sentences are plenty.</p>
        <h3>Stay and travel</h3>
        <p>Give the hotel name, how to get your rate, and the date the block runs out. Then the journey: nearest airport or station, the shuttle times in both directions, taxi numbers, and parking. Paste booking links so guests can tap straight through.</p>
        <Faq items={GUESTINFO_FAQ} />
        <Cta text="Make your guest page, free" />
      </Page>
    ),
  },
  '/wedding-photo-ideas-for-guests': {
    title: 'Wedding Photo Ideas for Guests: 24 Fun Group Poses',
    description: 'Fun wedding photo ideas for guests: 24 group poses that take five seconds and no props, plus how to show one at a time on the guest photo upload page.',
    faq: POSES_FAQ,
    render: () => (
      <Page eyebrow="Pose ideas" h1="Wedding photo ideas for guests: 24 group poses">
        <p className="lead">Guests take plenty of photos at a wedding, but most are the same shot: everyone in a line, smiling at an arm’s-length phone. A pose idea gives a group something to do. These 24 take a few seconds, need no props and still work when one person holds the phone. Use them on table cards, in a speech, or let Toast Roll show one at a time on your guest upload page.</p>
        <h2>Classic, with a twist</h2>
        <ol>
          <li><b>The oil painting.</b> Stand stiff and deadly serious, like an 1800s family portrait.</li>
          <li><b>The album cover.</b> Everyone looks in a different direction, nobody smiles.</li>
          <li><b>The team photo.</b> Tall ones at the back, arms folded, front row crouching.</li>
          <li><b>Height order.</b> Line up shortest to tallest, everyone deadpan.</li>
          <li><b>The reverse.</b> Turn your backs to the camera and look over one shoulder.</li>
          <li><b>Mirror pose.</b> Find whoever is wearing the same colour and copy each other exactly.</li>
        </ol>
        <h2>Acting it out</h2>
        <ol start={7}>
          <li><b>Wrong wedding.</b> Look shocked, as if you just realised you’re at the wrong wedding.</li>
          <li><b>Paparazzi.</b> Crowd round one guest, phones out, like a celebrity just arrived.</li>
          <li><b>The hype squad.</b> Cheer at the camera as if the couple just walked in.</li>
          <li><b>Slow-motion run.</b> Walk at the camera like the last scene of a film.</li>
          <li><b>Disaster movie.</b> Everyone points at something terrible just behind the photographer.</li>
          <li><b>Signature move.</b> Freeze halfway through your best dance move.</li>
          <li><b>The proposal.</b> Recreate how the couple got engaged, as badly as you can.</li>
          <li><b>Who said it?</b> Everyone points at the guest most likely to give a long speech.</li>
        </ol>
        <h2>With the couple</h2>
        <ol start={15}>
          <li><b>Toast to them.</b> Glasses up, eyes on the couple, not the camera.</li>
          <li><b>Their first date.</b> Two guests recreate the couple’s first date, the rest watch.</li>
          <li><b>Lift the groom.</b> Or the bride. Or attempt to.</li>
          <li><b>The bouquet.</b> Everyone reaches for it at once.</li>
          <li><b>Old photo, new photo.</b> Recreate a photo the group took years ago, same pose.</li>
          <li><b>Whispering.</b> Everyone whispers in the couple’s ears at once.</li>
        </ol>
        <h2>Quick ones for small groups</h2>
        <ol start={21}>
          <li><b>Selfie stack.</b> Heads stacked from tallest at the top.</li>
          <li><b>Shoe photo.</b> Point the camera at the floor: everyone’s shoes in a circle.</li>
          <li><b>Three words.</b> Mouth the same three words, mid-sentence, eyes wide.</li>
          <li><b>Nonna approves.</b> One person looks stern, everyone else hides behind them.</li>
        </ol>
        <h2>Write your own</h2>
        <p>The best pose ideas come from your own story: a phrase your family always says, a trip the friends took together, a nickname. Keep each to one instruction a group can follow in five seconds. If it needs a prop, it won’t happen. If it needs a long explanation, nobody will read it on a phone in a loud room.</p>
        <h2>Show one idea at a time on the upload page</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-guest-pose-idea-phone.webp" width="600" height="1231" loading="lazy" alt="The guest upload page on a phone: a Leave a voice note card, then a Pose idea card reading Slow-motion run: walk at the camera like the end of a film, with an Another idea button." />
            <figcaption className="note">A pose idea on the guest page, under the voice note card.</figcaption>
          </figure>
          <ul>
            <li><b>Guests see one idea at a time,</b> with an Another idea button. The order is shuffled and the same idea never shows twice in a row.</li>
            <li><b>It shows before they upload and again after,</b> on the thank-you screen, so a group that just added photos has a reason to take one more.</li>
            <li><b>You write up to 5 of your own,</b> each up to 100 characters, with a live preview. Leave them empty and guests see five built-in ideas instead.</li>
            <li><b>You can switch it off</b> if you’d rather keep the page plain.</li>
          </ul>
        </div>
        <p>Pose ideas come with the guest photo album: guests scan a <Link to="/wedding-photo-qr-code">wedding photo QR code</Link> on the table and add photos and videos from their phone browser, with no app. The album is $39 once per wedding, or part of the $79 full wedding day. See <Link to="/how-to-collect-wedding-photos-from-guests">how to collect wedding photos from guests</Link> for the other ways, compared.</p>
        <h2>How to get guests to actually do them</h2>
        <p>A pose idea works when someone reads it out. Ask one confident guest per table, often the person who already has their phone up, to be in charge of it. Put the ideas where people are already holding their phones: on the table card next to the QR code, or on the upload page itself. And keep the photographer out of it. Pose ideas are for the guests’ own photos, the candid, silly ones your photographer isn’t there to take.</p>
        <h2>Other places to use them</h2>
        <ul>
          <li><b>Table cards.</b> Print two or three ideas next to the QR code on each table, a different set per table.</li>
          <li><b>The best man’s speech.</b> End with one: “everyone, the wrong-wedding face, now”.</li>
          <li><b>A photo booth sign.</b> Prop-free ideas work better than a basket of glasses nobody puts back.</li>
          <li><b>Your guest page.</b> A <Link to="/wedding-guest-information-page">wedding guest information page</Link> uses the same QR code, so guests find the schedule and the pose ideas in one place.</li>
        </ul>
        <Faq items={POSES_FAQ} />
        <Cta text="Create your wedding, free" />
      </Page>
    ),
  },
  '/audio-guestbook-alternative': {
    title: 'Audio Guestbook Alternative: Voice Notes, No Phone',
    description: 'An audio guestbook alternative with no rented phone: guests scan a QR code and record a voice note of up to 60 seconds on their phone. Only you hear it.',
    faq: VOICE_FAQ,
    render: () => (
      <Page eyebrow="Voice notes" h1="An audio guestbook without the vintage phone">
        <p className="lead">An audio guestbook lets guests leave you a spoken message instead of a line in a book. The usual way is a vintage handset on a table that records when lifted. Toast Roll does it with the phone every guest already has: they scan the QR code on their table, tap Record, and the note goes straight to you. Only the two of you can hear it.</p>
        <h2>How the voice notes work</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-voice-notes-phone.webp" width="600" height="1031" loading="lazy" alt="The couple’s Voice notes screen on a phone: 9 messages, only the two of you can hear them, and a player showing a note from Nonna, 9 seconds long." />
            <figcaption className="note">The Voice notes screen in the <Link to="/sample-dashboard#voice">sample dashboard</Link>.</figcaption>
          </figure>
          <ol>
            <li><b>A guest scans your table QR code</b> and taps Leave a voice note. The page opens in their phone browser: no app, no account.</li>
            <li><b>They record up to 60 seconds,</b> with a countdown and an automatic stop. On the day, the hint suggests about 20 seconds.</li>
            <li><b>They listen back,</b> then send it or record again. Empty or silent recordings are caught before they send.</li>
            <li><b>You hear it on your Voice notes screen,</b> with who recorded it, when, and how long it is.</li>
          </ol>
        </div>
        <h2>Voice notes compared with a phone audio guestbook</h2>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th></th><th>Rented or bought phone</th><th>Toast Roll voice notes</th></tr></thead>
          <tbody>
            <tr><th scope="row">Setup</th><td>Charge it, set the greeting, put it on a table with a sign</td><td>Already on the QR code at every table</td></tr>
            <tr><th scope="row">Queue</th><td>One guest at a time, at one spot</td><td>Everyone at once, from their seat</td></tr>
            <tr><th scope="row">Privacy for the guest</th><td>Recorded in the middle of the party</td><td>Step outside, record, listen back, send</td></tr>
            <tr><th scope="row">Getting the files</th><td>After the wedding, from the device</td><td>As they arrive, on your phone</td></tr>
            <tr><th scope="row">Returns and damage</th><td>Post it back, or own a phone you’ll use once</td><td>Nothing to return</td></tr>
          </tbody>
        </table></div>
        <p>The vintage phone has one real advantage: it is an object on a table that people notice, and lifting a handset is fun. If that ritual matters to you, keep it. If you want the messages without the logistics, voice notes on guests’ own phones get more of them, from more people, including the ones who never made it to the phone table.</p>
        <h2>Only the two of you hear them</h2>
        <p>Voice notes are private by design. They never appear in the guest album, even when guests can see each other’s photos, and they never play on the <Link to="/live-wedding-slideshow">live slideshow</Link> or reach your suppliers. Guests are told on the card that only the couple hears it, which is why people say things they wouldn’t say in a speech.</p>
        <h2>After the wedding</h2>
        <p>Play any note from the list, with a now-playing bar at the top. Each note shows the guest’s name if they added one, and the moment of the day it was recorded, such as during dinner. Move a note to a different moment, delete one, or download it. Download all on the Photos screen gives you every voice note with the photos and videos in one go, so nothing is stuck in an app.</p>
        <h2>Prompts that get better messages</h2>
        <p>A blank “say something” makes people freeze. A small prompt on the table card or in a speech helps:</p>
        <ul>
          <li>Tell us how you met one of us.</li>
          <li>Give us one piece of advice for our first year.</li>
          <li>What do you hope we are doing in ten years?</li>
          <li>Tell us a story we’ve never heard.</li>
          <li>Older relatives: tell us about your own wedding day.</li>
        </ul>
        <p>Grandparents’ messages are the ones couples play most often years later. Ask someone to sit with them and press Record on their phone if they’d rather not scan a code themselves.</p>
        <h2>How to set it up</h2>
        <ol>
          <li><b>Create your wedding</b> for free with your names, date and venue.</li>
          <li><b>Choose the Full wedding</b> when you open the album. If you already have the $39 album, the upgrade is $40.</li>
          <li><b>Print the table cards</b> from your dashboard, four to a page on A4 or Letter. The same QR code opens photos, videos and voice notes.</li>
          <li><b>Add a line to the card or the welcome sign,</b> such as “Scan to leave us a voice note”, and ask your MC to mention it once after the speeches.</li>
          <li><b>Scan your own code and record a test note</b> before the day, so you know what guests will see and hear.</li>
        </ol>
        <h2>What it costs</h2>
        <p>Voice notes come with the Full wedding, $79 once. It includes the guest photo album (photos and videos in original quality), voice notes, and a private page for every supplier with their part of the day. The $39 album on its own takes photos and videos but not voice notes. There is no subscription, and guests never pay anything. Comparing guest book ideas? See <Link to="/blog/wedding-guest-book-alternatives">wedding guest book alternatives</Link>.</p>
        <Faq items={VOICE_FAQ} />
        <Cta text="Create your wedding, free" />
      </Page>
    ),
  },
  '/wedding-budget-tracker': {
    title: 'Free Wedding Budget Tracker, Multi-Currency · Toast Roll',
    description: 'Free wedding budget tracker for two: costs in any currency, payment due dates with email reminders, receipts per line and suppliers linked to their costs.',
    faq: BUDGET_FAQ,
    render: () => (
      <Page eyebrow="Budget" h1="A free wedding budget tracker that handles more than one currency">
        <p className="lead">A wedding budget is a list of costs that keeps changing: quotes turn into deposits, deposits into balances, and something always comes in over. Toast Roll’s budget keeps the planned and agreed amount for every cost, the payments against it, the due dates and the receipts, and both of you see the same numbers. Each cost can be in its own currency, which matters the moment the wedding is abroad. It’s free.</p>
        <h2>What it tracks</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-budget-tracker-phone.webp" width="600" height="1231" loading="lazy" alt="A wedding budget on a phone with totals in pounds: agreed about £43,189 of about £46,360 planned, £5,404 paid, the next payment of €4,320 to the caterer, and euro costs shown with their pound value." />
            <figcaption className="note">A destination wedding in Italy, tracked in pounds. Euro costs show their converted value underneath.</figcaption>
          </figure>
          <ul>
            <li><b>Every cost, planned and agreed.</b> Planned is what you set aside; agreed is the quote you accepted. Costs that go over plan are counted at the top.</li>
            <li><b>Payments.</b> Deposits and balances, each with an amount, an optional due date and a paid tick.</li>
            <li><b>The next payment.</b> The top of the page always says what is due next, to whom and when, and flags anything overdue.</li>
            <li><b>Categories.</b> Fifteen, from venue and catering to rings, transport and favours, so you can see where the money goes.</li>
            <li><b>Notes and receipts.</b> A note on each cost, and photos or PDFs of quotes, contracts and receipts.</li>
          </ul>
        </div>
        <h2>Costs in more than one currency</h2>
        <p>Destination weddings and couples from two countries rarely pay everything in one currency. The venue and caterer bill in euros, the flights and the suit are in pounds, the band wants dollars. Most budget templates force you to convert every quote by hand and then the rate moves.</p>
        <p>Here, each cost keeps its own currency, exactly as the supplier quoted it. You choose a home currency for the totals, and every other amount is converted at the daily European Central Bank rate, shown with an approximate sign and the date of the rate. The cost itself never changes: if the rate moves, only the converted total does. When you pay the caterer in euros, you record the payment in euros.</p>
        <h2>Payment reminders by email</h2>
        <p>Give a payment a due date and Toast Roll emails you seven days before it is due and again the day before. One email per wedding covers everything due, so you don’t get a pile of them. Tick the payment as paid and it drops out of the reminders and into the paid total.</p>
        <h2>Suppliers and the budget stay in step</h2>
        <p>When you add a supplier with a price in the day planner, a budget line appears for them automatically, linked to that supplier. Change the price in one place and you’re not left with two numbers that disagree. Suppliers never see your budget: their private pages show only their part of the day.</p>
        <h2>How to set up your wedding budget</h2>
        <ol>
          <li><b>Pick your total first.</b> Decide what you can spend before you get quotes, not after. Our <Link to="/guides/average-wedding-cost-uk">average wedding cost in the UK</Link> guide shows how real budgets split.</li>
          <li><b>Add a planned amount for each big cost:</b> venue, catering, photography, music, attire, flowers. The big six usually make up most of the total.</li>
          <li><b>Update the agreed amount when you book,</b> and add the deposit and balance as payments with their due dates.</li>
          <li><b>Attach the contract</b> to the cost, so the cancellation terms are where you’ll look for them.</li>
          <li><b>Keep a line for the small things</b> that always appear in the last month: postage, alterations, tips, a taxi home.</li>
        </ol>
        <p>The <Link to="/guides/wedding-checklist">wedding checklist</Link> shows when each payment usually falls, month by month.</p>
        <h2>Plan it with your AI assistant</h2>
        <p>If you use Claude or another AI assistant, you can connect it to your wedding and ask it to add costs, record payments or check what is due this month. See <Link to="/plan-your-wedding-with-ai">plan your wedding with AI</Link>. Every change shows in the budget straight away, for both of you.</p>
        <h2>What it costs, and the limits</h2>
        <p>The budget is part of the free planning tools on every wedding, with the <Link to="/free-wedding-rsvp">RSVP</Link>, seating chart, day plan and checklist. It holds up to 200 costs, with up to 10 files per cost (10 MB each) and 100 files per wedding. You pay only if you want the guest photo album ($39 once) or the full wedding day with supplier pages ($79 once). The <Link to="/sample-dashboard#budget">sample dashboard</Link> has a budget to try.</p>
        <Faq items={BUDGET_FAQ} />
        <Cta text="Start your budget, free" />
      </Page>
    ),
  },
  '/wedding-shot-list': {
    title: 'Wedding Shot List & Must-Play Song List · Toast Roll',
    description: 'Make a wedding shot list and a must-play song list, free: must-have photos by moment, songs with their cue, then the photographer and DJ tick them off.',
    faq: SHOTS_FAQ,
    render: () => (
      <Page eyebrow="Shots and songs" h1="Wedding shot list and must-play song list">
        <p className="lead">Your photographer knows how to shoot a wedding. What they don’t know is that Nonna Rosa wants a photo with all eleven grandchildren, or that the earrings were your mother’s. Your DJ knows how to fill a dance floor, but not which song you walk back up the aisle to, or who tells them to press play. Two short lists fix that. Toast Roll lets you write both for free, tied to the moments of your day.</p>
        <h2>The wedding shot list</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-shot-list-phone.webp" width="600" height="1231" loading="lazy" alt="A wedding shot list on a phone, grouped by the time of day: Ana putting on her mother’s earrings at 10:00, Ana and Leo on the Terrace of Infinity at 13:00 marked as a must-have, the rings at the ceremony, and both families together." />
            <figcaption className="note">Shots grouped by the moment they happen. A star marks a must-have.</figcaption>
          </figure>
          <ul>
            <li><b>Start from common photos,</b> twenty of them, from the rings and getting ready to the first dance and the exit, or write your own.</li>
            <li><b>Say who’s in it.</b> Names, not “family”: the photographer can then ask for people by name.</li>
            <li><b>Tie it to a moment,</b> such as the aperitivo, or leave it for any time.</li>
            <li><b>Star the must-haves,</b> so a busy photographer knows which ones can’t be missed.</li>
            <li><b>See progress.</b> A bar shows how many have been taken.</li>
          </ul>
        </div>
        <h3>What belongs on it</h3>
        <p>Keep it short. A photographer will cover the ceremony, the kiss, the cake and the first dance without being asked. The list is for what they can’t guess:</p>
        <ul>
          <li><b>Family groups, by name.</b> Both families together, each side, grandparents, the cousins. These are the photos people ask for later.</li>
          <li><b>Friend groups.</b> The university friends, the team, the colleagues who flew in.</li>
          <li><b>Details with a story.</b> An heirloom, a borrowed veil, a handwritten note, a dish from home.</li>
          <li><b>Places.</b> A view you chose the venue for, at the light you want.</li>
        </ul>
        <p>Ten to twenty items is plenty. A list of a hundred shots turns the photographer into someone ticking boxes instead of watching the day. Family groups go fastest when someone who knows everyone calls the names, which is a good job for a cousin or the best man.</p>
        <h2>The must-play song list</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-must-play-songs-phone.webp" width="600" height="1231" loading="lazy" alt="A must-play song list on a phone: Canon in D for the ceremony as Ana starts down the aisle, Signed, Sealed, Delivered as the rings are exchanged, Volare for the cake cutting, and La Vie en Rose for the first dance, each with a time." />
            <figcaption className="note">Each song sits on a moment, with when it plays and who gives the signal.</figcaption>
          </figure>
          <ul>
            <li><b>The song and the artist,</b> and a listen link so the DJ gets the right version.</li>
            <li><b>The moment it belongs to,</b> from your day plan, with its time.</li>
            <li><b>When exactly it plays:</b> as the bride starts down the aisle, as the rings are exchanged, straight after the first dance.</li>
            <li><b>Who gives the signal,</b> such as the celebrant or the coordinator, so nobody waits for a cue that never comes.</li>
            <li><b>A playlist link</b> per day from Spotify, Apple Music or YouTube Music, for everything that isn’t a must-play.</li>
          </ul>
        </div>
        <p>A do-not-play list helps too: a song from an ex, a track one family can’t stand. Tell the DJ directly; the must-play list is for the songs that have to happen.</p>
        <h2>The photographer and DJ tick them off on the day</h2>
        <p>On the Full wedding, each supplier gets a private page with only their part of the day, in their own language. The photographer and videographer see the shot list in the order of the day, with the people in each photo. The DJ or band sees the must-play songs with their cues and the playlist. Each of them ticks an item as it’s done, and you see the tick with the time and their name. If the day runs late and you shift the plan, their lists move with it. See <Link to="/wedding-run-of-show">the wedding run of show for suppliers</Link> for how those pages work.</p>
        <h2>What it costs</h2>
        <p>Writing the shot list and song list is free, as part of the planning tools with the budget, the day plan, the <Link to="/free-wedding-rsvp">RSVP</Link> and the seating chart. Up to 200 shots and 100 songs per wedding. Sending them to suppliers on their private pages, with ticks on the day, comes with the Full wedding: $79 once, which also includes the guest photo album and voice notes. Build your <Link to="/wedding-day-timeline-template">wedding day timeline</Link> first, so every shot and song has a moment to sit on.</p>
        <Faq items={SHOTS_FAQ} />
        <Cta text="Start your lists, free" />
      </Page>
    ),
  },
  '/free-wedding-seating-chart': {
    title: 'Free Wedding Seating Chart Template & Maker · Toast Roll',
    description: 'Free wedding seating chart template and maker: paste your guest list, seat guests by table, print on Letter. Etiquette, ideas and alphabetical charts.',
    faq: SEAT_US_FAQ,
    alt: { hreflang: 'en-gb', path: '/wedding-seating-plan' },
    render: () => (
      <SeatingPage eyebrow="Free tool" h1="Free wedding seating chart template and maker" paper="letter" printTitle="Seating chart"
        lead="Paste your guest list, add your tables and tap guests into seats. Print it on Letter paper for your venue, or print a blank template and fill it in by hand. Free, with no sign-up."
        alt={<AltLink to="/wedding-seating-plan" uk />}>
        <h2>How to make a wedding seating chart</h2>
        <ol>
          <li><b>Wait for final RSVPs.</b> A seating chart built on a guest list that’s still moving gets redone. Start a rough version early if you like, but lock it in once replies are in, usually two to three weeks before the wedding. With a <Link to="/free-wedding-rsvp">free wedding RSVP</Link>, every yes is already on the chart.</li>
          <li><b>Ask your venue about tables.</b> Find out the table shapes and sizes they have, how many each seats comfortably, and how the room is laid out. Add the same tables in the planner and set the seats for each.</li>
          <li><b>Place your own table first.</b> Decide between a head table (the two of you with your wedding party) and a sweetheart table (just the two of you). Everything else is arranged around it.</li>
          <li><b>Seat immediate family next.</b> Parents, grandparents and siblings usually go closest to your table, where they can see the speeches and the first dance.</li>
          <li><b>Work in groups.</b> Seat people with someone they know: college friends, work friends, your parents’ friends, cousins. In the planner, paste each group together and seat them table by table.</li>
          <li><b>Check the details.</b> Use the note on each guest for meal choices, allergies, high chairs or wheelchair access, so they print next to the name.</li>
          <li><b>Print and share it.</b> Print the chart for your venue coordinator and caterer about a week before the wedding, and again after any late changes.</li>
        </ol>
        <h2>Alphabetical vs by-table seating charts</h2>
        <p>There are two common ways to show guests where they’re sitting, and they suit different weddings.</p>
        <p><b>A by-table chart</b> lists each table with the names seated at it. It looks lovely on a large board, and it works well for smaller weddings, where guests can scan a handful of tables to find their name. It’s also what your venue and caterer need, because they set up and serve table by table. Toast Roll’s print view is laid out this way.</p>
        <p><b>An alphabetical seating chart</b> lists every guest by last name, A to Z, with their table number beside it. Guests find their name the way they’d look up a word in a dictionary, so the line at the door moves faster. It’s the better choice once your guest list gets big enough that scanning every table takes a while.</p>
        <p>To make an alphabetical chart, seat everyone first, then sort your guest list by last name in a spreadsheet and add each person’s table number. Keep couples and families together under one surname (for example “Garcia, Ana and Luis · Table 6”), and list children under their parents.</p>
        <p>Many couples use both: an alphabetical sign at the entrance for guests, and a by-table printout for the venue team.</p>
        <h2>Seating chart ideas and sign styles</h2>
        <ul>
          <li><b>A large framed print</b> on an easel at the entrance. Simple, easy to read, and easy to reprint if something changes.</li>
          <li><b>A mirror or acrylic sign</b> with the names lettered on. Ask your sign maker how late they can accept changes.</li>
          <li><b>Escort cards:</b> one small card per guest with their table, laid out on a table or hung on a display. Guests take their own card, which spreads people out at the entrance.</li>
          <li><b>Table names instead of numbers:</b> places you’ve travelled, songs, books or streets you’ve lived on. Give each table a number too, so the venue staff can find it quickly.</li>
          <li><b>One frame per table:</b> small frames on a long table, each showing one table’s guests.</li>
          <li><b>A QR code on the sign:</b> guests can open the seating chart, or the photo album, on their phones while they wait.</li>
        </ul>
        <p>Whatever the style, make the names large enough to read from a step or two away, and use first and last names, so two guests called Sarah can tell which one they are.</p>
        <h2>Who sits where: seating etiquette</h2>
        <ul>
          <li><b>Parents</b> usually sit at the table closest to yours. If your parents are divorced, give each their own family table, close by, so neither feels pushed to the back.</li>
          <li><b>Grandparents and older guests</b> do best near your table but away from the speakers, with an easy route to the restrooms.</li>
          <li><b>The wedding party</b> sits with you at a head table, or at tables near you with their partners if you’ve chosen a sweetheart table.</li>
          <li><b>Plus-ones</b> sit with the guest who brought them. Don’t split couples to balance table numbers.</li>
          <li><b>Guests who don’t know many people</b> do best at a table with friendly, outgoing guests of a similar age, not at a table of strangers.</li>
          <li><b>Children</b> can sit with their parents, or at a kids’ table near them if there are several of a similar age. Very young children stay with their parents.</li>
          <li><b>Known tensions:</b> keep people who don’t get on at different tables, without making it obvious. A table or two apart is enough.</li>
          <li><b>Your vendors:</b> the photographer, band or DJ and coordinator need a seat and a meal. Ask your caterer where they’ll eat, and keep the photographer within sight of the speeches.</li>
        </ul>
        <h2>Head table or sweetheart table?</h2>
        <p><b>A head table</b> seats the two of you with your wedding party, usually along one side of a long table facing the room. Everyone can see you during toasts, and your closest friends sit with you. The trade-off: their partners and dates sit elsewhere, so give those guests a table together near the front.</p>
        <p><b>A sweetheart table</b> is just the two of you. It’s quieter, it photographs well, and it frees the wedding party to sit with their own partners. It also gives the two of you a few minutes to talk during dinner. The trade-off: some couples find it a little exposed.</p>
        <p>A third option is a round family table: the two of you with your parents, or with your closest friends, in the middle of the room. It suits smaller weddings and couples who don’t want to be on display.</p>
        <p>Whichever you choose, add it as a table in the planner first, with the right number of seats, so the rest of the chart builds around it.</p>
        <h2>Common seating chart mistakes</h2>
        <ul>
          <li><b>Seating guests by obligation, not by who they know.</b> A table of strangers is a long dinner. Groups that already know each other talk more and dance sooner.</li>
          <li><b>Forgetting the room.</b> A table by the speakers or the kitchen doors is the worst seat. Give it to the guests who’ll be up dancing anyway.</li>
          <li><b>Leaving no slack.</b> One or two free seats spread across the room save a redo when a late RSVP or an extra plus-one appears.</li>
          <li><b>Printing too early.</b> Signs and escort cards ordered a month out tend to be wrong by the day. Print the final version in the last week.</li>
        </ul>
        <h2>Free printable seating chart template</h2>
        <p>The print button above prints your chart on Letter paper: a title, one block per table with the number of seats, and anyone not yet seated. Empty seats print as lines, so if you haven’t seated anyone yet, it prints as a blank template you can fill in by hand. Add the tables you need first, and set the number of seats on each.</p>
        <p>Need the cards for the tables too? Print matching <Link to="/wedding-table-number-template">table numbers and place cards</Link> free.</p>
        <p>Your plan saves in this browser. Save it to a free Toast Roll event and it’s on your phone and your partner’s, with an admin code instead of a password.</p>
        <h2>How the planner works</h2>
        <ol>
          <li><b>Paste your guest list,</b> one name per line, straight from a spreadsheet or your notes. Or import a Word, Excel or CSV file; it’s read on your device.</li>
          <li><b>Add tables</b> and set how many seats each has.</li>
          <li><b>Seat people.</b> On a phone, tap a guest, then a table. On a computer, drag. Full tables are marked, and anyone not yet seated stays in an unseated list.</li>
          <li><b>Print</b> on Letter, filled in or as a blank template.</li>
        </ol>
        <Faq items={SEAT_US_FAQ} />
        <h2>Seating done? Put a QR code on every table.</h2>
        <p>Guests are seated with their phones out all evening. A <Link to="/wedding-photo-qr-code">wedding photo QR code</Link> on each table collects every photo and video they take into one album: no app, original files, $39 once. Planning the rest of the day? Try the <Link to="/wedding-day-timeline-template">wedding day timeline template</Link>.</p>
      </SeatingPage>
    ),
  },
  '/wedding-seating-plan': {
    title: 'Free Wedding Seating Plan & Table Plan Template · Toast Roll',
    description: 'Free wedding seating plan and table plan maker: paste your guest list, seat guests table by table and print it on A4. Top table tips and etiquette too.',
    faq: SEAT_UK_FAQ,
    alt: { hreflang: 'en-us', path: '/free-wedding-seating-chart' },
    render: () => (
      <SeatingPage eyebrow="Free tool" h1="Free wedding seating plan and table plan template" paper="A4" printTitle="Table plan"
        lead="Build your wedding table plan in minutes: paste the guest list, add your tables and tap each guest into a seat. Print it on A4 for the venue, or print a blank template to fill in by hand. Free, no sign-up."
        alt={<AltLink to="/free-wedding-seating-chart" uk={false} />}>
        <h2>How to make a wedding table plan, step by step</h2>
        <ol>
          <li><b>Get the final numbers.</b> Leave the table plan until RSVPs are in. Your caterer will want final numbers for the wedding breakfast anyway, so that’s the natural moment to seat everyone.</li>
          <li><b>Ask the venue for the floor plan.</b> How many round tables, how many seats each, whether there’s room for a long top table or trestles, and where the dance floor and bar go.</li>
          <li><b>Set the top table.</b> Decide who sits with you (see below), then build the room outwards from it.</li>
          <li><b>Seat family, then friends.</b> Close family on the tables nearest the top table. Then friends by group: school, university, work, the neighbours.</li>
          <li><b>Add notes as you go.</b> Dietary requirements, a high chair, step-free access. They print next to each name so the caterer and venue have them.</li>
          <li><b>Print it on A4</b> for your venue coordinator and caterer the week before, and again if anything changes.</li>
        </ol>
        <h2>The top table: who sits where</h2>
        <p>The traditional British top table is a single long table facing the room, with everyone on one side so guests can see them during the speeches. Read from the left as guests look at it, the classic order is:</p>
        <p>Chief bridesmaid · Groom’s father · Bride’s mother · Groom · Bride · Bride’s father · Groom’s mother · Best man</p>
        <p>Plenty of couples change it, and there’s no rule you have to follow:</p>
        <ul>
          <li><b>Divorced or remarried parents:</b> give each parent and their partner a family table near the front instead of squeezing everyone on to the top table.</li>
          <li><b>Partners of the wedding party:</b> either add them to the top table or seat them together on a table nearby, so nobody spends the meal on their own.</li>
          <li><b>A sweetheart table:</b> just the two of you, with the wedding party and family on the tables around it.</li>
          <li><b>Everyone round tables:</b> skip the top table altogether and sit at a round table with your parents, or with your closest friends.</li>
        </ul>
        <h2>Seating plan, table plan or escort cards?</h2>
        <p>In the UK, the board guests see on the way in is usually called the table plan. It lists each table and the guests sat at it. Seating plan means the same thing, and some couples use it for the full layout with every seat set out.</p>
        <p>For a big wedding, an alphabetical list by surname with table numbers beside it helps guests find their name quickly. Escort cards are the other option: one small card per guest with their table on it, laid out on a table or pegged to a display. Place cards on each table then show the exact seat. Print both free with the <Link to="/wedding-table-number-template">table number and place card templates</Link>.</p>
        <p>Whichever you choose, the venue and caterer need the version laid out by table, which is what the print button above gives you.</p>
        <h2>Table plan ideas for the reception</h2>
        <ul>
          <li><b>Table names instead of numbers:</b> places you’ve been together, favourite films, football grounds, or the streets you grew up on. Keep a small number on each table for the waiting staff.</li>
          <li><b>A vintage frame or a mirror</b> on an easel by the entrance to the wedding breakfast.</li>
          <li><b>A board per table</b> pegged to a line or a ladder, so guests can spread out while they look.</li>
          <li><b>Escort cards</b> tied to sprigs of lavender or rosemary, or tucked into a wall of small envelopes.</li>
          <li><b>A QR code on the board</b> so guests can find their table on their phones, or add their photos to your album later.</li>
        </ul>
        <p>Make the names big enough to read from a couple of steps away, and put the plan where people won’t block the doors while they search.</p>
        <h2>Round tables, long tables or banquet style?</h2>
        <p><b>Round tables</b> are the usual choice for a wedding breakfast. Everyone can talk across the table, and the room is easy to move around. Ask your venue how many each round seats comfortably, not the most they can squeeze on.</p>
        <p><b>Long trestle tables,</b> banquet style, suit barns, marquees and relaxed weddings. They fit more people in a narrow room and feel like one big family meal, but guests only really talk to the people beside and opposite them. Seat friends in clusters along each table rather than in a long line.</p>
        <p><b>A mix</b> works too: a long top table with rounds, or long tables for friends and rounds for family. Add each table in the planner with its own seat count, whatever its shape.</p>
        <h2>Common table plan mistakes</h2>
        <ul>
          <li><b>Seating by duty instead of by friendship.</b> Guests enjoy the meal far more next to someone they know.</li>
          <li><b>The table by the speakers.</b> Don’t put older relatives next to the band or the DJ, or by the kitchen doors where staff come and go.</li>
          <li><b>A full plan with no spare seats.</b> Leave one or two gaps across the room for a late RSVP or an unexpected plus-one.</li>
          <li><b>Ordering the display too soon.</b> A painted mirror or a printed board ordered a month out will need changes. Get the final names to your sign maker in the last week or two.</li>
          <li><b>Forgetting the suppliers.</b> Your photographer, band and coordinator need somewhere to eat. Check with your caterer where they’ll sit.</li>
        </ul>
        <h2>Families, children and plus-ones</h2>
        <ul>
          <li><b>Mix the two families gradually.</b> Seat each side with people they know, and put friendly connectors (cousins of a similar age, say) at tables between them.</li>
          <li><b>Children</b> usually sit with their parents. A children’s table works for older children if there are enough of them, ideally near their parents and the exit.</li>
          <li><b>Plus-ones</b> sit with the person who brought them. Seat them with that friend’s group, not with strangers.</li>
          <li><b>Older guests</b> prefer a table away from the speakers and the dance floor, with a short walk to the loos.</li>
          <li><b>Evening guests</b> join after the wedding breakfast, so they don’t need a seat on the plan. Leave some spare chairs around the room for later.</li>
        </ul>
        <h2>What to send your venue and caterer</h2>
        <p>The board at the door is for guests. The venue team needs a working copy, and it’s worth getting it to them in good time. Send:</p>
        <ul>
          <li><b>The table plan by table,</b> with each table’s name and number and every guest on it. This is the A4 printout from the button above.</li>
          <li><b>Dietary notes beside each name,</b> so the right meal reaches the right seat. Add them as notes in the planner and they print next to the guest.</li>
          <li><b>Children and high chairs,</b> marked, so the staff set the right places and children’s menus.</li>
          <li><b>Access needs:</b> anyone who needs a seat near the door, step-free access or space for a wheelchair.</li>
          <li><b>Supplier meals:</b> how many and where they’ll eat.</li>
        </ul>
        <p>Then send a final copy after any late changes, and bring a spare printout on the day for your coordinator.</p>
        <h2>Printing your table plan on A4</h2>
        <p>The print button prints your table plan on A4: a title, one block per table with its seat count, and anyone not yet seated. Empty seats print as lines, so before you’ve seated anyone it prints as a blank table plan template to fill in by hand. Add your tables and set the seats on each first.</p>
        <p>The plan saves in this browser. Save it to a free Toast Roll event to open it on your phone and your partner’s, with an admin code instead of a password.</p>
        <Faq items={SEAT_UK_FAQ} />
        <h2>Table plan done? Put a QR code on every table.</h2>
        <p>Guests have their phones out all through the wedding breakfast and the speeches. A <Link to="/wedding-photo-qr-code">wedding photo QR code</Link> on each table collects every photo and video they take into one album, with no app and original files, for $39 once. Planning the day as well? See the <Link to="/wedding-order-of-the-day">wedding order of the day template</Link>.</p>
      </SeatingPage>
    ),
  },
  '/wedding-photo-qr-code': {
    title: 'Wedding Photo QR Code for Guests · Toast Roll',
    description: 'Wedding photo QR code: guests scan a card on their table and upload photos and videos to one album. No app, original files, unlimited guests. $39 once.',
    faq: QR_FAQ,
    updated: '2026-11-20',
    ld: [{ '@type': 'HowTo', name: 'How to set up a wedding photo QR code', image: `${SITE}/guides/wedding-qr-table-card.webp`,
      step: QR_STEPS.map(([name, text], i) => ({ '@type': 'HowToStep', position: i + 1, name, text })) }],
    render: () => (
      <Page eyebrow="Wedding QR code" h1="Wedding photo QR code: get every guest’s photos">
        <p className="lead">A wedding photo QR code is a small printed code on each table that opens an upload page on a guest’s phone. They scan it with the camera, choose their photos and videos, and everything lands in one album for you. With Toast Roll there’s no app and no account for guests, files stay original, and it costs $39 once per wedding, or $79 with the full day planner.</p>
        <figure className="guide-fig">
          <img src="/guides/wedding-qr-table-card.webp" width="480" height="528" alt="A Toast Roll table card for Tim and Kylie: their names, a QR code with T&K in the middle, the words Scan to share your photos, and a short link underneath." />
          <figcaption className="note">The table card from our <Link to="/sample-album">sample album</Link>. Scan it with your phone to try the guest page.</figcaption>
        </figure>
        <h2>How a wedding photo QR code works</h2>
        <p>The QR code holds a link. When a guest points their phone camera at it, the phone offers to open that link, and your wedding’s upload page opens in their browser. There’s one code per wedding, so the same card goes on every table, at the bar and anywhere else guests gather. Anyone whose camera won’t scan can type the short link printed under the code: toastroll.com/e/ followed by an 8-character code.</p>
        <p>On an iPhone, the built-in Camera app reads QR codes. On Android, most phones read them from the camera app or from Google Lens. The upload page runs in Safari, Chrome and other phone browsers, so nobody downloads anything and nobody makes an account.</p>
        <h2>A wedding photo sharing app with no download</h2>
        <p>People often search for a wedding photo sharing app, but for guests the best app is one they never have to install. A QR code opens a web page, not an app store, so there’s nothing to download, no account to make and no storage space used on anyone’s phone. The upload page works like any website: it opens in the browser the phone already has, it works the same on iPhone and Android, and it’s gone when the guest closes the tab.</p>
        <p>That matters most for the guests who take the photos you’ll treasure later: grandparents, an aunt with an older phone, friends who don’t use social media. Every extra step, from finding an app to choosing a password, is a point where someone gives up. With a QR code, the steps are scan, choose, upload. Comparing apps? See <Link to="/compare">wedding photo sharing apps compared</Link>.</p>
        <p>Still deciding on a method? See <Link to="/how-to-collect-wedding-photos-from-guests">how to get photos from guests</Link>, five ways compared. The same QR approach works for <Link to="/how-to-collect-photos-from-a-group">other events</Link> too, such as birthdays, reunions and trips.</p>
        <h2>How to set it up</h2>
        <ol>{QR_STEPS.map(([name, text]) => <li key={name}><b>{name}.</b> {text}</li>)}</ol>
        <h2>What guests see when they scan</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-qr-guest-upload-page.webp" width="600" height="1262" loading="lazy" alt="The guest upload page on a phone: You’re at Tim and Kylie, a Choose photos and videos button, and the album of photos other guests have added." />
            <figcaption className="note">The page that opens when a guest scans.</figcaption>
          </figure>
          <ol>
            <li><b>Your names</b> and one big “Choose photos and videos” button.</li>
            <li><b>Their photo library opens.</b> They pick as many photos and videos as they like in one go.</li>
            <li><b>Uploads show progress</b> and carry on if the guest closes the page or their phone locks, once they open it again.</li>
            <li><b>They can add their name</b> so you know who took what. It’s optional.</li>
            <li><b>If you let guests view the album,</b> they see everyone’s photos underneath, which tends to prompt more uploads.</li>
          </ol>
        </div>
        <p>Photos can be up to 50 MB each and videos up to 3 minutes (1 GB). iPhone HEIC photos are accepted as they are. Nothing is compressed: you get the original files, the same ones that are on the guest’s phone.</p>
        <h2>What you see afterwards</h2>
        <div className="guide-two">
          <figure className="guide-fig">
            <img src="/guides/wedding-qr-couple-album.webp" width="600" height="1231" loading="lazy" alt="The couple’s album view: Tim and Kylie’s album, 6 photos with 1 hidden from guests, a Download all button and the photo grid." />
            <figcaption className="note">Your album, with one photo hidden from guests.</figcaption>
          </figure>
          <ul>
            <li>Every photo and video in one place, with the guest’s name where they added one.</li>
            <li>Filter by guest to see everything one person took.</li>
            <li>Hide a photo from guests, or delete it.</li>
            <li>Turn album viewing off for guests, so only the two of you see the photos.</li>
            <li><b>Download all</b> saves everything as ZIP files, one folder per guest.</li>
            <li>Put a <Link to="/live-wedding-slideshow">live wedding slideshow</Link> on a venue screen so new photos appear as guests upload them.</li>
          </ul>
        </div>
        <h2>Before and after the wedding day</h2>
        <p>Some couples use the album as their guest book too: guests add photos and short video messages instead of signing a page. For more ideas, see these <Link to="/blog/wedding-guest-book-alternatives">wedding guest book alternatives</Link>. The album stays open for a year, so the same code works for the whole celebration. Before the wedding, the same code can open a <Link to="/wedding-guest-information-page">wedding guest information page</Link> with the schedule, dress code and travel details. Put it on the table at the rehearsal dinner or welcome drinks, the morning-after brunch, or the second party for friends who couldn’t travel, and every photo lands in the same album. Guests who come home and find more photos on their phone weeks later can still add them with the short link.</p>
        <h2>Where to put the QR code at a wedding</h2>
        <ul>
          <li><b>On every table.</b> Guests are seated with their phones out during dinner and the speeches. One sign by the door gets walked past.</li>
          <li><b>At the bar and the photo booth,</b> where people wait and take pictures anyway. Give them something to do with a few <Link to="/wedding-photo-ideas-for-guests">wedding photo ideas for guests</Link>.</li>
          <li><b>On the welcome sign</b> or the seating plan, so guests see it on arrival.</li>
          <li><b>On the back of the menu or order of service.</b></li>
          <li><b>In a message the morning after.</b> That’s when guests scroll through what they took. Send the short link with a thank-you.</li>
        </ul>
        <h2>Printing tips</h2>
        <ul>
          <li>Print the table cards from your dashboard: four to a page on A4 or Letter, each with your names, the code and the short link.</li>
          <li>A common rule of thumb is to print a QR code at least 2.5 cm (1 inch) wide for scanning at arm’s length. The code on our cards is well above that.</li>
          <li>Matte card avoids glare under venue lights and candles.</li>
          <li>Keep the code dark on a light background, and keep the white margin around it. Phones read that contrast most reliably.</li>
          <li>Test a printed card, not your screen, with one iPhone and one Android phone.</li>
        </ul>
        <h2>QR album vs Google Photos, iCloud and WhatsApp</h2>
        <p>Free tools work well when every guest is on the same platform. At a mixed wedding, the sticking point is usually who can add photos and what they have to sign in to first.</p>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th></th><th>Toast Roll QR</th><th>Google Photos</th><th>iCloud Shared Album</th><th>WhatsApp group</th></tr></thead>
          <tbody>
            <tr><th scope="row">Who can add photos</th><td>Anyone with a phone camera</td><td>Guests signed in to a Google Account</td><td>Invited guests with an Apple Account on an Apple device</td><td>Members of the group</td></tr>
            <tr><th scope="row">App or sign-in</th><td>None</td><td>Google sign-in to add</td><td>Apple Account and an invite</td><td>WhatsApp installed</td></tr>
            <tr><th scope="row">Limits</th><td>Unlimited guests, 100 GB fair use</td><td>20,000 items per album</td><td>100 subscribers, 5,000 items</td><td>Compresses media unless sent in HD or as a document</td></tr>
            <tr><th scope="row">Price</th><td>$39 once</td><td>Free</td><td>Free</td><td>Free</td></tr>
          </tbody>
        </table></div>
        <p>The details, with dates checked: <Link to="/google-photos-shared-album-wedding">Google Photos shared album for a wedding</Link> · <Link to="/icloud-shared-album-wedding">iCloud Shared Album for wedding photos</Link> · <Link to="/whatsapp-wedding-photos">WhatsApp for wedding photos</Link> · <Link to="/how-to-collect-wedding-photos-from-guests">all the ways to collect guest photos</Link>.</p>
        <Faq items={QR_FAQ} />
        <p>Need a code for your wedding website or RSVP too? Use the <Link to="/tools/wedding-qr-code-generator">free wedding QR code generator</Link>, or see <Link to="/blog/best-free-wedding-qr-code-generators">the best free QR code generators compared</Link>.</p>
        <p>Comparing QR photo apps? See <Link to="/compare">wedding photo apps compared</Link>, or the <Link to="/compare/wedibox-alternative">Wedibox</Link>, <Link to="/compare/guestpix-alternative">GuestPix</Link> and <Link to="/compare/kululu-alternative">Kululu</Link> alternatives. Want a hashtag for the posts as well? Try the <Link to="/tools/wedding-hashtag-generator">wedding hashtag generator</Link>.</p>
        <Cta text="Create your wedding, free" />
      </Page>
    ),
  },
  '/live-wedding-slideshow': {
    title: 'Live Wedding Slideshow App: QR Photo Wall · Toast Roll',
    description: 'Put a live wedding photo slideshow on a venue TV or projector: guests scan a QR code, upload from their browser, and appear on the big screen in seconds.',
    render: () => (
      <Page eyebrow="Guide" h1="Live wedding photo slideshow: put guest photos on the big screen.">
        <p className="lead">Even with a QR code on every table, half the guests at a wedding forget to upload on the night. A live slideshow fixes that: when guests see their friends’ photos go up on a TV or projector with a QR code beside them, everyone scans to add theirs.</p>
        <p>The live venue slideshow is included in Toast Roll’s Photos ($39 once) and Full wedding ($79 once) plans.</p>
        <h2>How it works</h2>
        <ol>
          <li><b>Turn on the slideshow in your dashboard.</b> In the guest QR panel, tap <b>Turn on slideshow</b> to create a private venue screen link (<code>toastroll.com/show/…</code>). If you turn it on before printing, your printable <Link to="/wedding-photo-qr-code">QR table cards</Link> read “Scan to get your photos on the big screen”.</li>
          <li><b>Open the link on a venue laptop.</b> Plug a laptop into the venue TV or projector, open the link (no sign-in needed), and press <b>Full screen</b>. The page keeps the screen awake and hides the cursor after three seconds.</li>
          <li><b>Guests scan and look up.</b> All night the screen shows your photos and muted videos on a loop alongside your QR code, “Scan to put your photos up here”, and a live photo and guest count.</li>
          <li><b>New uploads jump the queue.</b> The screen checks for new uploads every 15 seconds. Up to three new photos per guest go up next with a “Just added” badge and the guest’s name, while their phone tells them: “Look up. You’re on the big screen in a few seconds.”</li>
        </ol>
        <h2>Moderation and privacy</h2>
        <ul>
          <li><b>Hide from your phone in seconds.</b> Every non-hidden photo in your album appears on the screen. If someone uploads a blurry shot or a duplicate, tap <b>Hide</b> in your dashboard and it leaves the screen within 15 seconds.</li>
          <li><b>One guest can’t flood the screen.</b> If a guest uploads 20 photos at once, up to three go up next as “Just added” and the rest join the normal loop.</li>
          <li><b>Private link.</b> The venue screen uses its own 20-character link, separate from your admin code and guest upload link. Turning the slideshow off invalidates the link immediately.</li>
        </ul>
        <h2>Venue setup checklist</h2>
        <ul>
          <li>Plug the laptop into power and set it never to sleep.</li>
          <li>Connect to HDMI or AirPlay near the bar, reception entrance or dance floor where guests gather between courses.</li>
          <li>Upload 5–10 engagement or getting-ready photos before the reception starts so the screen isn’t empty when the first guests walk in.</li>
        </ul>
        <p>Comparing live slideshow apps? See <Link to="/kululu-vs-guestpix">Kululu vs GuestPix</Link>, <Link to="/wedibox-vs-guestpix">Wedibox vs GuestPix</Link>, or <Link to="/compare">all wedding photo apps compared</Link>.</p>
        <Cta text="Create your wedding album" />
      </Page>
    ),
  },
  '/how-to-collect-wedding-photos-from-guests': {
    title: 'How to Collect Wedding Photos From Guests (5 Ways)',
    description: 'The best way to collect wedding photos from guests, plus four other ways: shared albums, hashtags, email and apps. What works, what gets lost, the costs.',
    faq: COLLECT_FAQ,
    updated: '2026-12-07',
    render: () => (
      <Page eyebrow="Guide" h1="The best way to collect wedding photos from guests">
        <p className="lead">The easiest way to collect wedding photos from guests is a QR code on each table that opens an upload page in the phone’s browser: no app, no account, original quality. Here are the five common methods and where each one loses photos.</p>
        <p><Link to="/sample-album">See a sample album</Link>: the table card, the guest page and the couple’s album, with no sign-up.</p>
        <h2>The five ways at a glance</h2>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th>Method</th><th>Guests install an app?</th><th>Guests sign in?</th><th>Original quality?</th></tr></thead>
          <tbody>{([
            ['Google Photos shared album', 'No, it opens in the browser', 'Yes, a Google Account to add photos', 'Not covered in our guide'],
            ['iCloud Shared Album', 'Only Apple devices can add photos', 'Yes, an Apple Account, invited by you', 'Legacy albums: 2048-pixel copies'],
            ['Wedding hashtag', 'A social app', 'Yes, and they must post publicly', 'No, social-media compression'],
            ['Email or text', 'No', 'No', 'Compressed unless sent as HD or a document'],
            ['Wedding photo app', 'Yes, for apps like WedShoots', 'Varies by app', 'Varies by app'],
            ['QR code to a web upload page', 'No', 'No', 'Yes, the original files'],
          ] as [string, string, string, string][]).map(([k, a, b, c]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody>
        </table></div>
        <h2>1. A shared Google Photos or iCloud album</h2>
        <p>Free and familiar. But guests need the right account (iCloud shared albums suit iPhone users best), many won’t sign in at a wedding, and legacy iCloud shared albums store reduced-resolution copies. See our <Link to="/google-photos-shared-album-wedding">Google Photos guide</Link>, <Link to="/icloud-shared-album-wedding">iCloud shared album guide</Link> and <Link to="/google-drive-wedding-photos">Google Drive guide</Link>.</p>
        <h2>2. A wedding hashtag</h2>
        <p>Only catches what guests post publicly, at social-media compression. Private accounts and photos people don’t want to post never reach you. Still want one for the posts? The <Link to="/tools/wedding-hashtag-generator">free wedding hashtag generator</Link> makes ideas from your names.</p>
        <h2>3. “Email or text us your photos”</h2>
        <p>Works for close family. Everyone else forgets, and messaging apps compress photos and videos unless guests pick HD or send files as documents. See our <Link to="/whatsapp-wedding-photos">WhatsApp for wedding photos guide</Link>.</p>
        <h2>4. A wedding photo app</h2>
        <p>Apps like WedShoots are free but ask every guest to install an app. Uptake drops at each extra step, especially with older guests.</p>
        <h2>5. A QR code that opens a web upload page</h2>
        <p>Guests scan, pick photos and upload in the browser. Nothing to install, no sign-up, original files. This is how Toast Roll, Wedibox, GuestPix, WedUploader and POV work; they differ on price, limits and how long photos are kept (see our comparisons below).</p>
        <h2>Tips that get you more photos</h2>
        <ul>
          <li>Put a QR on every table, not one sign at the entrance.</li>
          <li>Put a <Link to="/live-wedding-slideshow">live wedding slideshow</Link> on a venue TV or projector so guests see their photos appear on the big screen.</li>
          <li>Have the MC mention it once, after the speeches.</li>
          <li>Give guests something to shoot: <Link to="/wedding-photo-ideas-for-guests">fun group poses</Link> on the table card or the upload page.</li>
          <li>Send the link again the morning after: that’s when guests look through what they took.</li>
          <li>Let guests see the album. Seeing others’ photos prompts people to add theirs.</li>
        </ul>
        <h2>Sharing the photos back with guests</h2>
        <p>Guests usually want to see everyone else’s photos too. With Toast Roll you choose: turn guest viewing on and anyone with your wedding’s code can browse the album, or turn it off so only you can. Download all saves every photo and video as ZIP files, one folder per guest. The <Link to="/wedding-photo-qr-code">wedding photo QR code</Link> page has the details.</p>
        <Faq items={COLLECT_FAQ} />
        <p>Want guests to leave messages too? See our <Link to="/blog/wedding-guest-book-alternatives">wedding guest book alternatives</Link>, or more ideas on the <Link to="/blog">Toast Roll blog</Link>.</p>
        <p>Not a wedding? See <Link to="/how-to-collect-photos-from-a-group">how to collect photos from a group</Link>. Planning the schedule too? See our <Link to="/wedding-day-timeline-template">wedding day timeline template</Link>.</p>
        <h2>Compare</h2>
        <VsLinks />
        <Cta />
      </Page>
    ),
  },
  '/google-photos-shared-album-wedding': {
    title: 'Google Photos Shared Album for a Wedding · Toast Roll',
    description: 'How to set up a Google Photos shared album for your wedding, whether a QR code can open it, what guests need to add photos, and the limits to know first.',
    render: () => (
      <Page eyebrow="Guide" h1="Using a Google Photos shared album for your wedding.">
        <p className="lead">A Google Photos shared album is free, and many guests already have the app. It works well for a small, tech-comfortable crowd. Here’s how to set one up, what guests need, and where it gets tricky at a wedding.</p>
        <h2>How to set it up</h2>
        <ol>
          <li>In Google Photos, create a new album and name it, for example “Priya &amp; Tom’s wedding”.</li>
          <li>Tap <b>Share</b>, then <b>Create link</b> (on iPhone: <b>Get link</b>).</li>
          <li>Open <b>More › Options</b> and turn on <b>Collaborate</b>, so guests can add photos, not just view them.</li>
          <li>Put the link somewhere guests will see it: a QR code on the tables, the order of service, or a message the morning after.</li>
          <li>Afterwards, download the photos you want to keep. Then turn Collaborate off so the album stops changing, or turn off <b>More › Sharing › Link sharing</b> to close it completely.</li>
        </ol>
        <h2>What guests have to do</h2>
        <ul>
          <li>Open the link. Google says anyone with the link can view the album.</li>
          <li>To add photos, they sign in with a Google Account, tap <b>Add photos</b> and pick from their camera roll. When we tested on an iPhone (private Safari tab, signed out, October 5, 2026), Google asked us to sign in.</li>
          <li>On an iPhone without the Google Photos app: open the link in Safari, sign in to Google, then tap Add photos.</li>
          <li>That sign-in step is where we’d expect many guests to give up mid-reception.</li>
        </ul>
        <h2>Limits to know</h2>
        <ul>
          <li><b>The sign-in step.</b> Guests who want to add photos need a Google Account and must be signed in (we tested this). It’s a common reason fewer guests contribute than you’d hope.</li>
          <li><b>20,000 items per album.</b> That’s plenty for most weddings, but a big one with lots of video can get close.</li>
          <li><b>The link is the key.</b> Anyone who has it can view. Removing a person from the album doesn’t stop someone with the link from viewing; to block it, turn link sharing off and on to make a new link.</li>
        </ul>
        <h2>Can a QR code open a Google Photos album?</h2>
        <p>Yes. A QR code can hold any web address, including the album’s share link, so guests scan it and the album opens for viewing. To add photos they still have to sign in with a Google Account, as above. Make the code with the free <Link to="/tools/wedding-qr-code-generator">wedding QR code generator</Link>, and print the link under it for anyone who can’t scan.</p>
        <h2>When Google Photos is the right choice</h2>
        <p>Small weddings where most guests use Android or already have Google Photos, and you’re happy to send the link around yourself.</p>
        <h2>When a QR album is easier</h2>
        <p>When you have mixed iPhone and Android guests or older guests, or you don’t want anyone to sign in. Toast Roll’s table QR opens an upload page in any phone browser: no app, no account, original files, and you download everything in one go. It’s $39 once.</p>
        <p><Link to="/google-drive-wedding-photos">Google Drive for wedding photos</Link> · <Link to="/icloud-shared-album-wedding">iCloud shared album for a wedding</Link> · <Link to="/whatsapp-wedding-photos">WhatsApp for wedding photos</Link> · <Link to="/how-to-collect-wedding-photos-from-guests">How to collect wedding photos from guests</Link> · <Link to="/compare">Compare wedding photo apps</Link></p>
        <p className="note">Google Photos features checked October 5, 2026, from Google’s help pages.</p>
        <Cta />
      </Page>
    ),
  },
  '/vs/zola': planner('/vs/zola'),
  '/vs/the-knot': planner('/vs/the-knot'),
  '/vs/joy': planner('/vs/joy'),
  '/vs/bridebook': planner('/vs/bridebook'),
  '/compare/wedibox-alternative': {
    title: 'Wedibox Alternative: Toast Roll vs Wedibox',
    description: 'Looking for a Wedibox alternative? Toast Roll is $39 once: unlimited guests, no app, original files, plus free seating, budget and day plan. Compared.',
    faq: WEDIBOX_FAQ,
    render: () => <Versus path="/compare/wedibox-alternative" name="Wedibox" faq={WEDIBOX_FAQ} h1="Wedibox alternative: Toast Roll vs Wedibox" url="https://www.wedibox.com/pricing" checked="November 20, 2026"
      intro="Toast Roll and Wedibox both let guests upload wedding photos by scanning a QR code, with no app. If you’re looking for a Wedibox alternative, the main differences are price, how long guests can upload, and what else comes in the box."
      rows={[
        ['Price', US.price, 'Free (50 uploads), $49 Wedding, $79 All-In-One, $29 Embed; one-time'],
        ['Guest app or account', US.app, 'No app; QR code'],
        ['Uploads', 'Unlimited guests, photos and videos', 'Unlimited on paid plans'],
        ['Upload window', 'Until the album closes (about a year)', '3 months ($29 Embed), 6 months ($49) or 1 year ($79)'],
        ['Storage', US.time, '1 year ($29 Embed, $49 Wedding) or 2 years ($79 All-In-One)'],
        ['Quality', US.quality, 'Original-quality ZIP'],
        ['Live slideshow', 'Yes, included', 'Yes, on Wedding and All-In-One'],
        ['Seat planner', US.planner, 'Live seating chart on $79 All-In-One; not on Free or $49 Wedding'],
      ]}
      fit="you want unlimited uploads for a year at the lowest one-time price ($39), plus a free seat planner, budget and day plan in the same place."
      them="you want a free tier for a small event, an audio guestbook on a cheaper plan, RSVPs with meal choices, or two years of storage."
      why={<>
        <h2>Why couples look for a Wedibox alternative</h2>
        <p>Wedibox is a good product, and it does more than photos: a wedding website, an audio guestbook on the Wedding plan, and RSVPs and a live seating chart on All-In-One. The reasons people compare it with others usually come down to three things on its <a href="https://www.wedibox.com/pricing" rel="nofollow noopener">pricing page</a>:</p>
        <ul>
          <li><b>The free plan stops at 50 guest uploads.</b> That’s less than one photo per guest at a 60-guest wedding.</li>
          <li><b>Uploads close on a timer.</b> The $49 Wedding plan accepts uploads for 6 months, and the $29 Embed plan for 3. Toast Roll stays open for uploads for a year for $39.</li>
          <li><b>Seating is on the top plan only.</b> Wedibox’s live seating chart comes with the $79 All-In-One plan. Toast Roll’s seating chart, budget and day plan are free on every wedding.</li>
          <li><b>The audio guestbook needs the Wedding plan.</b> Toast Roll’s voice notes come with the $79 Full wedding: an <Link to="/audio-guestbook-alternative">audio guestbook alternative</Link> on guests’ own phones, with no handset.</li>
        </ul>
        <h2>How Toast Roll works at a wedding</h2>
          <ol>
            <li><b>Create your wedding</b> for free. Budget, seating chart and day plan are free with no time limit.</li>
            <li><b>Open the album</b> for $39 once. Full refund any time before the first guest photo arrives.</li>
            <li><b>Print the table cards</b>, four to a page on A4 or Letter. Each has your names, a QR code and a short link.</li>
            <li><b>Guests scan and upload</b> from their phone’s browser: no app, no account, original files, videos up to 3 minutes.</li>
            <li><b>Download everything</b> as ZIP files, one folder per guest. The album stays open for 365 days after your wedding or payment, whichever is later.</li>
          </ol>
          <p>See it first: the <Link to="/sample-album">sample album</Link> shows the table card, the guest page and your view. Want a code for your website or RSVP too? Try the <Link to="/tools/wedding-qr-code-generator">free wedding QR code generator</Link>.</p>
          <h2>Beyond the photos</h2>
          <p>Toast Roll started as a wedding planner, so every wedding gets a free budget with payment reminders, a seating chart that prints one block per table, and a day plan. The Full wedding ($79 once) adds a phone page for each supplier in their own language, music cues for the DJ, must-take photos for the photographer, one-tap running-late updates that move the rest of the day, rain and wind warnings with a plan B, Replay of every guest photo, video and voice note under its moment, and a private link so Claude can read and edit your plan. Already bought Photos? The upgrade is $40.</p>
        <h2>Switching from Wedibox</h2>
        <p>If you haven’t printed anything yet, switching is just a new set of table cards. If guests have already uploaded to Wedibox, download those photos first (Wedibox offers an original-quality ZIP), then point new guests at your Toast Roll cards. Toast Roll doesn’t import from other services.</p>
      </>}
      extra={<p>Choosing between Wedibox and GuestPix? See <Link to="/wedibox-vs-guestpix">Wedibox vs GuestPix</Link>.</p>} />,
  },
  '/compare/pov-alternative': {
    title: 'POV Camera Alternative for Weddings · Toast Roll',
    description: 'A POV camera alternative for weddings: guests share every photo and video they take, not a set number of shots. No app and unlimited guests for $39 once.',
    faq: POV_FAQ,
    render: () => <Versus path="/compare/pov-alternative" name="POV" faq={POV_FAQ} h1="POV camera alternative for weddings" url="https://pov.camera/pricing" checked="November 20, 2026"
      intro="POV turns guests’ phones into disposable cameras: the host chooses how many photos each person takes and when they’re revealed, and the price depends on your guest count. Toast Roll is the other approach: guests share the photos and videos they already took, as many as they like, for a flat $39."
      rows={[
        ['Price', US.price, 'Free up to 10 guests; price depends on guest count'],
        ['Guest app or account', US.app, 'No download: App Clip on iPhone, web on Android'],
        ['Photos per guest', 'Unlimited, from their camera roll', 'Set by the host'],
        ['When photos appear', 'As soon as they upload', 'When the host chooses to reveal them'],
        ['Video', US.video, 'Not mentioned'],
        ['Storage', US.time, 'Not listed'],
        ['Seat planner', US.planner, 'Not listed'],
      ]}
      fit="you have a bigger guest list, want the photos guests took on their own cameras (including video), or want one flat price."
      them="you want the disposable-camera game itself, with limited shots and a reveal later, or your event is 10 guests or fewer."
      why={<>
        <h2>Why couples look for a POV alternative</h2>
        <p>POV is fun, and the disposable-camera idea is the point. People who look for an alternative usually want something different, based on what <a href="https://pov.camera/" rel="nofollow noopener">POV describes</a>:</p>
        <ul>
          <li><b>They want every photo, not a fixed number.</b> With POV, the host sets how many photos each person takes. Guests already take dozens of photos on their own camera app; Toast Roll collects those, at original quality.</li>
          <li><b>They want video.</b> POV’s pages talk about photos. Toast Roll takes videos up to 3 minutes (1 GB) each.</li>
          <li><b>They want one price.</b> POV is free up to 10 guests, and the price then depends on guest count. Toast Roll is $39 for the whole wedding, however many guests come.</li>
        </ul>
        <p>You can also use both: a POV camera for the fun of it during the party, and a Toast Roll QR on every table for the photos people take anyway.</p>
        <h2>Which to choose for your wedding</h2>
        <p>Ask what you want to end up with. If it’s a handful of playful, unfiltered shots that everyone sees together the next morning, the disposable-camera format is the whole appeal, and POV does it well. If it’s the full record of the day from every angle, including the videos of the first dance and the speeches that guests film anyway, you want the photos already on their phones, as many as they took, at full quality. That’s what a QR album is for.</p>
        <h2>How Toast Roll works at a wedding</h2>
          <ol>
            <li><b>Create your wedding</b> for free. Budget, seating chart and day plan are free with no time limit.</li>
            <li><b>Open the album</b> for $39 once. Full refund any time before the first guest photo arrives.</li>
            <li><b>Print the table cards</b>, four to a page on A4 or Letter. Each has your names, a QR code and a short link.</li>
            <li><b>Guests scan and upload</b> from their phone’s browser: no app, no account, original files, videos up to 3 minutes.</li>
            <li><b>Download everything</b> as ZIP files, one folder per guest. The album stays open for 365 days after your wedding or payment, whichever is later.</li>
          </ol>
          <p>See it first: the <Link to="/sample-album">sample album</Link> shows the table card, the guest page and your view. Want a code for your website or RSVP too? Try the <Link to="/tools/wedding-qr-code-generator">free wedding QR code generator</Link>.</p>
          <h2>Beyond the photos</h2>
          <p>Toast Roll started as a wedding planner, so every wedding gets a free budget with payment reminders, a seating chart that prints one block per table, and a day plan. The Full wedding ($79 once) adds a phone page for each supplier in their own language, music cues for the DJ, must-take photos for the photographer, one-tap running-late updates that move the rest of the day, rain and wind warnings with a plan B, Replay of every guest photo, video and voice note under its moment, and a private link so Claude can read and edit your plan. Already bought Photos? The upgrade is $40.</p>
      </>} />,
  },
  '/compare/kululu-alternative': {
    title: 'Kululu Alternative: Toast Roll vs Kululu',
    description: 'Looking for a Kululu alternative? Toast Roll is $39 once for unlimited uploads, no app and an album open for a year, plus free wedding planning. Compared.',
    faq: KULULU_FAQ,
    render: () => <Versus path="/compare/kululu-alternative" name="Kululu" faq={KULULU_FAQ} h1="Kululu alternative: Toast Roll vs Kululu" url="https://www.kululu.com/pricing" checked="October 4, 2026 (prices) and November 20, 2026 (plans)"
      intro="Toast Roll and Kululu both collect wedding photos from a QR code, with no app for guests. If you’re looking for a Kululu alternative, the difference is mostly limits: Kululu’s Plus plan is aimed at events with up to 100 guests and about 500 photos, and its Pro plan removes the upload limit."
      rows={[
        ['Price', US.price, 'Free, Plus and Pro. In October: Plus $39, Pro $99, one-time, excluding taxes'],
        ['Guest app or account', US.app, 'No app; QR code or link'],
        ['Uploads', 'Unlimited guests, photos and videos', 'Plus: up to about 500 photos; Pro: no upload limit'],
        ['Upload window', 'Until the album closes (about a year)', 'Starts automatically around the event date (in October: 1 month on Plus, 3 on Pro)'],
        ['Storage', US.time, 'In October: 3 months (Plus) or 1 year (Pro)'],
        ['Quality', US.quality, 'Original quality on paid plans'],
        ['Live slideshow', 'Yes, included', 'Yes, the Live Photo Wall, on every plan'],
        ['Works with Claude; AI drafts supplier call times', 'Yes, Full wedding', 'Not listed'],
        ['Seat planner', US.planner, 'Not listed'],
      ]}
      fit="you want a year of unlimited uploads for $39, time for guests to add photos they find weeks later, and a free seat planner."
      them="you want custom branding or moderation tools, and a shorter upload window is fine."
      why={<>
        <h2>Why couples look for a Kululu alternative</h2>
        <p>Kululu’s live photo wall is on every plan, and its Pro plan adds moderation. People comparing it usually hit one of these, from its <a href="https://www.kululu.com/pricing" rel="nofollow noopener">pricing page</a>:</p>
        <ul>
          <li><b>The Plus plan has a photo ceiling.</b> Kululu says Plus suits events of up to 100 guests with no more than 500 photos. That’s 5 photos per guest at a 100-guest wedding.</li>
          <li><b>The upload window is short.</b> Kululu starts the active time automatically around your event date. When we checked in October it was 1 month on Plus and 3 on Pro, which misses photos guests send after they get home.</li>
          <li><b>Removing the limit means the top plan.</b> Pro removes the upload limit; in October it was $99. Toast Roll has no upload cap for $39.</li>
        </ul>
        <h2>How Toast Roll works at a wedding</h2>
          <ol>
            <li><b>Create your wedding</b> for free. Budget, seating chart and day plan are free with no time limit.</li>
            <li><b>Open the album</b> for $39 once. Full refund any time before the first guest photo arrives.</li>
            <li><b>Print the table cards</b>, four to a page on A4 or Letter. Each has your names, a QR code and a short link.</li>
            <li><b>Guests scan and upload</b> from their phone’s browser: no app, no account, original files, videos up to 3 minutes.</li>
            <li><b>Download everything</b> as ZIP files, one folder per guest. The album stays open for 365 days after your wedding or payment, whichever is later.</li>
          </ol>
          <p>See it first: the <Link to="/sample-album">sample album</Link> shows the table card, the guest page and your view. Want a code for your website or RSVP too? Try the <Link to="/tools/wedding-qr-code-generator">free wedding QR code generator</Link>.</p>
          <h2>Beyond the photos</h2>
          <p>Toast Roll started as a wedding planner, so every wedding gets a free budget with payment reminders, a seating chart that prints one block per table, and a day plan. The Full wedding ($79 once) adds a phone page for each supplier in their own language, music cues for the DJ, must-take photos for the photographer, one-tap running-late updates that move the rest of the day, rain and wind warnings with a plan B, Replay of every guest photo, video and voice note under its moment, and a private link so Claude can read and edit your plan. Already bought Photos? The upgrade is $40.</p>
        <p className="note">Kululu’s pricing page didn’t show prices when we checked on November 20, 2026, so the prices here are from October 4, 2026. The plan descriptions were checked on November 20.</p>
      </>}
      extra={<p>Choosing between Kululu and GuestPix? See <Link to="/kululu-vs-guestpix">Kululu vs GuestPix</Link>.</p>} />,
  },
  '/compare/guestpix-alternative': {
    title: 'GuestPix Alternative: Toast Roll vs GuestPix',
    description: 'Looking for a GuestPix alternative? Toast Roll is $39 once: unlimited guests and uploads, no app, an album open for a year, plus free planning. Compared.',
    faq: GUESTPIX_FAQ,
    updated: '2026-11-20',
    render: () => <Versus path="/compare/guestpix-alternative" name="GuestPix" faq={GUESTPIX_FAQ} h1="GuestPix alternative: Toast Roll vs GuestPix" url="https://guestpix.com/weddings-pricing/" checked="November 20, 2026"
      intro="Toast Roll and GuestPix are both one-time-payment QR photo albums for weddings, and neither asks guests to install an app or register. If you’re looking for a GuestPix alternative, the difference is mostly how long guests can upload for the price: GuestPix’s $49 Classic plan accepts uploads for 3 months, and a 12-month window is on its $89 Signature plan. Toast Roll is $39 for a year."
      rows={[
        ['Price', US.price, 'Free preview, Classic $49, Signature $89, Signature Bundle $119; one-time'],
        ['Guest app or account', US.app, 'No app, no guest registration'],
        ['Uploads', 'Unlimited guests, photos and videos', 'Unlimited photos and videos; up to 1,000 guests per event under fair use'],
        ['Upload window', 'Until the album closes (about a year)', '3 months (Classic), 12 months (Signature) or 24 months (Bundle); free preview 30 days'],
        ['Hosting', US.time, '12 months from the event (Classic, Signature); 24 months from purchase (Bundle)'],
        ['Video', US.video, 'Yes; no length limit listed'],
        ['Guestbook', 'No separate guestbook; guests can upload video messages', 'Written and video guestbook on every paid plan'],
        ['Live slideshow', 'Yes, included', 'Yes, photos and videos, on every paid plan'],
        ['Refunds', 'Full refund any time before the first guest photo arrives', '14-day money-back guarantee'],
        ['Seat planner', US.planner, 'Not listed; includes a digital invitation with RSVPs'],
      ]}
      fit="you want a year of uploads for $39 without choosing between tiers, guests who can keep adding photos they find weeks later, and a free seating chart, budget and day plan."
      them="you want custom color themes and fonts, a written and video guestbook, content moderation, digital invitations with RSVPs, 180+ Canva QR templates, or three separate galleries for an engagement party, rehearsal dinner and wedding."
      why={<>
        <h2>Why couples look for a GuestPix alternative</h2>
        <p>GuestPix is a polished product with more design options than we have. People who compare it with others usually run into one of these, all from its <a href="https://guestpix.com/weddings-pricing/" rel="nofollow noopener">pricing page</a>:</p>
        <ul>
          <li><b>The free option is a preview.</b> It takes up to 50 photos with a 30-day upload window. That’s less than one photo per guest at a 60-guest wedding.</li>
          <li><b>The $49 plan closes uploads after 3 months.</b> Classic hosts the gallery for 12 months, but guests can only add photos for the first 3. A 12-month upload window means the $89 Signature plan. Toast Roll accepts uploads for a year for $39.</li>
          <li><b>Planning happens somewhere else.</b> GuestPix includes a digital invitation with RSVPs, but no seating chart or budget is listed. Toast Roll’s seating chart, budget with payment reminders and day plan are free on every wedding.</li>
        </ul>
        <h2>Which to choose for your wedding</h2>
        <p>Ask what matters more: how the gallery looks, or how long it stays open. If you want the gallery in your wedding colors and fonts, a guestbook where people write or record messages, or a separate gallery for each event of a long wedding weekend, GuestPix has more of that than Toast Roll does. If you want guests to keep adding photos for a year (many find the best ones weeks later, when they look back through their phones), at original quality, for one low price, Toast Roll is simpler.</p>
        <h2>How Toast Roll works at a wedding</h2>
          <ol>
            <li><b>Create your wedding</b> for free. Budget, seating chart and day plan are free with no time limit.</li>
            <li><b>Open the album</b> for $39 once. Full refund any time before the first guest photo arrives.</li>
            <li><b>Print the table cards</b>, four to a page on A4 or Letter. Each has your names, a QR code and a short link.</li>
            <li><b>Guests scan and upload</b> from their phone’s browser: no app, no account, original files, videos up to 3 minutes.</li>
            <li><b>Download everything</b> as ZIP files, one folder per guest. The album stays open for 365 days after your wedding or payment, whichever is later.</li>
          </ol>
          <p>See it first: the <Link to="/sample-album">sample album</Link> shows the table card, the guest page and your view. Want a code for your website or RSVP too? Try the <Link to="/tools/wedding-qr-code-generator">free wedding QR code generator</Link>, and pick a hashtag for the posts with the <Link to="/tools/wedding-hashtag-generator">wedding hashtag generator</Link>.</p>
          <h2>Beyond the photos</h2>
          <p>Toast Roll started as a wedding planner, so every wedding gets a free budget with payment reminders, a seating chart that prints one block per table, and a day plan. The Full wedding ($79 once) adds a phone page for each supplier in their own language, music cues for the DJ, must-take photos for the photographer, one-tap running-late updates that move the rest of the day, rain and wind warnings with a plan B, Replay of every guest photo, video and voice note under its moment, and a private link so Claude can read and edit your plan. Already bought Photos? The upgrade is $40.</p>
        <h2>Switching from GuestPix</h2>
        <p>If you haven’t printed anything yet, switching is just a new set of table cards. If guests have already uploaded to GuestPix, download those photos first (GuestPix lists a full-resolution ZIP download for hosts), then point new guests at your Toast Roll cards. Toast Roll doesn’t import from other services.</p>
      </>}
      extra={<p>Comparing GuestPix with others? See <Link to="/kululu-vs-guestpix">Kululu vs GuestPix</Link> or <Link to="/wedibox-vs-guestpix">Wedibox vs GuestPix</Link>.</p>} />,
  },
  '/vs/wedshoots': {
    title: 'Toast Roll vs WedShoots: No-App Alternative',
    description: 'WedShoots is free but every guest must install the app. Toast Roll works from a QR code in the phone browser for $39 once. Side-by-side comparison.',
    render: () => <Versus path="/vs/wedshoots" name="WedShoots" url="https://www.wedshoots.com/uk"
      intro="WedShoots is a free wedding album app from WeddingWire / Hitched; every guest has to download the app to add photos. Toast Roll costs $39 once and works in any phone browser from a QR code."
      rows={[
        ['Price', US.price, 'Free'],
        ['Guest app or account', US.app, 'Guests download the WedShoots app'],
        ['Video', US.video, 'Photos and videos'],
        ['Download', 'Everything as ZIPs, or straight to a folder', 'High-resolution album download'],
        ['Seat planner', US.planner, 'Separate WeddingWire / Hitched tools'],
      ]}
      fit="you want guests to upload without installing anything, especially older guests or a mixed iPhone and Android crowd."
      them="cost is the deciding factor and your guests don’t mind installing an app." />,
  },
  '/vs/weduploader': {
    title: 'WedUploader Alternative: Toast Roll vs WedUploader',
    description: 'Toast Roll vs WedUploader: standalone QR wedding photo album + free day planner vs direct Google Drive uploads. Storage, price and features compared.',
    render: () => <Versus path="/vs/weduploader" name="WedUploader" url="https://weduploader.com/pricing" checked="November 5, 2026"
      intro="Toast Roll and WedUploader both collect wedding photos and videos from a QR code in the phone browser, with no app or guest login. WedUploader sends files straight into your connected Google Drive; Toast Roll stores up to 100 GB for you for a year and includes a free wedding planner, seating chart and budget."
      rows={[
        ['Price', '$39 once (Photos) or $79 once (Full wedding with supplier pages)', 'Free basic upload collection; one-time Premium package for shared gallery, slideshow, guestbook and voicemails (price varies by currency on their pricing page)'],
        ['Guest app or account', US.app, 'No app, no guest login; QR code or link'],
        ['Where files live', 'Hosted on Toast Roll (up to 100 GB fair use per event), download as ZIPs or to a folder', 'Transferred directly into your connected Google Drive (uses your Google Drive storage quota; free Google accounts come with 15 GB)'],
        ['Uploads', 'Unlimited guests, photos (up to 50 MB) and videos (up to 3 min)', 'Unlimited guests, photos and videos, up to your available Google Drive space'],
        ['How long files stay', US.time, 'No WedUploader expiration; kept in your Google Drive according to your Google account'],
        ['Live slideshow & voicemails', 'Live slideshow included; guest voice notes on Full wedding', 'Yes, in the Premium package'],
        ['Works with Claude; AI drafts supplier call times', 'Yes, Full wedding', 'Not listed'],
        ['Seating chart', 'Included free, plus budget, day plan and supplier list', 'Paid add-on (requires purchasing the Premium package first)'],
        ['Wedding-day supplier pages', 'Full wedding ($79 once): supplier phone pages in 8 languages, running late, music cues, must-take photos and Replay', 'Not listed'],
      ]}
      fit="you don’t want guest videos filling up your personal 15 GB Google Drive mid-reception, and you want a free seating chart, budget and live wedding-day supplier timeline in the same place."
      them="you already pay for plenty of Google One storage, want files to land directly in your Google Drive folders, or want a live photo wall and audio voicemails."
      extra={<p>Wondering how plain Google Drive works at a wedding? See <Link to="/google-drive-wedding-photos">using Google Drive for wedding photos</Link>.</p>} />,
  },
  '/google-drive-wedding-photos': {
    title: 'Google Drive for Wedding Photos: Setup & Limits · Toast Roll',
    description: 'Can guests upload wedding photos to a Google Drive QR code? Why shared folders ask guests to sign in, the 15 GB limit, and no-login QR alternatives.',
    render: () => (
      <Page eyebrow="Guide" h1="Using Google Drive for wedding photos.">
        <p className="lead">Pointing a QR code at a shared Google Drive folder sounds like the easiest free way to collect wedding photos. In practice, two things trip couples up on the wedding day: the Google sign-in screen on iPhones, and the 15 GB storage cap on free Google accounts. Here is how Google Drive behaves and how to avoid lost photos.</p>
        <h2>What happens when guests scan a Google Drive QR code</h2>
        <ol>
          <li><b>Viewing vs uploading.</b> In Google Drive, sharing a folder as “Anyone with the link can view” lets guests look at files without signing in. To let people <b>add</b> files, you have to give “Editor” access.</li>
          <li><b>The sign-in wall.</b> Google Drive requires anyone uploading to a shared folder to be signed in with a Google Account. On an iPhone in Safari or the camera browser, guests who aren’t logged into Google hit a sign-in prompt—where most people stop during a reception.</li>
          <li><b>Editor access means anyone can delete.</b> In a standard shared Drive folder, “Editor” permission lets contributors move or delete other people’s uploads by mistake.</li>
        </ol>
        <h2>The 15 GB storage trap with 4K phone videos</h2>
        <p>Every free Google Account shares 15 GB across Gmail, Google Photos and Google Drive. A single one-minute 4K video from a modern iPhone or Samsung phone can be 150–400 MB. Thirty guests uploading a few videos and photos will fill a free 15 GB Drive before dessert, and once your Drive is full, every guest upload fails—and your Gmail stops receiving emails until you clear space or buy Google One.</p>
        <Cta text="Make a no-login QR album" />
        <h2>Three ways around the Google Drive limits</h2>
        <ul>
          <li><b>1. Upgrade Google One + use a Drive uploader wrapper.</b> Tools like <Link to="/vs/weduploader">WedUploader</Link> put a no-login browser upload page in front of your Google Drive. You still need enough Google One storage so your Drive doesn’t fill up.</li>
          <li><b>2. Use a Google Photos shared album.</b> Easier interface than Drive folders, though adding photos still asks guests to sign in with a Google Account. See our <Link to="/google-photos-shared-album-wedding">Google Photos wedding guide</Link>.</li>
          <li><b>3. Use a standalone QR wedding photo album.</b> Toast Roll gives you printable A4/Letter table cards with a QR code. Guests scan and upload original-quality photos and 3-minute videos in their phone browser—no Google login, no app, and up to 100 GB of hosted storage so your personal Gmail/Drive never fills up ($39 once).</li>
        </ul>
        <p><Link to="/vs/weduploader">Toast Roll vs WedUploader</Link> · <Link to="/icloud-shared-album-wedding">iCloud shared albums for weddings</Link> · <Link to="/whatsapp-wedding-photos">WhatsApp for wedding photos</Link> · <Link to="/how-to-collect-wedding-photos-from-guests">All 5 ways to collect wedding photos</Link></p>
        <p className="note">Google Drive sharing permissions and the 15 GB free account storage quota checked November 5, 2026, from Google Drive help pages.</p>
        <Cta />
      </Page>
    ),
  },
  '/icloud-shared-album-wedding': {
    title: 'iCloud Shared Album Limit: 100 People (Wedding Guide)',
    faq: ICLOUD_FAQ,
    updated: '2026-12-22',
    description: 'An iCloud Shared Album takes up to 100 subscribers; legacy albums hold 5,000 items. What that means for a wedding, Android guests and photo resolution.',
    render: () => (
      <Page eyebrow="Guide" h1="Using an iCloud Shared Album for wedding photos.">
        <p className="lead"><b>Short answer:</b> an iCloud Shared Album can have up to 100 subscribers, and only people with an Apple device can add photos. If you and your partner use iPhones, an iCloud Shared Album feels like the natural way to collect wedding photos. Before you print invitations or table signs, here are the official Apple limits—especially for Android guests, guest counts over 100, and photo resolution.</p>
        <h2>1. How many people can be in one iCloud shared album?</h2>
        <p>Apple caps a Shared Album at <b>100 subscribers</b> (and at most 200 invites sent per day). For a 120–150 guest wedding, not everyone can join the album, and you have to invite people by email or phone number rather than letting anyone scan a table QR code and upload immediately.</p>
        <h2>2. Only Apple devices can upload</h2>
        <p>You can turn on <b>Public Website</b> in iCloud Shared Album settings so anyone on Android or Windows can <i>view</i> the album in a browser. However, only people invited with an Apple Account on an iPhone, iPad or Mac can actually <b>add</b> photos and videos. Every Android guest at your wedding is locked out of uploading.</p>
        <h2>3. Resolution and storage rules (legacy vs newer iOS)</h2>
        <ul>
          <li><b>Legacy Shared Albums (created on iOS/macOS 26 or earlier):</b> Don’t count against your iCloud storage and hold up to <b>5,000 photos and videos combined</b>, but Apple shrinks photos to <b>2048 pixels</b> on the long edge and caps videos at <b>720p</b> (up to 15 minutes).</li>
          <li><b>Upgraded Shared Albums (version 27 or later):</b> Keep original full-resolution files, but every guest’s upload <b>counts against the album owner’s iCloud storage</b> (unless created as a Temporary Shared Album, which caps at 5,000 items and 100 participants).</li>
        </ul>
        <Cta text="Create a QR album for iPhone & Android" />
        <h2>When an iCloud Shared Album works well</h2>
        <p>Intimate weddings (under 80 guests), elopements, or bridal/hen parties where everyone in the group uses an iPhone and you’re happy to invite them from your contacts list.</p>
        <h2>When a table QR code is better</h2>
        <p>When your guest list mixes iPhone and Android users, has more than 100 people, or you don’t want to type 120 phone numbers into an invite list. With Toast Roll, you print a QR card for each table: any guest on iPhone or Android scans it and uploads original-quality photos and videos in their browser, with no app and no Apple Account needed ($39 once). See how a <Link to="/wedding-photo-qr-code">wedding photo QR code for guests</Link> works.</p>
        <Faq items={ICLOUD_FAQ} />
        <p><Link to="/google-photos-shared-album-wedding">Google Photos shared album guide</Link> · <Link to="/google-drive-wedding-photos">Google Drive wedding photos guide</Link> · <Link to="/whatsapp-wedding-photos">WhatsApp for wedding photos</Link> · <Link to="/compare">Compare wedding photo apps</Link></p>
        <p className="note">iCloud Shared Albums limits checked November 5, 2026, from Apple Support (support.apple.com/en-us/108916).</p>
        <Cta />
      </Page>
    ),
  },
  '/whatsapp-wedding-photos': {
    title: 'WhatsApp for Wedding Photos: Group QR & Limits · Toast Roll',
    description: 'Using a WhatsApp group or QR code to collect wedding guest photos: standard vs HD compression, chat clutter, and how to get original-quality files.',
    render: () => (
      <Page eyebrow="Guide" h1="Using WhatsApp to collect wedding photos.">
        <p className="lead">In the UK, Europe and across South Asia, WhatsApp is how friends and family already share photos—so setting up a wedding WhatsApp group or printing a group invite QR code feels effortless. Before you rely on WhatsApp as your main wedding album, here is how WhatsApp handles photo quality, group history and downloads, plus two ways to combine WhatsApp with an uncompressed QR album.</p>
        <h2>1. Standard compression vs the HD button</h2>
        <p>According to WhatsApp’s Help Center, media files uploaded to WhatsApp are compressed by default so they send quickly and use less mobile data. Guests can tap the <b>HD</b> button at the top of the screen before hitting send (or change <b>Settings › Storage and data › Media upload quality</b> to HD quality), which sends higher-resolution media with less compression, or attach photos as a <b>Document</b> (up to 2 GB) to skip image compression completely. At a wedding reception, though, most guests select 20 photos from their camera roll and tap Send without changing settings—so the copies you receive are smaller than the originals on their phones.</p>
        <h2>2. Late joiners and buried photos</h2>
        <ul>
          <li><b>New members don’t see earlier photos.</b> If guests scan a WhatsApp group QR code at the reception, they only see messages and photos posted <i>after</i> they joined.</li>
          <li><b>Phone numbers are visible to the group.</b> In a standard WhatsApp group, every member can see the phone numbers of other guests in the group list.</li>
          <li><b>Downloading 400 photos from a chat thread.</b> Photos and videos get mixed in with “Congratulations!” messages and reactions, and saving everything into one clean folder on your computer takes manual sorting.</li>
        </ul>
        <Cta text="Make a QR album for original files" />
        <h2>The best way to use WhatsApp for your wedding photos</h2>
        <p>You don’t have to choose between WhatsApp and original-quality photos. The setup that works best for most couples uses WhatsApp as the <b>reminder channel</b> rather than the storage bucket:</p>
        <ol>
          <li><b>Print table QR cards for the reception</b> that open a browser upload page (no app or login). Guests scan and upload original-quality photos and videos straight from their camera roll.</li>
          <li><b>Send one WhatsApp message the morning after</b> with your upload link (for example, <code>toastroll.com/e/YOURCODE</code>). Guests are already checking WhatsApp over breakfast, and tapping one link in the chat lets them upload 30 full-resolution photos in seconds—and browse the shared gallery without joining a 150-person group chat.</li>
        </ol>
        <h2>How Toast Roll works alongside WhatsApp</h2>
        <p>Toast Roll gives you printable A4/Letter table QR cards and a short link you can paste into any WhatsApp chat or broadcast list. Guests tap the link, upload original files (up to 50 MB per photo and 3 minutes / 1 GB per video) in their phone browser with no app or account, and you download the whole wedding as ZIPs in one click ($39 once, with a free seating chart, budget and day plan included).</p>
        <p><Link to="/how-to-collect-wedding-photos-from-guests">5 ways to collect wedding photos</Link> · <Link to="/google-photos-shared-album-wedding">Google Photos shared album guide</Link> · <Link to="/icloud-shared-album-wedding">iCloud shared album guide</Link> · <Link to="/google-drive-wedding-photos">Google Drive wedding guide</Link> · <Link to="/compare">Compare wedding photo apps</Link></p>
        <p className="note">WhatsApp media compression, HD quality option and 2 GB Document limit checked November 9, 2026, from the WhatsApp Help Center (faq.whatsapp.com).</p>
        <Cta />
      </Page>
    ),
  },
  '/wedding-day-timeline-template': {
    title: 'Wedding Day Timeline Template (Free) · Toast Roll',
    description: 'Free wedding day timeline template: sample schedules for 1pm, 3pm, 4pm and sunset ceremonies, how long things take, and how to share it with your vendors.',
    faq: TL_US_FAQ,
    alt: { hreflang: 'en-gb', path: '/wedding-order-of-the-day' },
    render: () => (
      <Page eyebrow="Free template" h1="Free wedding day timeline template">
        <p className="lead">Four sample wedding day timelines, for a 1pm, 3pm, 4pm or sunset ceremony, that you can print on Letter paper or copy straight into your own schedule. Below them: how long each part of the day really takes, a reception timeline, and how to keep every vendor on the same page when things run late.</p>
        <AltLink to="/wedding-order-of-the-day" uk />
        {typeof document === 'undefined' ? <div style={{ minHeight: 120 }} /> : <PrintTimeline samples={US_SAMPLES} paper="letter" title="Wedding day timeline" />}
        <h2>Sample timelines for 1pm, 3pm and 4pm ceremonies, and a sunset ceremony</h2>
        <p>Pick the one closest to your ceremony time and adjust it. The pattern stays the same: getting ready, ceremony, cocktail hour with photos, dinner and toasts, then the dancing.</p>
        <h3>1pm ceremony (a daytime wedding with lunch)</h3>
        <SampleList sample={US_SAMPLES[0]} />
        <p>A daytime wedding needs an early start for hair and makeup, and a first look before the ceremony helps, because the cocktail hour is short on light-sensitive portraits. It ends in the early evening, which suits families with young children and venues with a daytime rate.</p>
        <h3>3pm ceremony</h3>
        <SampleList sample={US_SAMPLES[1]} />
        <p>The most relaxed morning of the four. Dinner lands at a normal time, and there’s room for both a first look and family photos without rushing cocktail hour.</p>
        <h3>4pm ceremony</h3>
        <SampleList sample={US_SAMPLES[2]} />
        <p>A classic afternoon-into-evening wedding. In summer, the light is still good for portraits during cocktail hour. In winter, check your sunset time: it may already be dark by the time the ceremony ends, so plan portraits before it.</p>
        <h3>Sunset ceremony</h3>
        <SampleList sample={US_SAMPLES[3]} />
        <p>Built around a 7:30 pm sunset. The ceremony ends just as the light turns golden, so you can slip out for ten or fifteen minutes of portraits during cocktail hour. Your sunset time depends on your date and place; Toast Roll’s day plan shows sunset and golden hour for your venue.</p>
        <h2>Getting-ready timeline</h2>
        <p>The morning sets the pace for the whole day, and it’s where schedules slip first. Work backwards from the time you need to leave:</p>
        <ul>
          <li><b>Hair and makeup order:</b> the person getting married goes last or second to last, so everything is fresh for photos. Ask your stylist how long each person takes and build the order from that.</li>
          <li><b>Photographer arrival:</b> about an hour before you’re ready, for details (rings, invitation, shoes), getting-ready shots and the moment you get dressed.</li>
          <li><b>Getting dressed:</b> allow 20 to 30 minutes, more for buttons, a corset or a sari.</li>
          <li><b>Leave time:</b> add 15 minutes to whatever the map says. Traffic, a forgotten bouquet and one last photo all happen.</li>
          <li><b>Food:</b> schedule a proper meal for everyone getting ready. It’s easy to skip and you’ll feel it by the toasts.</li>
        </ul>
        <h2>Reception timeline</h2>
        <p>For a typical five-hour reception after the ceremony:</p>
        <ul>
          <li><b>Hour 1 · Cocktail hour.</b> Drinks and appetizers while you take family and couple photos.</li>
          <li><b>Hour 2 · Entrance and dinner.</b> Guests seated, your grand entrance, then the first course. Toasts can go here, before the meal.</li>
          <li><b>Hour 3 · Toasts and first dances.</b> If toasts weren’t before dinner, do them between courses so hot food isn’t held in the kitchen. Then the first dance and parent dances.</li>
          <li><b>Hours 4 and 5 · Dancing.</b> Cake cutting about halfway through, late-night food if you’re serving it, and a last dance and send-off at the end.</li>
        </ul>
        <p>Mark anything that can’t move, like fireworks, a venue curfew or a shuttle departure, as fixed. Everything else can slide if the day runs long.</p>
        <h2>How long everything takes</h2>
        <p>These are typical allowances to plan with. Ask each vendor for their own timings and use those first.</p>
        <ul>
          <li><b>Hair and makeup:</b> depends on how many people are getting ready. Ask your stylist for their schedule, and finish 30 minutes before you need to leave.</li>
          <li><b>First look:</b> 10 to 15 minutes, plus portraits after if you want them.</li>
          <li><b>Ceremony:</b> 20 to 30 minutes for most civil or non-religious ceremonies; 45 to 60 minutes or more for many religious ones.</li>
          <li><b>Family photos:</b> about 2 to 3 minutes per grouping. A list of 10 groupings is roughly half an hour.</li>
          <li><b>Cocktail hour:</b> an hour is standard, and it’s when most photos happen.</li>
          <li><b>Grand entrance:</b> 5 minutes.</li>
          <li><b>Dinner:</b> 60 to 90 minutes for a plated meal, depending on courses. Ask your caterer.</li>
          <li><b>Toasts:</b> 3 to 5 minutes each is a good brief to give speakers.</li>
          <li><b>First dance:</b> the length of your song, usually 3 to 4 minutes.</li>
          <li><b>Cake cutting:</b> 10 minutes, including photos.</li>
          <li><b>Send-off:</b> 10 to 15 minutes to gather everyone outside.</li>
        </ul>
        <p>Add 10 to 15 minutes of slack before the ceremony and before dinner. Those are where days usually slip.</p>
        <h2>Sharing the timeline with vendors</h2>
        <p>Your vendors don’t need the whole day. The DJ needs music cues and announcement times, the photographer needs the must-take photos and when the light is best (see the <Link to="/wedding-shot-list">wedding shot list and must-play song list</Link>), and the caterer needs service times. A ten-page master schedule sent as a PDF tends to go unread.</p>
        <ul>
          <li><b>Send each vendor their part,</b> with their call time, where to park and who to ask for on the day.</li>
          <li><b>Name one point of contact</b> on the day, a coordinator or a calm friend, so vendors aren’t calling you.</li>
          <li><b>Share it a week before,</b> then again after any changes.</li>
        </ul>
        <p>In Toast Roll, you build the day plan once for free, with sample templates, sunset times and weather for outdoor moments. With the Full wedding ($79 once), each vendor gets a private phone page with only their moments, music cues or must-take photos, in their own language. If the day runs late, tap +5, +10, +15 or +30 minutes and every later moment moves; fixed moments like fireworks stay put, and vendor pages update within 30 seconds. How each vendor page works: the <Link to="/wedding-run-of-show">wedding run of show guide</Link>.</p>
        <h2>Multi-day and destination weddings</h2>
        <p>For a welcome dinner, the wedding day and a farewell brunch, or a South Asian wedding with Mehndi, Haldi, Sangeet and the ceremony, give each day its own schedule rather than one long list. Add travel time between the hotel and the venue, and an indoor plan B for every outdoor moment.</p>
        <Faq items={TL_US_FAQ} />
        <p>Planning seating too? Try the <Link to="/free-wedding-seating-chart">free wedding seating chart maker</Link>. For photos, a <Link to="/wedding-photo-qr-code">wedding photo QR code</Link> on each table collects every guest’s photos in one album.</p>
        <p>Planning the months before too? Use the <Link to="/guides/wedding-checklist">wedding checklist, month by month</Link>.</p>
        <Cta text="Build your timeline, free" />
      </Page>
    ),
  },
  '/wedding-order-of-the-day': {
    title: 'Wedding Order of the Day Template (Free) · Toast Roll',
    description: 'Free wedding order of the day template: sample UK schedules from the ceremony to wedding breakfast, speeches and evening do, with timings and A4 print.',
    faq: TL_UK_FAQ,
    alt: { hreflang: 'en-us', path: '/wedding-day-timeline-template' },
    render: () => (
      <Page eyebrow="Free template" h1="Free wedding order of the day template">
        <p className="lead">Two sample orders of the day for a UK wedding, one for a 1pm civil ceremony and one for a 2pm church wedding, from the moment guests arrive to carriages at midnight. Print either on A4, then read on for how long each part takes, when to do the speeches, and how to keep your suppliers in step.</p>
        <AltLink to="/wedding-day-timeline-template" uk={false} />
        {typeof document === 'undefined' ? <div style={{ minHeight: 120 }} /> : <PrintTimeline samples={UK_SAMPLES} paper="A4" title="Order of the day" />}
        <h2>Order of the day for a 1pm civil ceremony</h2>
        <SampleList sample={UK_SAMPLES[0]} />
        <p>A civil ceremony at the venue saves the travel between church and reception, so the drinks reception starts as soon as you’ve signed the register. The room turnaround after the speeches gives the venue time to clear tables for the evening, and gives you a breather before the evening guests arrive.</p>
        <h2>Order of the day for a 2pm church wedding</h2>
        <SampleList sample={UK_SAMPLES[1]} />
        <p>Allow for the journey between church and venue, and remember that guests travel at the speed of the slowest car. If the two are more than 20 minutes apart, consider a coach for guests so everyone arrives for the drinks reception together.</p>
        <h2>The morning of the wedding</h2>
        <p>Most orders of the day start with guests arriving, but the morning decides whether you get there on time. Work backwards from when you need to leave for the ceremony:</p>
        <ul>
          <li><b>Hair and makeup:</b> ask your stylist how long each person takes, and put the bride or whoever is getting ready last at the end of the list, so everything is fresh for photos.</li>
          <li><b>Photographer:</b> usually arrives about an hour before you’re ready, for the dress, the details and the getting-ready shots.</li>
          <li><b>Buttonholes and flowers:</b> agree who collects them and who pins them on. Ushers often forget.</li>
          <li><b>Leaving:</b> add 15 minutes to the journey time. Registrars usually want to see the couple separately before a civil ceremony, so check when they need you.</li>
          <li><b>Eat something:</b> a proper breakfast or lunch for everyone getting ready. It’s a long time until the wedding breakfast.</li>
        </ul>
        <h2>Speeches: before or after the wedding breakfast?</h2>
        <p>Traditionally the speeches come after the meal, with the father of the bride first, then the groom, then the best man. Plenty of couples now add the maid of honour, the bride, or both, and change the order to suit.</p>
        <p>More couples now hold the speeches before the meal. The speakers can relax and enjoy their food, and the kitchen isn’t holding hot plates while a speech runs over. If you do them after, put them before pudding or straight after the main course rather than at the very end, when the room has started to drift.</p>
        <p>Either way, give each speaker a time to aim for (around five minutes is a good brief) and tell your caterer and photographer when the speeches will start.</p>
        <p>Writing one? Our speech guides have a structure, a fill-in template and who to thank: <Link to="/guides/father-of-the-bride-speech">father of the bride</Link> · <Link to="/guides/groom-speech">groom</Link> · <Link to="/guides/best-man-speech">best man</Link> · <Link to="/guides/maid-of-honour-speech">maid of honour</Link>.</p>
        <h2>How long each part takes</h2>
        <p>Typical allowances to plan with. Your venue, registrar or vicar and caterer will give you their own timings; use those first.</p>
        <ul>
          <li><b>Civil ceremony:</b> often 20 to 30 minutes, including signing the register.</li>
          <li><b>Church ceremony:</b> 45 minutes to an hour, plus time for confetti outside.</li>
          <li><b>Drinks reception:</b> 1.5 to 2 hours, which is when group photos and your couple portraits happen.</li>
          <li><b>Group photos:</b> about 2 to 3 minutes per group. Keep the list short and name someone loud to round people up.</li>
          <li><b>Wedding breakfast:</b> around 2 hours for three courses.</li>
          <li><b>Speeches:</b> 20 to 40 minutes for three or four speakers.</li>
          <li><b>Room turnaround:</b> an hour or so, if the dining room becomes the evening room.</li>
          <li><b>Cake cutting and first dance:</b> 15 minutes together.</li>
        </ul>
        <h2>Winter weddings: plan around the light</h2>
        <p>In December, the sun sets before 4pm across much of the UK, so a 2pm ceremony can finish with the light already fading. If you want daylight photos outside, move the ceremony earlier, take couple portraits before it, or plan group photos indoors. Candles, fairy lights and an early wedding breakfast suit a winter day, and the evening can start sooner too. Check the sunset time for your date and venue before you fix the ceremony time; Toast Roll’s day plan shows sunset and golden hour for your venue.</p>
        <h2>The evening reception</h2>
        <p>Evening guests usually arrive around 7:30pm, after the meal. Time the cake cutting and first dance for soon after they’ve arrived, so they see it, then open the dance floor. Evening food, such as a hog roast, pizza or bacon rolls, typically goes out an hour or two later. Check your venue’s finish time and licence: carriages at midnight is common, but many venues finish at 11pm.</p>
        <h2>Sharing the order of the day with your suppliers</h2>
        <p>Your suppliers each need a different slice of the day. The band or DJ needs the first dance song and when the evening starts, the photographer needs the group photo list and the timings for the speeches, and the caterer needs when to serve. Send each one their part, with arrival times, where to park and who to ask for on the day, and name one person, an usher or your coordinator, as the contact on the day.</p>
        <p>Toast Roll builds your order of the day for free. With the Full wedding ($79 once), each supplier gets a private phone page with just their part, in their own language, which helps at weddings abroad. If the speeches run over, tap +5, +10, +15 or +30 minutes and the rest of the day moves; fixed times like the fireworks or carriages stay put, and supplier pages update within 30 seconds. More in the <Link to="/wedding-run-of-show">wedding run of show guide</Link>.</p>
        <h2>Common order of the day mistakes</h2>
        <ul>
          <li><b>A drinks reception that’s too long.</b> Past two hours, guests get hungry and the canapés run out. If photos need more time, start them earlier or cut the list.</li>
          <li><b>No time to turn the room around.</b> If the same room hosts the meal and the evening, the venue needs time to clear tables and set up the band or DJ. Ask how long.</li>
          <li><b>Forgetting the evening guests.</b> They arrive to an empty dance floor if the first dance happens before they get there. Time it for after they arrive.</li>
          <li><b>Not checking the finish time.</b> Venue licences and noise limits set the end of the night, and taxis need booking in advance for late finishes in the countryside.</li>
          <li><b>No slack at all.</b> Leave 10 to 15 minutes before the ceremony and before the wedding breakfast. That’s where days slip.</li>
        </ul>
        <h2>Order of the day signs and stationery</h2>
        <ul>
          <li><b>A welcome sign</b> with the day’s timings helps guests know when to eat, when to dance and when the last bus leaves.</li>
          <li><b>The order of service</b> covers the ceremony itself: readings, music and hymns. It’s separate from the order of the day.</li>
          <li><b>A QR code on the sign</b> can open your wedding website, or let guests add their photos to your album.</li>
        </ul>
        <Faq items={TL_UK_FAQ} />
        <p>Doing the table plan next? Use the <Link to="/wedding-seating-plan">free wedding seating plan and table plan template</Link>. For photos, a <Link to="/wedding-photo-qr-code">wedding photo QR code</Link> on each table collects every guest’s photos in one album.</p>
        <Cta text="Build your order of the day, free" />
      </Page>
    ),
  },
  '/plan-your-wedding-with-ai': {
    title: 'Plan Your Wedding with Claude · Toast Roll',
    description: 'Give Claude a private link to your wedding: ask what’s left to pay, add the first dance at 4pm, shift the day when you’re late. Full wedding, $79 once.',
    render: () => (
      <Page eyebrow="Guide" h1="Plan your wedding from Claude or your AI assistant.">
        <p className="lead">You already ask an AI assistant to draft your timeline and guess what a DJ should cost. Then you retype it all into a planner. Toast Roll gives your assistant a private link to your wedding instead, so it can read your plan and budget and change them for you.</p>
        <p>The link is part of the Full wedding ($79 once, or $40 to upgrade from Photos). Planning in the dashboard stays free.</p>

        <h2>See it work</h2>
        <AskDemo />
        <p>Want to look around first? <Link to="/sample-dashboard">See a sample dashboard</Link> with an example wedding, no sign-up.</p>

        <h2>What you can ask</h2>
        <ul>
          <li><b>“What’s on our wedding day plan?”</b> It reads your timeline, suppliers, call times and music cues.</li>
          <li><b>“Add the first dance at 4pm for 15 minutes.”</b> A new item appears in your dashboard the next time it loads.</li>
          <li><b>“We’re running 15 minutes late from the ceremony.”</b> Everything after the ceremony moves, pinned items stay, and every supplier whose page you’ve shared is told, exactly as the running-late button does.</li>
          <li><b>“What’s left to pay, and when?”</b> It reads your budget lines and payments, in your home currency.</li>
          <li><b>“Add a €1,200 florist deposit due 1 March.”</b> It adds the line and the payment.</li>
        </ul>

        <h2>How to connect</h2>
        <ol>
          <li>In your dashboard, open <b>Settings</b> and press <b>Create your private link</b> under <b>AI assistant</b>. Copy it: we show it once.</li>
          <li><b>Claude.ai or Claude Desktop:</b> Settings → Customize → Connectors → Add → Add custom connector → paste the link → No sign-in → Add, then Connect.</li>
          <li><b>Claude Code:</b> <code>claude mcp add --transport http toastroll &lt;link&gt;</code></li>
          <li><b>Cursor:</b> add <code>{'{ "url": "<link>" }'}</code> under <code>mcpServers</code> in <code>mcp.json</code>.</li>
          <li><b>Then try it:</b> start a new chat and ask <b>“Using Toast Roll, what’s on our wedding day plan?”</b> Saying “Toast Roll” tells the assistant to read your wedding instead of guessing. Once it has answered from your plan, you can drop it. If it says it can’t see your wedding, check the connector is switched on in the chat’s tools menu.</li>
        </ol>
        <p>Any assistant that speaks the Model Context Protocol works the same way. Every tool it can use is listed on the <Link to="/ai-connector">AI connector page</Link>. If yours needs streaming rather than plain requests, tell us at hello@toastroll.com.</p>

        <h2>What it can and can’t do</h2>
        <ul>
          <li>It can read and edit your timeline, suppliers (name, role, language, phone, price) and budget.</li>
          <li>It can’t delete anything, see your photos, change any email address, share a supplier page, or see your admin code.</li>
          <li>Anyone with the link can edit your plan, so keep it private. <b>New link</b> in Settings stops the old one everywhere; <b>Disconnect</b> turns it off.</li>
        </ul>
        <h2>Draft call times, no setup needed</h2>
        <p>You don’t need to connect anything for this one. On the Suppliers tab of the Full wedding, press <b>Draft call times</b>. An AI reads your timeline, the forecast and the sunset, and suggests when each supplier should arrive and be ready, with a one-line reason for each and a short list of things to look at, such as an outdoor moment that runs past sunset. Untick what you disagree with and press <b>Apply</b>; nothing is saved until you do. It only drafts for suppliers you’ve assigned to a moment (plus your MC, coordinator and venue, who cover the whole day), and it sends only the timeline, supplier names and roles, never phones, emails, prices or photos.</p>
        <Cta text="Start planning, free" />
      </Page>
    ),
  },
  '/wedding-run-of-show': {
    title: 'Wedding Run of Show for Suppliers · Toast Roll',
    description: 'Give each wedding supplier their part of the day on their phone: notes, call times, handovers, an MC script, house rules and running late updates.',
    render: () => (
      <Page eyebrow="Guide" h1="Wedding run of show: give every supplier their part of the day.">
        <p className="lead">A master timeline works for you. Your DJ, band, MC and venue team each need something smaller: when to arrive, what they do, who they take over from, and who to call. Here’s how Toast Roll turns one timeline into a page for each supplier, and what happens when the day runs late.</p>
        <p>Supplier pages are part of the Full wedding ($79 once). Planning the timeline is free.</p>

        <h2>A worked example</h2>
        <p>An evening wedding with a band, a DJ, an MC and a coordinator:</p>
        <ul>
          <li><b>15:30</b> the band arrives, <b>ready by 17:00</b>. The DJ arrives at 16:00, ready by 17:30.</li>
          <li><b>17:30 Guests arrive.</b> The band plays a soft set.</li>
          <li><b>18:28 Grand entry.</b> The DJ <b>takes over from the band</b>. The MC reads the entrance line word for word.</li>
          <li><b>18:45 Dinner.</b> The band <b>takes over from the DJ</b>.</li>
          <li><b>19:45 Buffer, 30 min.</b> Spare time that soaks up any delay.</li>
          <li><b>21:00 Open floor.</b> The DJ takes over from the band again.</li>
        </ul>
        <p>Each supplier opens one link and sees only their part: the band sees “Stop and hand over to DJ Putra” at 18:28, and the DJ sees “Take over from Butterfly Trio” on the same moment. The coordinator sees all of it.</p>

        <h2>1. Add your suppliers</h2>
        <p>In the Suppliers tab, add each one with their role (DJ, band, photographer, videographer, caterer, florist, venue, fireworks, MC, coordinator), their language and a phone number or email. Each gets a private link: no app, no account. The photographer’s page carries your <Link to="/wedding-shot-list">wedding shot list</Link> and the DJ’s your must-play songs.</p>

        <h2>2. Put them on timeline items</h2>
        <p>Open a timeline item and tick who’s involved. Each person gets a short note for that moment, such as “Entry track from the first chorus”. Their page shows only the items they’re on. Buttons and labels appear in their language; your notes appear exactly as you typed them.</p>

        <h2>3. Call times</h2>
        <p>In a supplier’s details, set when they <b>arrive</b> and when they must be <b>ready by</b>, for each day of the wedding. It sits at the top of their page. If “ready by” is later than their first item, you’ll see a warning before you send anything.</p>

        <h2>4. Handovers</h2>
        <p>When one supplier stops and another starts, like the band handing over to the DJ, open the item, tick the DJ under who’s involved, and pick the band under <b>Takes over from</b>. Both pages show the handover at that time, and it moves with the item if the day runs late.</p>

        <h2>5. The MC’s script</h2>
        <p>Add your MC with the MC role and write their note as the exact words to say, up to 1,000 characters. Their page becomes a script: the time and the words in large type, with no tick boxes to get in the way of a microphone.</p>

        <h2>6. House rules</h2>
        <p>Short lines pinned to the top of the pages you choose, such as “No bouquet toss” or “Sparklers are for the couple only, at 18:34”. Pick who sees each rule: everyone, or only certain roles.</p>

        <h2>7. Coordinators and who to call</h2>
        <p>Give your coordinators the coordinator role and a call order (1st call, 2nd call…). Every supplier’s page lists them in that order with Call and WhatsApp buttons. A coordinator’s own page shows the whole day: every item, everyone’s notes, arrivals, handovers and contacts. Because it shows everyone’s phone numbers, switching someone to coordinator gives them a new link.</p>

        <h2>8. Buffers</h2>
        <p>Mark an item as buffer time and it becomes spare time in your timeline. Suppliers don’t see it. When something runs late, the buffer is used up first, and items after it only move if the buffer runs out.</p>

        <h2>9. Send the links</h2>
        <p>Use <b>Preview</b> to see exactly what each supplier will see, then <b>Send link</b> by WhatsApp, email or copy. The list shows who has opened their page.</p>

        <h2>10. On the day</h2>
        <ul>
          <li>Each page shows <b>Now</b> and <b>Next</b> in venue time and refreshes every 30 seconds. Suppliers tick items off as they go.</li>
          <li>If something runs late, open that item and choose <b>Move this and everything after</b>. Later items move, buffers absorb what they can, and items marked “Fixed time” never move.</li>
          <li>Suppliers with an email get an update straight away, listing only their own items and how far each moved. For WhatsApp you get a ready-written message for each supplier to send.</li>
          <li>Changed your mind? <b>Undo</b> puts every time back, buffers included.</li>
        </ul>

        <p>Building the timeline first? Start from our <Link to="/wedding-day-timeline-template">wedding day timeline templates</Link>.</p>
        <Cta />
      </Page>
    ),
  },
  '/compare': {
    title: 'Wedding Photo Sharing Apps & Planners Compared · Toast Roll',
    description: 'Wedding photo sharing apps and planners compared: Toast Roll vs Wedibox, GuestPix, POV, Kululu, WedShoots, Zola, The Knot, Joy and Bridebook, side by side.',
    faq: HUB_FAQ,
    updated: '2026-12-07',
    render: () => (
      <Page eyebrow="Compare" h1="Wedding photo sharing apps and planners, compared">
        <p className="lead">Guest photo apps all promise the same thing: every guest’s photos in one place. They differ on price, how long guests can upload, upload caps and whether guests need an app. Here they are in one list, with Toast Roll (that’s us) at the top. Pick an app to see the full side-by-side, with prices, limits and sources.</p>
        <h2>Guest photo sharing apps</h2>
        <div className="hub">
          <div className="hub-row hub-head" aria-hidden="true"><span>App</span><span>Price</span><span>Upload window</span></div>
          <div className="hub-row hub-us"><b>Toast Roll</b><span>$39 once, no app</span><span>About a year</span></div>
          {HUB.map(([p, price, win]) => <Link key={p} to={p} className="hub-row"><b>{name(p)}</b><span>{price}</span><span>{win}</span><i aria-hidden="true">→</i></Link>)}
        </div>
        <p className="hub-more">Head to head: <Link to="/kululu-vs-guestpix">Kululu vs GuestPix</Link> · <Link to="/wedibox-vs-guestpix">Wedibox vs GuestPix</Link></p>
        <p className="hub-more">Looking for an alternative? <Link to="/compare/guestpix-alternative">GuestPix alternative</Link> · <Link to="/compare/kululu-alternative">Kululu alternative</Link> · <Link to="/compare/wedibox-alternative">Wedibox alternative</Link> · <Link to="/compare/pov-alternative">POV alternative</Link> · <Link to="/vs/wedshoots">WedShoots alternative</Link> · <Link to="/vs/weduploader">WedUploader alternative</Link></p>
        <h2>Toast Roll vs a spreadsheet, WhatsApp and a photo app</h2>
        <div className="tbl-wrap fit3"><table className="cmp">
          <thead><tr><th /><th scope="col">Toast Roll</th><th scope="col">The usual mix</th></tr></thead>
          <tbody>
            {[
              ['Where the plan lives', 'One dashboard', 'Spreadsheet, notes app, email threads'],
              ['Telling suppliers about changes', 'Tap Running late; their page updates within 30 seconds', 'Six separate WhatsApp messages'],
              ['Language', 'Each supplier’s page labels in their language', 'Whatever you typed'],
              ['Guest photos', 'QR on the table, no app', 'Ask everyone to install something'],
              ['Cost', 'Free, or pay once', 'Several subscriptions'],
            ].map(([k, us, them]) => <tr key={k}><th scope="row">{k}</th><td>{us}</td><td>{them}</td></tr>)}
          </tbody>
        </table></div>
        <h2>How to choose a wedding photo sharing app</h2>
        <ul>
          <li><b>App or no app.</b> Most guest photo apps now open in the phone browser from a QR code. WedShoots is the exception: every guest installs the app, and in our view fewer guests get through each extra step.</li>
          <li><b>The upload window, not just hosting.</b> Some plans keep photos longer than they accept uploads. GuestPix’s $49 Classic plan hosts the gallery for 12 months but takes uploads for 3, and Kululu’s $39 Plus takes uploads for 1 month. Guests often find their best photos weeks later.</li>
          <li><b>Upload caps.</b> Kululu Plus stops at 500 uploads. Wedibox and GuestPix have no upload cap on paid plans, and Toast Roll has none (fair use 100 GB per wedding).</li>
          <li><b>Where the files live.</b> WedUploader saves into your own Google Drive, which uses your storage quota (15 GB on a free Google account). Hosted apps store the files for you.</li>
          <li><b>A live slideshow.</b> If you want photos on a venue screen during the reception, check the plan includes one.</li>
        </ul>
        <Faq items={HUB_FAQ} />
        <h2>Wedding planning apps</h2>
        <p>These help you plan and find vendors. Toast Roll runs the day with the suppliers you’ve booked: budget, seating and day plan free.</p>
        <div className="hub">
          {VS.filter(v => v[3] === 'planner').map(([p, n, summary]) => <Link key={p} to={p} className="hub-row hub-plan"><b>{n}</b><span>{summary}</span><i aria-hidden="true">→</i></Link>)}
        </div>
        <p className="note">Checked October 2–November 9, 2026, from each company’s public site. Tell us at {SUPPORT} if something has changed. <Link to="/sample-album">See a sample album</Link>.</p>
        <Cta />
      </Page>
    ),
  },
  '/wedibox-vs-guestpix': {
    title: 'Wedibox vs GuestPix: Wedding QR Photo Apps · Toast Roll',
    description: 'Wedibox vs GuestPix side by side: one-time price, upload windows, storage, audio vs video guestbook and seating chart. Plus a $39 alternative.',
    render: () => (
      <Page eyebrow="Compare" h1="Wedibox vs GuestPix: which wedding QR photo app?">
        <p className="lead">Wedibox and GuestPix are two of the most popular QR-code wedding photo platforms: both charge once, neither makes guests install an app, and both start at $49 for a full wedding gallery. Wedibox leans into an audio guestbook, a website widget ($29) and a two-year All-In-One plan ($79); GuestPix offers 20 design themes, written and video guestbooks, and a 3-gallery bundle ($119). Here they are side by side, with Toast Roll (that’s us) as a third option.</p>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th></th><th><a href="https://www.wedibox.com/pricing" rel="nofollow noopener">Wedibox</a></th><th><a href="https://guestpix.com/weddings-pricing/" rel="nofollow noopener">GuestPix</a></th><th>Toast Roll</th></tr></thead>
          <tbody>{([
            ['Price (one-time)', 'Free, Embed $29, Wedding $49, All-In-One $79', 'Free, Classic $49, Signature $89, Signature Bundle $119 (3 galleries)', '$39 (Photos) or $79 (Full wedding with supplier pages)'],
            ['Free plan', '50 uploads, private gallery, scavenger hunt challenges', '50 photos, 30-day upload window, digital invitation & RSVPs', 'Full wedding planner, seating chart, budget & timeline free; photo album is $39'],
            ['Guest app or account', 'No app, no login; QR code or link', 'No app, no registration; QR code or link', 'No app, no account; QR code or 8-char code'],
            ['Uploads & guests', 'Unlimited uploads and guests on paid plans', 'Unlimited uploads; up to 1,000 guests per event (fair use)', 'Unlimited guests, photos (up to 50 MB) & videos (up to 3 min); 100 GB fair use'],
            ['Upload window', '3 months ($29), 6 months ($49) or 12 months ($79), from event date', '3 months ($49), 12 months ($89) or 24 months ($119)', 'Until 365 days after wedding or payment (whichever is later)'],
            ['Storage / hosting', '1 year ($29, $49) or 2 years ($79) from event date', '12 months from event ($49, $89); 24 months from purchase ($119)', '365 days from wedding or payment + 30 days to download'],
            ['Guestbook & slideshow', 'Audio guestbook, digital guestbook & live slideshow on $49 and $79', 'Written & video guestbook and live slideshow on all paid plans', 'Live slideshow included; no guestbook'],
            ['Works with Claude; AI drafts supplier call times', 'Not listed', 'Not listed', 'Yes, Full wedding'],
            ['Seating chart & RSVPs', 'Included on $79 All-In-One (not on $49 Wedding)', 'Digital invitation & RSVPs included; seating chart not listed', 'Free seating chart, budget & day plan; $79 adds live supplier pages in 8 languages'],
          ] as [string, string, string, string][]).map(([k, a, b, c]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody>
        </table></div>
        <Cta text="Try Toast Roll" />
        <h2>Pick Wedibox if</h2>
        <p>You want an audio guestbook where guests leave voice messages ($49 Wedding), an embeddable photo widget for an existing wedding website ($29 Embed), or a two-year storage plan that bundles RSVPs and a "Find Your Seat" lookup ($79 All-In-One).</p>
        <h2>Pick GuestPix if</h2>
        <p>You want custom colour and font themes ($89 Signature), a written and video guestbook, 180+ editable Canva templates, or three separate galleries for an engagement party, rehearsal dinner and wedding ($119 Signature Bundle).</p>
        <h2>Or Toast Roll if</h2>
        <p>You want a full 12-month upload window without paying $79–$89 for an upper tier. Toast Roll is a flat $39 once for unlimited guests and original-quality photos and videos, and our seating chart maker, multi-currency budget and wedding-day timeline are free for every couple (with optional $79 live supplier phone pages in 8 languages).</p>
        <p className="note">Wedibox and GuestPix prices and features checked November 9, 2026, from their US pricing pages (Wedibox was running a 25% promo code SAYIDO26 on the check date; list prices shown above). Tell us at {SUPPORT} if something has changed.</p>
        <VsLinks />
        <Cta />
      </Page>
    ),
  },
  '/kululu-vs-guestpix': {
    title: 'Kululu vs GuestPix: Wedding Photo Apps Compared · Toast Roll',
    description: 'Kululu vs GuestPix side by side: price, upload limits, upload window, storage and live slideshow, with check dates. Plus a third option, $39 once, no app.',
    faq: KG_FAQ,
    updated: '2026-12-07',
    render: () => (
      <Page eyebrow="Compare" h1="Kululu vs GuestPix: which wedding photo app?">
        <p className="lead">Kululu and GuestPix both collect wedding photos from a QR code, with no app for guests, and both run a live slideshow. Kululu is cheaper to start but caps uploads and closes sooner. GuestPix costs more and adds a guestbook, invitations and longer upload windows. Here they are side by side, with Toast Roll (that’s us) as a third option.</p>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th></th><th><a href="https://www.kululu.com/pricing" rel="nofollow noopener">Kululu</a></th><th><a href="https://guestpix.com/weddings-pricing/" rel="nofollow noopener">GuestPix</a></th><th>Toast Roll</th></tr></thead>
          <tbody>{([
            ['Price', 'Free, Plus $39, Pro $99; one-time, excluding taxes', 'Free, Classic $49, Signature $89, Signature Bundle $119; one-time', '$39 once'],
            ['Free plan', '100 uploads, 24-hour upload window, kept 7 days, standard quality', '50 photos, 30-day upload window, invitation and RSVPs', 'Seat planner free; the album is $39'],
            ['Guest app or account', 'No app; QR code or link', 'No app', 'No app, no account'],
            ['Uploads', '500 (Plus) or unlimited (Pro)', 'Unlimited on paid plans', 'Unlimited (fair use 100 GB)'],
            ['Guests', 'Unlimited', 'Unlimited, up to 1,000 per event (fair use)', 'Unlimited'],
            ['Upload window', '1 month (Plus) or 3 months (Pro)', '3 months (Classic), 12 (Signature) or 24 (Bundle)', 'About a year'],
            ['Photos kept', '3 months (Plus) or 1 year (Pro)', '12 months from the event; Bundle 24 months from purchase', '365 days from the wedding or payment, + 30 days'],
            ['Live slideshow', 'Yes, every plan', 'Yes, every paid plan', 'Yes, included'],
            ['Works with Claude; AI drafts supplier call times', 'Not listed', 'Not listed', 'Yes, Full wedding'],
            ['Extras', 'Custom branding; Pro adds moderation, a custom event link and guest forms', 'Written and video guestbook, moderation, invitations with RSVPs; custom themes from Signature', 'Free seat planner, pose ideas for guests'],
          ] as [string, string, string, string][]).map(([k, a, b, c]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody>
        </table></div>
        <Cta text="Try Toast Roll" />
        <h2>Pick Kululu if</h2>
        <p>You want a photo wall on a screen at the venue for the least money, and expect fewer than 500 photos (Plus, $39). For a big wedding where you want moderation and your own branding, Pro is $99.</p>
        <h2>Pick GuestPix if</h2>
        <p>You want more than photos: a written and video guestbook, invitations with RSVPs, or a gallery guests can keep adding to for 12 or 24 months, and $49 to $119 fits the budget.</p>
        <h2>Or Toast Roll if</h2>
        <p>You want a live slideshow and unlimited photos and videos with about a year to upload for $39, without choosing a tier. It comes with a free seat planner for the table plan.</p>
        <h2>GuestPix vs Kululu by wedding size</h2>
        <p>Our reading of the two pricing pages, not a rule: for a small wedding where guests take a few hundred photos on the night, Kululu Plus’s 500 uploads and one-month window may be enough. For a big wedding, or if you want guests adding photos for months, the upload cap and window matter more than the starting price, which points to Kululu Pro or a GuestPix Signature plan, or to Toast Roll’s single $39 plan with no cap.</p>
        <Faq items={KG_FAQ} />
        <p className="note">Kululu and GuestPix prices and features checked October 29, 2026, from their pricing pages in US dollars. Tell us at {SUPPORT} if something has changed.</p>
        <p>Also comparing Wedibox? See <Link to="/wedibox-vs-guestpix">Wedibox vs GuestPix</Link>.</p>
        <VsLinks />
        <Cta />
      </Page>
    ),
  },
  '/how-to-collect-photos-from-a-group': {
    title: 'Best Way to Collect Photos From a Group · Toast Roll',
    description: 'The best way to collect photos from a group after a party, trip or event: shared albums, chat apps, cloud folders or a QR upload page, with pros and cons.',
    faq: GROUP_FAQ,
    updated: '2026-12-07',
    render: () => (
      <Page eyebrow="Guide" h1="The best way to collect photos from a group">
        <p className="lead">After a birthday party, a trip, a reunion or a team day out, everyone’s photos are on their own phones. The best way to collect them is the one that asks the least of each person: one link, no app, no account. Here are five common methods, who each one suits, and where photos get lost.</p>
        <h2>1. A shared album (Google Photos or iCloud)</h2>
        <p>Free, and familiar if everyone already uses the same platform. The catch is the account: adding to a Google Photos album asks people to sign in (see our <Link to="/google-photos-shared-album-wedding">Google Photos guide</Link>), and iCloud shared albums suit iPhone users best and keep smaller copies rather than the originals. Good for a small group on the same kind of phone.</p>
        <h2>2. The group chat</h2>
        <p>Everyone is already there, so it’s the easiest to start. But photos get buried under messages, saving them means going through them one by one, and chat apps may send smaller, lower-quality copies unless the sender picks a high-quality option (see our <Link to="/whatsapp-wedding-photos">WhatsApp photo guide</Link>). Good for a handful of favourites, not the whole set.</p>
        <h2>3. A shared cloud folder (Google Drive or Dropbox)</h2>
        <p>Folders keep original files. A shared Google Drive folder usually needs each person to sign in. Dropbox’s file requests are simpler: Dropbox says anyone can send files to you, whether they have a Dropbox account or not, and the folder stays private. Uploading from a phone browser takes a few more taps than from a computer. Good for a group that’s comfortable with files and folders.</p>
        <h2>4. AirDrop or Quick Share in the room</h2>
        <p>Fast and full quality, but only for people standing next to you, and only between compatible devices (AirDrop is Apple-only). Good at the end of the night with close friends; it misses everyone who has gone home.</p>
        <h2>5. A QR code that opens an upload page</h2>
        <p>Print a QR code, or send one link. People scan it, pick photos and upload in the phone’s browser: nothing to install, no account, original files, all in one place. It’s the method that works for the biggest, most mixed group.</p>
        <Cta text="Make a QR upload page" />
        <h2>The five ways compared</h2>
        <div className="tbl-wrap"><table className="cmp">
          <thead><tr><th>Method</th><th>Install anything?</th><th>Account needed?</th><th>Original quality?</th><th>Reaches people who’ve left?</th></tr></thead>
          <tbody>{([
            ['Shared album', 'iCloud: an Apple device to add photos', 'Yes, to add photos', 'iCloud keeps smaller copies', 'Yes'],
            ['Group chat', 'No, it’s already there', 'Already in the chat', 'May be smaller copies', 'Yes'],
            ['Shared cloud folder', 'No', 'Google Drive usually; a Dropbox file request doesn’t', 'Yes, original files', 'Yes'],
            ['AirDrop or Quick Share', 'No, built in', 'No', 'Yes, full quality', 'No, only people next to you'],
            ['QR upload page', 'No', 'No', 'Yes, original files', 'Yes'],
          ] as [string, string, string, string, string][]).map(([k, a, b, c, d]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td><td>{c}</td><td>{d}</td></tr>)}</tbody>
        </table></div>
        <h2>Tips that get you more photos</h2>
        <ul>
          <li><b>One link for everyone.</b> Two places to upload means half the photos end up in each.</li>
          <li><b>Ask the next morning.</b> That’s when people look through what they took.</li>
          <li><b>Set a gentle deadline,</b> like “by Sunday”, then send one reminder.</li>
          <li><b>Let people see the album.</b> Seeing other people’s photos reminds them to add theirs.</li>
        </ul>
        <h2>Using Toast Roll for a party, trip or reunion</h2>
        <p>Toast Roll is built for weddings (the sign-up form and emails say wedding), but it works for any event dated up to two years ahead: people scan a QR code and upload in the browser, with no app or account, and you download everything in one go. It’s $39 once. For a wedding, see <Link to="/how-to-collect-wedding-photos-from-guests">how to collect wedding photos from guests</Link>.</p>
        <Faq items={GROUP_FAQ} />
        <p className="note">Dropbox file requests checked October 29, 2026, from Dropbox’s help pages.</p>
        <Cta />
      </Page>
    ),
  },
  '/terms': {
    title: 'Terms of Service · Toast Roll',
    description: 'Toast Roll terms: free planning, Photos and Full wedding, business plans, the AI connector, refunds and how long photos are kept.',
    render: () => (
      <Page eyebrow="Terms" h1="Terms of service.">
        <p className="note">Last updated November 24, 2026.</p>
        <p>These terms cover your use of Toast Roll (toastroll.com), run by {OPERATOR}. By creating a wedding, signing up a business or uploading photos, you agree to them. Questions: {SUPPORT}.</p>
        <h2>What Toast Roll does</h2>
        <ul>
          <li><b>Planning, free:</b> budget, seating chart and the wedding day plan.</li>
          <li><b>Photos, $39 once:</b> a guest album. Guests upload photos, videos and voice notes by scanning a QR code or entering a guest code.</li>
          <li><b>Full wedding, $79 once</b> (or $40 to upgrade from Photos): everything in Photos, plus private supplier pages, running late on the day, and the AI assistant connector.</li>
          <li><b>Planner ($119 a month) and Venue or hotel ($249 a month):</b> for businesses that run weddings for couples. Couples a business invites get the Full wedding free.</li>
        </ul>
        <h2>Your admin code</h2>
        <p>Your wedding has no password; the 12-character admin code is the key. Anyone with it can manage the wedding, so keep it private. If you lose it, you can get a new one sent to the wedding’s email address. Business staff each get their own code for the business dashboard.</p>
        <h2>Couples: payment and refunds</h2>
        <ul>
          <li>Photos and the Full wedding are paid once through Stripe. There is no subscription and nothing renews.</li>
          <li>You can have a full refund any time before the first guest photo arrives. Email {SUPPORT}; the plan locks again after the refund.</li>
          <li>Once guests have uploaded, refunds are at our discretion. A refund never deletes photos already in your album.</li>
          <li>If you paid and then join a planner or venue on Toast Roll, we refund what you paid.</li>
        </ul>
        <h2>Businesses: subscriptions</h2>
        <ul>
          <li>Planner and Venue plans are billed monthly through Stripe and renew each month until you cancel. Cancel any time in Billing; you won’t be charged again.</li>
          <li>We check each new business before unlocking it. Until you subscribe, the free trial covers one wedding.</li>
          <li>Limits: Planner, 15 upcoming weddings and 2 staff; Venue, 50 weddings a year and 5 staff.</li>
          <li>If a payment fails, your brand stays on for 14 days. If you cancel, invites stop, your brand comes off, and weddings dated within the next week keep running. Couples always keep their weddings.</li>
        </ul>
        <h2>Weddings run with a business</h2>
        <p>When a couple joins a business, its staff can see and edit the wedding’s plan. They see the album only if the couple turns on sharing. The couple can remove the business at any time; access ends straight away and the plan stays as it is.</p>
        <h2>The AI assistant connector</h2>
        <ul>
          <li>On the Full wedding, the couple can connect an AI assistant (for example Claude or Muse) to their wedding. It can read and change the plan, as described on our <Link to="/privacy">privacy page</Link>. It can never see photos, videos, voice notes, email addresses or codes.</li>
          <li>Changes the assistant makes count as changes you made. Check what it proposes before you agree, especially anything that messages your suppliers.</li>
          <li>The assistant is run by its own provider under its own terms. You can turn the connection off in your dashboard at any time, and access stops straight away.</li>
        </ul>
        <h2>How long we keep photos</h2>
        <p>Uploads are open until 365 days after your wedding date or payment date, whichever is later. After that you have 30 more days to view and download, then the album and its files are deleted. We email reminders 30, 7 and 3 days before the album closes. If you delete your wedding, it disappears straight away and is permanently erased within 45 days.</p>
        <h2>Photos and videos</h2>
        <ul>
          <li>Guests and couples keep ownership of what they upload. You give us permission only to store, process and show it to people who have the wedding’s codes, for as long as the album exists.</li>
          <li>Upload only what you have the right to share. No illegal content, nothing that harms or harasses others, and nothing sexual involving anyone under 18.</li>
          <li>Couples can hide or delete any item. Anyone can report a photo; we may remove content that breaks these terms.</li>
          <li>Limits: 50 MB per photo, 1 GB and 3 minutes per video, fair use of 100 GB per wedding.</li>
        </ul>
        <h2>Availability</h2>
        <p>We work hard to keep Toast Roll running and your photos safe, but the service is provided as is. Download your album once the wedding is over; don’t rely on Toast Roll as your only copy.</p>
        <h2>Liability</h2>
        <p>To the extent the law allows, our total liability to you for anything related to Toast Roll is limited to what you paid us in the 12 months before the claim. Nothing in these terms limits rights you have under consumer law that can’t be waived.</p>
        <h2>Changes</h2>
        <p>If we change these terms, we’ll update the date above. For businesses on a subscription, we’ll email you at least 30 days before a change that affects you. Changes don’t reduce what you already paid for.</p>
      </Page>
    ),
  },
  '/ai-connector': {
    title: 'AI connector reference · Toast Roll',
    description: 'Every tool the Toast Roll AI connector offers: what it reads or changes, its inputs, side effects, errors and limits, and how a couple connects it.',
    render: () => (
      <Page eyebrow="AI connector" h1="AI connector reference.">
        <ConnectorReference />
      </Page>
    ),
  },
  '/privacy': {
    title: 'Privacy · Toast Roll',
    description: 'What Toast Roll stores, what a connected AI assistant can read and change, who processes data and how to have it deleted.',
    render: () => (
      <Page eyebrow="Privacy" h1="Privacy.">
        <p className="note">Last updated December 22, 2026.</p>
        <p>Toast Roll is run by {OPERATOR}, who is responsible for your data. Contact: {SUPPORT}.</p>
        <h2>What we store</h2>
        <ul>
          <li>For couples: your names, wedding date and email, your seating plan, and your payment status (Stripe handles card details; we never see them).</li>
          <li>The first page of your visit and the site that sent you (for example google.com). It’s kept in your browser only until you close the tab, and saved with your wedding if you create one, so we know which pages help couples find us.</li>
          <li>For guests: the photos, videos and voice notes you upload, and the name you choose to add, if any. Before a photo uploads, your browser reads when it was taken from the photo itself, so the couple can see it under the right moment of the day. Voice notes are heard only by the couple.</li>
          <li>The guest page shows anyone with the guest code the times and places the couple chooses to show, the venue and its map link, and any dress code, stay, RSVP or gift links the couple adds.</li>
        </ul>
        <h2>Wedding day plan and budget</h2>
        <p>If you use the planner, we store the plan’s timeline items and notes, the venue, and the day coordinator’s name and phone. For each supplier we store their name, role and language, and optionally an email, phone number and agreed price. The budget stores your lines, amounts, payments and receipt files. All of it is deleted with the wedding. When you search for your venue, the text you type is sent from your browser to Open-Meteo’s free place search so we can suggest the venue’s location and time zone; nothing else is sent.</p>
        <h2>Invitations and replies</h2>
        <p>If a couple sends invitations with Toast Roll, we store, for them, each guest's name, the email they add (if any), and the guest's reply: yes or no, dinner choice, food needs, a song and a note. Only the couple sees replies. We hold this for the couple and use it for nothing else.</p>
        <ul>
          <li>Invitation emails come from Toast Roll with the couple's address to reply to. Each one has a link to stop emails about that wedding.</li>
          <li>A guest can delete their own reply from their invitation link at any time. Food needs are optional; we ask that no medical details are written there.</li>
          <li>90 days after the wedding we delete guests' emails and the written parts of replies (food needs, song and note). The yes/no and dinner counts stay with the wedding until it is deleted.</li>
        </ul>
        <h2>AI assistant connector</h2>
        <p>On the Full wedding, the couple can connect an AI assistant to their wedding. Only the couple can turn it on, and turning it off stops access straight away.</p>
        <ul>
          <li><b>It can read:</b> the couple’s names, date, venue and time zone; the day plan, including the day coordinator’s name and phone, supplier names, roles, languages, phone numbers, call times, agreed prices and notes, music cues, must-take photos, rules and the checklist; the budget, payments and receipt file names; the seating plan with guest names and any notes you add about guests (for example allergies or access needs); and, for guest uploads, who uploaded each item, its kind and when it was taken.</li>
          <li><b>It can change:</b> timeline items, suppliers, budget lines, payments and the seating plan (including removing guests or tables from it). If it moves the plan because the day is running late, suppliers you have shared their page with, and who have an email address, get an email about the new times, as when you do it yourself. Undoing the change emails them again. The assistant has to show a preview and then confirm before anything is sent.</li>
          <li><b>It never gets:</b> photos, videos or voice notes, links to them, email addresses, or admin, guest or supplier codes. It can’t delete the wedding or its photos.</li>
          <li>What the assistant reads goes to the company that runs it, under that company’s privacy terms. We log which tool was called, for which wedding, when, how long it took and whether it worked, and keep a count of calls and when the assistant was last used. We never log what was sent or returned.</li>
          <li>If you connect by signing in, the connection renews itself while it’s in use. It ends after 30 days unused or after a year at most, and you can remove it in your dashboard at any time.</li>
        </ul>
        <p>Every tool the assistant can use is listed, with what it reads and changes, on our <Link to="/ai-connector">AI connector page</Link>.</p>
        <h2>Planners and venues</h2>
        <p>For a business account we store the business name, its staff’s names and email addresses, the logo and brand settings, and its Stripe subscription status (Stripe handles card details). Staff of a business see the weddings couples have joined it with, as described in our <Link to="/terms">terms</Link>. Email {SUPPORT} to delete a business account; the couples’ weddings stay with the couples.</p>
        <h2>What we don’t do</h2>
        <p>We don’t sell your data, never show ads on Toast Roll, and don’t use your data to train AI models. Your browser stores your admin code or guest name on your device so you stay signed in. If you use the free seating planner without a wedding, your guest list stays in your browser. If we measure visits, we use Cloudflare Web Analytics, which sets no cookies.</p>
        <h2>Analytics cookies</h2>
        <p>If you tap Accept on our public pages, we load Google Tag Manager and Google Analytics. They set cookies on toastroll.com so we can see how visitors use our public pages. We only send Google page visits on our public pages and the fact that a wedding was created. Nothing is sent from guest pages or your dashboard. Google signals and ad personalisation are off. We never send your name, email, photos or guest details.</p>
        <p>If you decline, nothing loads. You can change your choice with Cookie settings at the bottom of our home page and guides.</p>
        <h2>How long</h2>
        <p>Photos are kept until 365 days after your wedding or payment, whichever is later, plus 30 days to download. Then everything is deleted. If you delete your wedding, it disappears from view immediately and is permanently erased within 45 days. Business accounts are kept until you ask us to delete them.</p>
        <h2>Who processes data for us</h2>
        <p>Cloudflare (hosting, storage and bot protection), Stripe (payments and subscriptions), Resend (email), Open-Meteo (venue search, from your browser), Anthropic (AI drafting of call times, only when you press that button: your timeline, supplier names and roles are sent, never phones, emails, prices or photos), TypeSafe (only if the couple turns on sorting photos by picture: small copies of guest photos, plus the day plan’s moment names and places, are checked to spot accidental shots and sort photos with no timestamp, through TypeSafe’s own API; they are not used to train models) and, only if you accept analytics cookies, Google (analytics). The home page and paid dashboards show a Trustpilot review button, which loads from Trustpilot; leaving a review is up to you and happens on their site.</p>
        <h2>Your choices</h2>
        <p>To have a photo of you removed, use Report on the photo or email {SUPPORT}. To get a copy of your data or have it deleted, email us from the address on the wedding or business account.</p>
      </Page>
    ),
  },
  ...Object.fromEntries(MD_POSTS.map(({ slug, head, blocks }) => {
    const path = `/blog/${slug}`;
    return [path, {
      title: head.title, description: head.description, faq: head.faq, updated: head.date,
      ld: postLd(POSTS.find(p => p.path === path)!),
      render: () => <Post path={path}>{renderBlocks(blocks)}<Faq items={head.faq} /><Cta text="Create your wedding, free" /></Post>,
    } satisfies PageDef];
  })),
};

export function NotFound() {
  return <><Nav /><main><section className="screen center"><h1 className="h-lg">Page not found.</h1><Link to="/" className="btn">Go to the home page</Link></section></main></>;
}
