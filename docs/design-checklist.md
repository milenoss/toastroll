# Night design: page-by-page checklist

Goal: every page and screen of toastroll.com uses the night design (night-sky background, Funnel fonts, white rounded panels, pill buttons) and every internal link works.

How it's checked (`look` = desktop 1280 and phone 390 screenshots, plus an automatic check):
- **Look:** `html.dn` is on; no Fraunces or Plex Mono text, except the printed table card, which keeps its card fonts; no text below 3:1 contrast; no sideways scroll on a phone; no script errors.
- **Links:** every internal link on the page returns 200, and the page has links in from other pages. The footer is on every page and holds the main ones.

Last full run: 22 Dec 2026, 61 pages and screens, 0 problems. 54 unique internal links, all 200.

## Public pages (sitemap)
- [x] `/`
- [x] `/guides/father-of-the-bride-speech`
- [x] `/guides/best-man-speech`
- [x] `/guides/groom-speech`
- [x] `/guides/maid-of-honour-speech`
- [x] `/tools/wedding-qr-code-generator`
- [x] `/tools/wedding-hashtag-generator`
- [x] `/blog`
- [x] `/blog/best-free-wedding-qr-code-generators`
- [x] `/wedding-table-number-template`
- [x] `/blog/wedding-guest-book-alternatives`
- [x] `/guides/wedding-checklist`
- [x] `/guides/average-wedding-cost-uk`
- [x] `/sample-album`
- [x] `/sample-dashboard`
- [x] `/sample-venue`
- [x] `/faq`
- [x] `/free-wedding-rsvp`
- [x] `/free-wedding-seating-chart`
- [x] `/wedding-seating-plan`
- [x] `/wedding-photo-qr-code`
- [x] `/live-wedding-slideshow`
- [x] `/how-to-collect-wedding-photos-from-guests`
- [x] `/google-photos-shared-album-wedding`
- [x] `/vs/zola`
- [x] `/vs/the-knot`
- [x] `/vs/joy`
- [x] `/vs/bridebook`
- [x] `/compare/wedibox-alternative`
- [x] `/compare/pov-alternative`
- [x] `/compare/kululu-alternative`
- [x] `/compare/guestpix-alternative`
- [x] `/vs/wedshoots`
- [x] `/vs/weduploader`
- [x] `/google-drive-wedding-photos`
- [x] `/icloud-shared-album-wedding`
- [x] `/whatsapp-wedding-photos`
- [x] `/wedding-day-timeline-template`
- [x] `/wedding-order-of-the-day`
- [x] `/plan-your-wedding-with-ai`
- [x] `/wedding-run-of-show`
- [x] `/compare`
- [x] `/wedibox-vs-guestpix`
- [x] `/kululu-vs-guestpix`
- [x] `/how-to-collect-photos-from-a-group`
- [x] `/terms`
- [x] `/ai-connector`
- [x] `/privacy`
- [x] `/blog/night-before-wedding`
- [x] `/blog/wedding-group-photo-list`

## App screens
- [x] `/new` create a wedding
- [x] `/admin` sign in, and the dashboard (own sky design)
- [x] `/admin/recover`, `/admin/confirm`
- [x] `/pro`, `/pro/recover` planners and venues
- [x] `/oauth/authorize` connect an AI assistant (shows an error without its OAuth parameters)
- [x] `/e` enter a guest code, `/e/:code` guest album (upload, voice note, pose idea)
- [x] `/s/:token` supplier page
- [x] `/show/:token` venue slideshow (navy side panel, QR on a white card)
- [x] `/i/:token` RSVP invitation (own 3D design)
- [x] 404 page

## Separate designs, on purpose
- `/` homepage and `/sample-dashboard`: own 3D documents, already in the night design.
- Printed table card (sample album, QR tool, dashboard Photos): keeps its print fonts.

## Fixed in this pass
- Grey notes (dates, "checked on", "See the US version") were light grey on the light panel on about 40 pages. They now use the dark muted colour.
- Hashtag and table-number tools: "optional" labels were too faint.
- Supplier page: lost its inner spacing; now a padded panel, 560 px wide on desktop.
- Venue slideshow: was the old white paper side panel; now navy with the QR on a white card and a white pill button.
- `/wedding-seating-plan`: the top-table order line did not wrap and made the phone page scroll sideways.
- Links in: `/ai-connector` (had 1), `/how-to-collect-photos-from-a-group` (2) and `/sample-venue` (3) are now in the footer; the AI planning guide links to the AI connector page.

## Not checked
- Real iPhone Safari, and the WhatsApp and Instagram in-app browsers.
- Signed-in planner dashboard (`/pro` with a team code) and `/admin/confirm` with a real email token.
- The slideshow with photos playing (checked empty, with the QR).
