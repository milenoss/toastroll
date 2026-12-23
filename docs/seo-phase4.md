# Phase 4: pages for features nobody can find yet

Status: Milen said "build it" on 23 Dec 2026 after the short design in chat, so the separate review was skipped. Branch `seo-phase4`.

## Why
Five features have no public page, so search engines and visitors can't find them. Search Console (90 days to 23 Dec) has almost no queries on these topics, so the search targets below are judgment, not data.

## Pages
Each page: one search target, a real product screenshot from a local test wedding ("Ana & Leo", seed `scripts/reviewer-wedding.sql` in wedsnap plus extra rows), links in from 2 existing pages' content, a footer link, an llms.txt line, and a sitemap entry (automatic from `PAGES`).

| Path | Target search | Plan, stated on the page | Screenshot | Linked from |
|---|---|---|---|---|
| `/wedding-guest-information-page` | wedding guest information page | Free | guest page: Where, What to wear, Stay and travel, Honeymoon fund | `/free-wedding-rsvp`, `/wedding-photo-qr-code` |
| `/wedding-photo-ideas-for-guests` | wedding photo ideas for guests | Pose card needs the $39 album open; the ideas list is free to read | guest page: voice note card and a pose idea | `/wedding-photo-qr-code`, `/how-to-collect-wedding-photos-from-guests` |
| `/audio-guestbook-alternative` | audio guestbook alternative | Full wedding ($79 once) | sample dashboard Voice notes | `/blog/wedding-guest-book-alternatives`, `/compare/wedibox-alternative` |
| `/wedding-budget-tracker` | wedding budget tracker | Free | Budget tab, totals in GBP with EUR lines converted | `/guides/average-wedding-cost-uk`, `/guides/wedding-checklist` |
| `/wedding-shot-list` | wedding shot list (plus must-play song list) | Lists free; photographer and DJ pages need Full | Shot list and Must-play songs tabs | `/wedding-run-of-show`, `/wedding-day-timeline-template` |

## Facts the copy must match (from the code)
- Guest page `/e/<code>`, same QR as the album. Fields: What to wear (500 chars), Stay and travel (500, https links clickable), RSVP link, Honeymoon fund link; schedule items only when ticked; venue with Open in Maps. Never shows suppliers, budget or seating. Free and shown before the album is paid. No gift registry field: only the honeymoon fund link.
- Pose ideas: up to 5, 100 chars each; empty means 5 built-in examples; "Another idea" shuffles without repeats; shown on the upload and thank-you screens while the album is open.
- Voice notes: Full only; up to 60 s from the guest's phone browser; only the couple hears them; play, download, move to a moment, delete; included in Download all.
- Budget: free; 15 categories; each line in its own currency; totals in a home currency at daily European Central Bank rates; payments with due dates and a paid tick; reminder emails 7 days and 1 day before; receipts (photo or PDF, 10 MB, 10 per line); a supplier with a price makes a linked line; up to 200 lines.
- Shots: 20 common-photo presets or custom, who's in it, a moment or any time, must-have star, n of m taken. Songs: song, artist, moment, when it plays, who gives the signal, listen link, one playlist link per day. Photographer and DJ tick them off on their own private page (Full).

## Acceptance criteria
1. All five paths render with one H1, title ≤ 60, description 150–155, ≥ 3 FAQs, ≥ 900 words in main (added to `BATCH2`).
2. Each is linked from at least 2 other pages' content (the existing SEO test) and from the footer.
3. Each shows its screenshot with width, height, alt and lazy loading below the fold.
4. llms.txt lists all five; the built sitemap includes them.
5. Every plan claim matches the facts above.
6. Full test suite and typecheck pass; desktop and 390 px screenshots show no sideways scroll and no script errors; all internal links on the new pages return 200.
