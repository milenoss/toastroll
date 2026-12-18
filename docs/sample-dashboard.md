# Sample dashboard: the couple's dashboard in the homepage look

Status: draft 18 Dec 2026, reviewed the same day (independent review, 8 findings, all resolved below), approved by Milen 18 Dec 2026 ("build it"); built with parallel agents, checked like for like against the prototype. Look and behaviour: the approved prototype v2 (`~/personal/toastroll-home-prototype/dash2`, "Tim & Kylie" lettering version). This spec covers what has to be true when it replaces today's `/sample-dashboard`. The signed-in dashboard (`/e/...`) does not change here; each of its features gets its own spec later.

## Outcome
Someone who clicked "See a sample" on the homepage lands in what feels like the same night venue: dark, live 3D, big white type. They can click through a full sample wedding (day plan, seating, photos, voice notes, suppliers, budget, guest page, Claude), try running late, seat a guest, play a voice note, and dress the couple as themselves. Nothing they do is saved to a server. They leave with **Create your wedding** (`/new`). Nothing that works today stops working: the page's Google title and description, the `#dj` link from the homepage, the links in the footer, llms.txt.

## What is on the page
The prototype's views, chosen with the hash in the address (`#home`, `#day`, `#seating`, `#photos`, `#voice`, `#suppliers`, `#budget`, `#guest`, `#claude`; phones also get `#more`). A side menu on desktop, a bottom tab bar on phones (Home, Day, Seating, Memories, More).
1. **Home:** "Tim & Kylie" huge behind the dancing 3D couple, a countdown to the day, what needs them next, and the "Make them you" character picker.
2. **Day plan:** the moments in a list, the 3D world of the selected moment above it, and Running late (pick a moment, 5/10/15/30 minutes; fixed moments like the fireworks stay put).
3. **Seating:** 12 tables in 3D, guest list with search, tap a guest then a table.
4. **Photos and Voice notes:** guest photos by moment, a slideshow; voice notes to play, and one test recording that stays in the browser.
5. **Suppliers, Budget, Guest page:** plain tables and forms, same look.
6. **Claude:** the ask-and-watch demo from the prototype (example questions that change the sample wedding) and the three connect steps, with the link to `/plan-your-wedding-with-ai`.
7. A visible line on every view: "Sample wedding. Nothing here is saved." and a **Create your wedding** button (`/new`) in the menu.
8. Footer under every view: the homepage's footer, same links.

Changes from the prototype:
- **`#dj` comes back:** a view (not in the menu, reached from Suppliers "See Luca's page" and from the homepage link `/sample-dashboard#dj`) showing the DJ's page in Italian, like today: greeting, his times, fixed fireworks, "times update by themselves". It follows Running late done on the Day plan view.
- The prototype's "Prototype" note becomes the sample line above. No "prototype" word ships.
- The picked characters show only on the Home couple, as in the prototype. Shortcut, written down in the code.
- The wedding date moves with the calendar, so the sample never shows a past date: the first Saturday on or after today + 60 days (the prototype hard-codes 12 Jun 2027). One small function with a fixed-clock test.
- The Claude view uses the prototype's demo (it changes the sample wedding in front of you) instead of `AskDemo`. `AskDemo` stays on `/plan-your-wedding-with-ai` with its tests. llms.txt's line ("a demo of asking Claude to update the plan") stays true.
- Kept from today's page: a link to `/sample-album` on Home, and a closing "Want this for your wedding?" block with **Create your wedding** at the end of Home.

