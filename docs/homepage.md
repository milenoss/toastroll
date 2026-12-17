# Homepage: one scroll through the wedding day

Status: reviewed 17 Dec 2026, approved by Milen with both visible changes (cookie bar, founder caption), built on branch `home-3d`. Look and motion: the approved prototype (`~/personal/toastroll-home-prototype`, v7). This spec covers what has to be true when it becomes the real `/`.

## Outcome
A couple who has never heard of Toast Roll scrolls once from golden hour to fireworks and understands: guests scan a code and share photos, and the plan, seating, suppliers and voice notes live in the same place. They press **Create your wedding** (`/new`) or look at a sample. Nothing that works today stops working: search content, old links, cookie choice, guests who type toastroll.com.

## What is on the page
1. Header: logo, Photos, Pricing, For planners, Sign in, Start free.
2. The day: one pinned scene, 8 stops (name, table card with a working QR to `/sample-album`, seating, suppliers, running late, songs, voice notes, fireworks). A slider does the same as scrolling. Three full-screen planners open from it (seats, day, voice) and give the scroll position back on close.
3. Price: $0, $39, $79; a small stage that fills as the plan grows; the full list of what each includes, always readable.
4. Founder: the 3D couple and the founder's sentence, with a visible caption under the picture: "An illustration, not our wedding photo". Then the 8 home questions (`HOME_FAQ`), then More questions.
5. Footer: every link the current home footer has, social links, support email, Cookie settings, and the note that pictures are AI-generated and people are 3D models.

Changes from the prototype: a "Guest? Enter your code" link at the table card stop and in the footer; Replay, unlimited guests and AI assistants added to the price lists; business plans linked from the footer, because the header link is hidden on phones; real internal links; the link to the sample DJ page (`/sample-dashboard#dj`) is back, at the suppliers stop. Every other page keeps its current header and footer for now, so the two looks will differ until those pages are redone.

The comparison table moves to `/compare`.

## How it is built
**Its own document.** `home.html` + `src/home/` is a second Vite entry. The build renders `src/home/Page.tsx` to static HTML and writes it as `index.html`; React is not sent to the browser on `/`. The app template (`index.html`, `src/app/main.tsx`) keeps serving every other page. Why: the new page's styles and the app's 120 KB stylesheet both define `.btn`, `.nav`, `h2` and more, and the scene drives the DOM directly. Two documents means no clashes, less to download, and no teardown code.
- Going to `/` or `/#…` from inside the app becomes a normal page load (`go()` handles it). Back and forward work as normal browser history.
- `consent.ts` stops importing every page, so the homepage can use the same cookie choice, the same page view event and the same storage key. The bar looks like the new page and sits at the bottom. While it shows, the stage is shorter by the bar's height, so it never covers the slider or a button. Changing the choice later reloads the page, as it does today.
- `visit.start` runs on `/`, so sign-ups keep their source.
- Vite config: the two entries go under `environments.client.build.rollupOptions.input` (`index.html`, `home.html`). The top-level `build.rollupOptions.input` also reaches the Worker build and fails.
- `home.html` carries every head tag `index.html` has, including the icons, manifest, `color-scheme`, `darkreader-lock` and the Bing and Pinterest verification tags. Nothing from the prototype's head ships.
- `scripts/prerender.mjs` reads the app template first, then writes the homepage over `index.html`. All app shells and `404.html` keep using the app template. The built `home.html` is deleted afterwards, so `/home` is not a second homepage. The `const HOME` literal stays (a test reads it). The sitemap date for `/` follows `src/home/`.
- `Landing.tsx` keeps only `Footer`, which four other files import. The old homepage component, its styles and unused pictures go. The checks in `test/sample-dashboard.test.tsx` that guard the homepage (no business prices, one Claude mention, the tool links, 8 questions) move to tests of the new HTML.
- In development a small dev-only plugin serves `/` from `home.html`, with the page rendered on the server the same way the build does it.

**Scripts.** `src/home/` holds the scroll stage, the planners and the 3D scenes as ES modules. three.js 0.180 and anime.js 5.1 sit in `src/home/vendor/` with their MIT notices because npm is blocked on the machine this was built on; replace them with the packages later. CI's `npm ci` and lockfile check do not cover these files. Ported scene files are plain JS with a small `.d.ts` for what TypeScript imports. The 3D code is a separate chunk, requested only after the first picture has painted.

**Images** go in `public/home/`, cached for a day through a new `/home/*` rule in `public/_headers`. Small versions on portrait screens. Only the first frame's pictures load at high priority; night, close-up, glow and price pictures wait.

## Edge cases
- No JavaScript: headline, prices, all questions, all links and the table picture are readable, with no empty screens to scroll through. Done in CSS with `@media (scripting: none)`: the stage becomes normal height and every stop is visible, one under another.
- No 3D, or 3D lost later: still pictures. Planners still work with flat labels.
- Reduced motion: no scrubbing, no petals, no loops; every stop is reachable.
- Short windows (700 px and less), phone landscape, 320 px wide: nothing overlaps or is cut off.
- Old links: `/#product` (new anchor at the start of the stage), `/#photos`, `/#pricing`, `/#faq` land on the right place, from another site and from inside the app.
- A visitor with no cookie choice sees the bar; a past choice is kept. No Google request before Accept.
- Back from `/new` returns to the same stop. Coming back with a planner open leaves a working page.
- Print uses the same flat layout as no JavaScript.
- Dark mode extensions: keep `color-scheme: only light` and `darkreader-lock`.

## Search
Title, description, canonical, Open Graph, and the Organization, WebSite, SoftwareApplication and FAQPage data stay as they are. One H1. The H1 changes to "One app runs the whole wedding day." and the line under it keeps "guest photos"; this is the one ranking risk, so compare Search Console 4 weeks after launch. All internal links the old home page had are still there.

## Done when
1. Browser checks (`scripts/check-home.mjs`; how to run it is at the top of the file and in CONTRIBUTING.md), run locally with one command against the built site served by the Worker with its real headers, at 1440x900, 820x1180, 390x844, 360x640, 844x390 and 320x568: all 8 stops, the three planners, the price choices, fit, overlap, the cookie bar shown and dismissed, and every edge case above. No console errors.
2. Unit tests in CI on the rendered HTML: one H1, every HOME_FAQ answer, the three prices, all four anchors, every link the old homepage had, the head tags, and the guards moved from the old homepage. `consent` still tracks exactly the marketing pages.
3. Phone (390x844), compressed bytes before 3D: 1 MB or less. Largest picture painted within 2.5 s in Lighthouse's mobile profile. No single task over 200 ms with the processor slowed 4 times, measured with a long-task observer.
4. `typecheck`, `test` and `build` pass here and in CI. Screenshots of three other pages match before and after.
5. Screenshots of every stop on a desktop and a phone size are looked at and compared with the prototype.
6. Nothing is merged or deployed without Milen's yes. Rolling back is redeploying the previous version.

## Not in this change
The dashboard, the couple picker, new prices, new copy on other pages.
