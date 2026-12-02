import { SUPPORT } from './api';

// Own module: pages.tsx reads FAQ_GROUPS while building PAGES, and Landing → consent → pages is a cycle.
// /faq shows every group; home shows HOME_FAQ, a pick from them. Each is marked up as FAQPage. Keep answers true to the product (prices, limits, retention).
export type FaqGroup = { id: string; title: string; items: [string, string][] };
// Couples only: business questions live on /sample-venue (SAMPLE_VENUE_FAQ).
export const FAQ_GROUPS: FaqGroup[] = [
  { id: 'basics', title: 'The basics', items: [
    ['What is Toast Roll?', 'A guest photo album for weddings. Put a QR code on every table, and guests upload their photos and videos from their phone, with no app, into one album for you. Planning is free too: budget, seating, the day plan and your supplier list. The Full wedding adds a phone page for every supplier, and when you run late, everyone’s times move within 30 seconds.'],
    ['How much does Toast Roll cost?', 'Planning is free: budget, seating, day plan and your supplier list. The guest photo album is $39 once. The Full wedding is $79 once and adds supplier phone pages, music and must-take photos, running late, weather with plan B, and Replay, which puts every guest photo, video and voice note under the moment it happened; if you already have Photos, the upgrade is $40.'],
    ['Do we need an account or a password?', 'No. You get an admin code when you create your wedding. Share it with your planner or maid of honour so they can help. Lost it? We email you a sign-in link.'],
    ['Can we get a refund?', `Yes, a full refund any time before the first guest photo arrives. Email ${SUPPORT}.`],
    ['What if something goes wrong in the wedding week?', 'Email hello@toastroll.com. In the 7 days before your wedding and on the day, we reply within 2 hours, 8am–10pm in your venue’s time zone. Your suppliers’ pages keep working on their own, so the day never depends on us.'],
    ['How does Toast Roll compare to other apps?', 'Free planning like Zola, The Knot or Joy, and for $79 once, what they don’t list: supplier pages in their language and running late on the day. A flat $39 for unlimited guests, where POV charges by guest count. A year of uploads, where Kululu’s $39 plan stops taking uploads after a month. And no app for guests, where WedShoots makes every guest install one.'],
  ] },
  { id: 'album', title: 'Guest photo album', items: [
    ['Do guests need an app or an account?', 'No. Guests scan the QR code on their table, or type the 8-character code at toastroll.com/e, and upload from their phone’s browser. No app, no sign-up.'],
    ['What do we print for the tables?', 'Table cards, four to a page on A4 or Letter. Each card has a QR code with your initials in the middle and a short link for guests who can’t scan.'],
    ['Can the QR go on our invitations too?', 'Yes. Publish your guest page and the same QR shows guests the schedule items you choose, the venue with a map link, what to wear, where to stay, and links to your RSVP form and honeymoon fund. On the day it opens the photo upload. The guest page is free; photo uploads need the album.'],
    ['Are photos kept at full quality?', 'Yes. Every photo and video is stored as the original file: up to 50 MB per photo and 1 GB per video (3 minutes), with fair use of 100 GB per event.'],
    ['Can guests see each other’s photos?', 'Yes, guests with the code can view the album by default. You can turn that off, and hide or delete any photo from your dashboard.'],
    ['Can guests keep uploading after the wedding?', 'Yes, until the album closes. Guests often add their best shots the next morning.'],
    ['How long are the photos kept?', 'Until 365 days after your wedding or payment, whichever is later, plus 30 days to download. We email you 30, 7 and 3 days before the album closes.'],
  ] },
  { id: 'day', title: 'Planning and the day', items: [
    ['Can we track the budget in our own currency?', 'Yes. Any currency, mixed if you pay suppliers in different ones, with planned against actual, payment due dates and photos of receipts. We email reminders 7 days and 1 day before each payment.'],
    ['What do our suppliers see?', 'One private link each, no app and no login. The DJ sees only the DJ’s moments and instructions, with a Now and Next countdown in venue time. Page labels come in English, Spanish, Italian, French, Portuguese, Greek, Thai or Hindi. They never see the budget, guests, photos or other suppliers’ instructions.'],
    ['Can the DJ and photographer get a music list and a shot list?', 'Yes, with the Full wedding. Add music cues to each moment (the song, and when to start it) and the must-take photos. Each supplier sees theirs on their page and ticks them off as they go.'],
    ['What does Draft call times do?', 'On the Suppliers tab of the Full wedding, one button asks an AI to read your timeline, the forecast and the sunset, and suggest when each supplier should arrive and be ready, with a one-line reason each and a list of things to look at, such as an outdoor moment after sunset. You untick what you disagree with and press Apply; nothing is saved until you do. Only the timeline, supplier names and roles are sent, never phones, emails, prices or photos.'],
    ['What happens when we run late?', 'Tap Running late on a moment and pick +5, +10, +15, +30 or your own number. That moment and every later one moves; fixed times like fireworks stay put, and you’re warned about any clash. Supplier pages update within 30 seconds, suppliers with an email get one in their language, and a WhatsApp message is ready to send. One tap undoes it.'],
    ['What if it rains?', 'With the Full wedding, mark moments as outdoor and write a plan B for each. You see the forecast for your venue in the week before, and the sunset time for portraits and fireworks. Switch to plan B and your suppliers’ pages show it.'],
    ['Can we use Claude or another AI assistant with our wedding?', 'Yes, with the Full wedding. Create a private link in Settings and paste it into Claude (claude.ai, the desktop app or Claude Code) or any assistant that accepts an MCP link. Then ask what’s left to pay, add the first dance at 10:30pm, or say you’re running 15 minutes late and every supplier’s page moves. It can read and edit your plan and budget; it can’t delete anything, see your photos or learn your admin code. Make a new link or disconnect at any time.'],
  ] },
];
export const ALL_FAQ = FAQ_GROUPS.flatMap(g => g.items);
const HOME_Q = ['What is Toast Roll?', 'How much does Toast Roll cost?', 'Do guests need an app or an account?', 'Are photos kept at full quality?', 'How long are the photos kept?', 'What do our suppliers see?', 'What happens when we run late?', 'Can we get a refund?'];
export const HOME_FAQ = HOME_Q.map(q => ALL_FAQ.find(f => f[0] === q)!);