## How it is built
**Its own document, like the homepage.** `dash.html` + `src/dash/` is a third Vite entry under `environments.client.build.rollupOptions.input`. No React in the browser. Why: the prototype is plain JS and the homepage already proves the pattern; porting to React would be a rewrite of the same screens.
- The prototype's `app.js`, `picker.js`, `vibe.js`, `style.css`, `night.css` move to `src/dash/` with only these edits: imports instead of globals, asset paths, the changes above. They stay plain JS like `src/home/stage.js`.
- 3D: reuse `src/home/three/` and `src/home/load3d.js` (`build3` queue, lost-context fallback). The prototype used a global `Scene3D` bundle and `window.duo3` / `window.want3`; these become imports and one small shared module in `src/dash/`. `build3(name, canvas, arg)` already passes options through (`{ still }` etc.). The prototype's later 3D changes are found by running Prettier on the prototype's `three/` files first and diffing against `src/home/three/`; only those hunks move (expected: `dressUp` and an optional `recast` on `founders`, plus the worlds used by Day and Voice). They are additive: the homepage never calls them. Phones draw at most 1.5× pixel density (the homepage fix of 18 Dec; the prototype's 1.6 and 1.8 caps go). A scene renders only while its view is shown and rests after 20 quiet seconds, as in the prototype.
- **Two pull requests.** First the shared 3D changes alone, checked with `scripts/check-home.mjs` (homepage unchanged). Then the page, the build, the tests and the removal of the old page.
- Fonts: Funnel Display (`src/home/funnel.woff2`), Petit Formal Script (`src/home/petit.woff2`), the logo font (`src/home/mark.woff2`), all already shipped; Funnel Sans is new (`src/dash/funnelsans.woff2`, 17 KB, from the prototype's `v4/`, OFL, licence line added to NOTICE).
- Pictures: the 12 dashboard pictures (8 `ph-*`, 4 `door-*`, about 480 KB, loaded when their view opens) go to `public/dash/`; backgrounds and stage pictures come from `public/home/`. The prototype's head (`noindex`, "Prototype" title) does not ship: `dash.html` copies `home.html`'s head tags.
- **Prerender.** `scripts/prerender.mjs` reads `dist/client/dash.html` as `dashTemplate` next to `homeTemplate`. A small map `{ '/': homeTemplate, '/sample-dashboard': dashTemplate }` replaces the `from === homeTemplate` check: both own documents get `<!--page-->` swapped, the app template keeps `<div id="root">`. The `PAGES` loop picks the template from that map, so `/sample-dashboard` keeps its title, description, canonical, social tags and sitemap entry from `PAGES`. `dash.html` is deleted afterwards like `home.html`. The sitemap date for `/sample-dashboard` follows `src/dash/`.
- **Body.** `PAGES['/sample-dashboard'].render` returns `<Page />` from `src/dash/Page.tsx` (so `PAGES`' type and `prerender.tsx` don't change). It renders: the side menu as real links, the Home view's text, one short paragraph per view including the DJ page (what it does, for crawlers and no-JS readers), and the homepage footer. The script replaces `<main>` when it runs. The React app never mounts this page.
- **Navigation.** `go()` in `ui.tsx` does a normal page load for any path starting with `/sample-dashboard` (so `/sample-dashboard#dj` too), like `/`. That covers `SampleVenue.tsx`, `pages.tsx`, the footer links in `links.ts`. Back to a React page is a normal document load. Inside the page, views are hash changes, so back and forward move between views.
- The old `SampleDashboard.tsx` and its CSS (`/* /sample-dashboard */` block in `styles.css`) go. `AskDemo.tsx` stays.
- **Development.** The `homeInDev` plugin also serves `/sample-dashboard` from `dash.html`, rendered on the server the same way.
- **Cookie bar and analytics.** Same bar and storage key as the homepage (`src/home/cookie.ts`), but the page view reports `/sample-dashboard` (today's value), not `/`: `cookie.ts` takes the path from `location.pathname`. Switching views does not send more page views.
- **Security headers.** No change to `_headers`. The ported code uses no inline `<script>` and no `on…=` attributes in HTML strings (handlers are set from JS); inline `style=` is allowed by the current policy. The test recording plays from a `blob:` address, which `media-src` allows; the microphone is already allowed for our own pages.
- **Serving.** No Worker change: the static assets map `/sample-dashboard` to `sample-dashboard.html`, and `_redirects` already sends `/sample-dashboard/` there.
- Weight: 1 MB or less before the 3D, as for the homepage.

## Edge cases
- No WebGL, or the browser takes the graphics memory back: each 3D stage shows a still picture; every list and button still works.
- Reduced motion: no dancing, no letter rise, no autoplay; 3D shows a still pose.
- No JavaScript: the prerendered text, menu links and footer are readable.
- Microphone refused or missing: the record button says so; nothing else breaks.
- Storage blocked (private mode): the picker works for the visit and forgets.
- Unknown hash: shows Home. `#more` on a wide screen shows Home (More is the phones' menu). `#dj` is reachable on every width. Back and forward move between views.
- Phones: 320 px wide up to desktop, and sideways phones; no sideways scroll; tap targets 44 px.

## Acceptance criteria
1. Built `dist/client/sample-dashboard.html` has today's title, description, canonical and social tags, no `id="root"`, and the menu links, the per-view text (DJ page included) and the footer in its HTML. `dist/client/dash.html` does not exist. (Vitest, on the build output, like `homepage.test.tsx`.)
2. `/sample-dashboard#dj` opens the Italian DJ page, from the homepage link and from a React page's link. After "15 minutes late" from Dinner on the Day plan, his times from Dinner on move by 15 and the fireworks do not. (Unit test of the shift function; browser check of the page.)
3. Browser check at 1440, 1024, 390, 360, 320 and 844×390, on each view: opens, its main action works (add a moment, run late and undo, seat a guest, open a photo, play a voice note, send a supplier page, add a payment, change the guest page, ask Claude), no page errors, no CSP errors in the console, no sideways scroll, tap targets at least 44 px on phones.
4. The character picker changes the Home couple and is remembered on reload.
5. No network request except the page's own files and analytics after consent.
6. With WebGL off and with reduced motion: every view usable, no errors.
7. Weight before the 3D ≤ 1 MB; longest freeze while switching views under 200 ms on a phone profile with the CPU slowed 4× (a `scripts/check-dash.mjs`, built like `check-home.mjs`).
8. Homepage unchanged: `scripts/check-home.mjs` ALL PASS after the shared 3D change. This needs a real browser, so it is a manual gate before each merge, not part of CI.
9. All tests pass. `test/sample-dashboard.test.tsx` tests the built HTML (1), the date rule with fixed clocks, the shift rule, and the `#dj` text; `test/homepage.test.tsx`'s list of old links, which includes `/sample-dashboard#dj`, still passes. The AskDemo tests stay.
10. No yellow, orange or peach highlights in text or buttons.

## Not in this change
The signed-in dashboard; saving anything; picked characters in Seating or Day plan; real audio upload; translations of the sample other than the DJ page; a page view per view.
