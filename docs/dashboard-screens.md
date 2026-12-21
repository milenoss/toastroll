# Signed-in dashboard, steps 2 to 5: every screen like the sample

Status: draft 20 Dec 2026, independently reviewed the same day (15 findings, resolved below; where a line below and the review section differ, the review section wins). Milen, same day: "redesign it all how it looks in sample dashboard for the features" (named: photos, voice recorder, table, must-take photos, day plan). Builds on step 1 (`docs/dashboard.md`), same branch. Phone first. Nothing is deployed before Milen has seen it.

## Outcome
Every section looks and moves like `/sample-dashboard`, with the couple's own data. Nothing a couple can do today is lost: what the sample doesn't have (it is a demo) moves into a row, a sheet or a "More" button in the sample's style.

## Shared
- The light panel goes. Sections sit on the night background in the sample's layout: heading with a one-line summary and at most two buttons, a 3D stage where the sample has one, then plain rows. Sheets stay light. Values come from `src/dash/style.css`; new rules go in `night.css` under `html.dn`, screen only.
- One `Stage` component (`src/app/Stage.tsx`): takes a scene, labels and a pick handler; does sizing, drag to turn, HTML labels over the canvas, "Hide 3D" / "Show the 3D view" (remembered on this device). It draws only when on screen with the tab visible, keeps moving while seen (Milen, 20 Dec: resting froze the figures until a tap), and at most 1.6x pixels. Canvases live for the page's lifetime: the couple, one for day and voice, one for the room. Lost graphics memory or no WebGL: the stage goes away and the rows carry on; every action is possible without 3D.
- Labels are real buttons. Stages are extras, never the only way to do something. Drag on a stage must not block scrolling the page on phones.
- Menu: Home, Day plan, Seating, Photos, Voice notes, Suppliers, Music, Must-take photos, Budget, Guest page, Claude, Settings. Replay leaves the menu: its content is Photos by moment plus Voice notes, as in the sample. `#replay` opens Photos. Phones: bar unchanged; Photos and Voice notes are two halves of one switch at the top of both. Members: no Photos, Voice notes, Budget, Claude or Settings.

## Day plan
- Order: day tiles (only with more than one plan), heading and "Add a moment", stage, running late, rows. Weather and sunset line, warnings, plan B, travel gaps, golden hour, suppliers, songs and photo counts, "Done" and "Fixed time" stay on the rows. Templates, Wedding details, Print, Clear, Rename, Delete plan stay behind More.
- Stage shows the open day's moments in order on the path, shifted by how late each is. Tap one (or arrows): the camera goes there and its row is marked. Tapping a row opens today's sheet.
- Which scene: by title, using the rules in `emoji.ts`: ceremony, drinks, dinner, speeches, cake, first dance, sparklers, fireworks. Each scene is used once per day; every other moment gets a flower stand. Up to 20 moments in 3D (12 stands); later ones are in the list only. Sparklers and fireworks need separate rules. Logic in `src/shared/scenes.ts`, with a test.
- Running late is one bar, as in the sample: "Running late from" + moment + 5, 10, 15, 30, and "Other" for today's full menu. Shown only when today's rules allow it (on the day; Full wedding, else Unlock), and it uses the existing shift call, result panel and Undo.

## Seating
- Left: search, Everyone / No chair, guest rows with note and table. Right: the 3D room with table numbers; tap a table to go in and see names on chairs. Choose a guest, then a table (stage, or the "Where should … sit?" buttons). Phones: stage first, then the list.
- The room is built from the couple's own tables: `seating(canvas, { tables: [seats…] })`. No `tables` gives the 12 tables of 8 that the homepage and sample use, unchanged. Grid sized to the number of tables; table radius and chair spacing grow with seats. It is rebuilt when the number of tables or seats changes, after a short pause. Over 30 tables or 300 seats: no room, table cards instead.
- A guest has a table, not a chair, in the saved plan. Chairs fill in list order. No data change, so the connector and Claude are unaffected.
- Kept: edit guest and note, delete, paste and import, add, rename, seats, remove table, full-table refusal, undo, print, save status and retry, drag on computers (onto table rows). Table settings are in a sheet opened from the table; below the stage, the tables as cards with names, always there.
- The free public planner keeps its present look and code path. `Planner.tsx` splits into the shared logic (a hook) and two views.

## Photos
- Heading "N from your guests", Download all, Options (Select, Guests can see the album, From, Sort by picture when on). Named Options, not More: the phone bar already has a More. The QR card shows in full above (Milen, 21 Dec: the QR must be visible without a tap); always, even after the wedding. The newest five on a string, then moment filters, then a tight grid. The viewer gets the sample's look and keeps hide, delete, next and previous.
- Filters (Full wedding): All, then each moment that has photos, Before, After, Unsorted, and "Pocket shots". They use the existing Replay calls. In a filter, the viewer has "Move to". Pocket shots keeps "Keep" and "Hide all". Set time zone and "Sort existing photos" show as one row above. Other plans: All only, and one unlock line.
- QR card, unpaid, frozen, expired, deletion and payment states: same content, new look.
- Photos no longer lists voice notes. `GET /api/photos` gets `kind=media` or `kind=notes`; without it nothing changes, so Download all still includes voice notes.

## Voice notes
- The tape recorder stage, a now-playing bar (play, name, time, progress), then rows: name and the moment. Tap to play; the reels turn while it plays, and playing the next stops the last. "Only the two of you can hear them."
- Each row: Move to, Download, Delete (with confirm).
- The couple don't record here; guests do, from the QR code. So instead of the sample's "Record a test note" there is "Guests record from your QR code" with Share or print. Length is shown once the file has loaded, because it isn't stored.
- The 3D moves to a made-up level, not the real sound, as in the sample's own notes: reading the sound of a file from another address can mute it.
- Empty, and not on Full wedding: the still stage with what it is for, and QR or Unlock.

## Must-take photos, and Music
The sample has neither, so they use its pieces.
- Must-take: the mood board hangs on the same string as Photos, then "n of m taken" with a progress bar, then shots as rows under their moment, must-haves starred, ticked ones struck through with who and when. Add common photos, Custom photo, Pinterest link, captions, remove: as now.
- Music: playlists, then songs as rows by time. Same actions.
- Music prototype (Milen, 21 Dec): a record player on the voice court (`kind="music"`). One guest per song, up to six; a played song's guest dances. Tap a song: the tonearm swings on, the label and the bar under the stage show it, its guest dances hardest. Looks only: no audio.

## Suppliers, Budget, Guest page, Claude
- Suppliers: the sample's table (Who, Arrives, Their page, action); on phones each is a row. Link status, WhatsApp, email, call times draft, rules, languages, new link and remove stay, in the supplier's sheet or below.
- Budget: the three sums with the paid bar, then the table with "Mark paid" where one payment is left. Currencies, receipts, files, payments stay in the line's sheet.
- Guest page: settings on the left, phone preview on the right, updating as they type; on phones the preview is below. Pose ideas, publish, share stay.
- Claude: a short page with the three steps and example questions, and a button to Settings, where `ConnectorBlock` (private link, unlock, new link, disconnect, connected assistants) stays unchanged and exported. Public help text saying "Settings → AI assistant" stays true.
- Settings: new look only.
- Built (21 Dec): Suppliers' "Arrives" is the first plan day's arrival ("–" if none); language under the name; contact and timeline count only in the sheet. Budget rows open the line's sheet; "Mark paid" shows when exactly one payment is unpaid, else "Open". The next payment is a line under the sums. Guest page preview shows typed text before Save, and the real guest-page sections (`GuestHub`). Claude's button opens Settings at the AI assistant card.

## Supplier crew and Must-take shoot (Milen, 21 Dec: "suppliers should show the 3D characters, must-take should show photographers")
Two new scenes on the same court as Voice notes and Music (`worlds` canvas, new `Kind`s `crew` and `shoot`). Both are extras like every stage: the rows below still do everything, and with WebGL off or 3D turned off they simply aren't there.

**Suppliers: the crew.** Above the table, one 3D figure per supplier, standing in a loose arc and doing their homepage move.
- Figure by role: photographer, videographer → Elena (camera); DJ, band, MC → Luca (headphones); caterer → João (tray); florist → Claire (bouquet); coordinator, venue, fireworks, other → Giulia (phone). Two of the same role look the same; their labels tell them apart.
- Label over each figure: the supplier's name, and their role under it. Tap a figure or its label: that supplier's sheet opens, exactly as tapping their row does. The figure of the open sheet is lit up.
- Order: the table's order. Up to six figures; with more, the first six and a line under the stage, "and n more in the list".
- No suppliers: no stage, just today's empty state.
- Adding, editing (a new role changes the figure) or removing a supplier shows in the crew without reload.

**Must-take photos: the shoot.** At the top of Must-take, above the mood board: the couple posing in the middle and the photographers around them on tripods, as in the Day plan's portraits scene.
- One photographer per photographer or videographer supplier, up to two (Elena with a camera; a videographer stands at a tripod with a video camera). Label over each: their name.
- None yet: one photographer figure anyway, labelled "No photographer yet"; tapping it opens Suppliers. Today's note stays.
- The flash fires every few seconds. A shot ticked as taken (by the photographer, seen while the screen is open) fires every flash at once and the couple changes pose. With all shots taken, the couple cheers.
- The "n of m taken" line stays under the stage as now.

**Not in this change:** the couple's own characters, new supplier roles, sound.

**Review findings (21 Dec) and how they are resolved:**
1. Order is the rows' order as the server sends them; figures and labels are keyed by supplier id, so a figure only moves when its row moves.
2. Code: new `makeCrew` and `makeShoot` in `worlds.js`, chosen by name in `prep`/`open` (not the voice fallback); `Kind` gains `crew` and `shoot`. `crew(list)` takes `[{id, kind}]`; `at(i)` places each label; the HTML label is the main tap target (keyboard reaches it), a tap on the figure is a second way. They reuse the cached people and the court on the one `worlds` canvas, so no new graphics context.
3. The figure whose sheet is open stands on a soft light ring; nothing is lit with the sheet closed.
4. Phones (≤ 480 px wide): the crew stands in two rows of three; labels show the name only, cut with "…" after 10 letters (full name and role in the label's accessible name); targets stay 44 px.
5. The seventh supplier on is reached from its row, as now; the "and n more in the list" line is plain text.
6. Shoot figures are at the Voice notes guests' size. Photographer: Elena with her camera. Videographer: a guest at the tripod camera from the Day plan portraits scene, with a small red light on it. With three or more, the first two in row order.
7. "The couple" is the generic bride and groom pair from the homepage (`pairOf('pair')`), cycling its poses; not the couple's own characters.
8. "No photographer yet" opens Suppliers with the menu's own screen change, for anyone who can see Must-take (members can see Suppliers too). It never adds anything.
9. Only the photographer ticks shots (on their own page); the dashboard hears of it by reload or the wedding-day poll. So the flash fires when the taken count goes up while Must-take is open, from any source; opening the screen never fires it. (Changed while building, 21 Dec: the reviewed rule would never fire.) Un-ticking: the couple goes back to posing. Cheer only when the count reaches all of them and there is at least one shot.
10. Reduced motion: figures hold still, no flash, the cheer is a still arms-up pose, the camera does not move.
11. Criterion 9 includes visiting Suppliers and Must-take; criterion 3 (WebGL off, keyboard only) covers both scenes.

**Acceptance criteria (added):**
12. Each role shows its figure; tapping a figure opens the right supplier's sheet; seven suppliers show six figures and "and 1 more in the list"; adding, changing role and removing show without reload.
13. Must-take shows one figure per photographer/videographer supplier (0 → "No photographer yet" that opens Suppliers, 3 → two figures); ticking a shot fires the flash; all taken → cheer.
14. Criteria 1, 3, 9, 10 and 11 hold for both new scenes; reduced motion: no movement, flash off.

## Build order, each checked and committed on the branch
A. Shared and Day plan. B. Seating. C. Photos, Voice notes, Must-take, Music. D. The rest. Milen looks after each; live when Milen says so.

## Edge cases
No moments, 1 moment, 40 moments, after midnight, two moments with the same title, several days. 0 tables, 1 table, 1 seat, 30 seats, 40 tables, two guests with the same name, long names. 0, 1 and 2,000 photos; only voice notes; a note that won't play; a file that failed. Names in any script. A change saved from another device while the stage is open. Reduced motion: no movement, camera jumps.

## Acceptance criteria
1. At 320x568, 375x667, 390x844, 844x390, 820x1180, 1024x768 and 1440x900: no sideways page scroll, nothing behind the bar, targets at least 44 px, text contrast at least 4.5:1, on every screen.
2. Side by side with the sample at 390x844 and 1440x900, Day plan, Seating, Photos, Voice notes, Suppliers, Budget, Guest page have the same layout and look. Milen judges.
3. Every action listed in "Kept" or "stay" above works, including with WebGL off and by keyboard only.
4. Day: adding, deleting, moving and running late show in the stage and the rows, and survive reload.
5. Seating: seating, moving, unseating show in the room, rows and cards, survive reload, and print is the same as before. The free planner is unchanged.
6. Photos: each filter shows the same photos as Replay does today. Guests never get voice notes. Server tests for `kind`.
7. Voice: plays, stops, one at a time, stops on leaving the screen; move, download and delete work.
8. Members see no photos, voice notes, budget, Claude or settings, also by typing the address.
9. Leaving and coming back 20 times makes no new graphics contexts and no page errors; 3D frames stay under 20 ms on this laptop.
10. Homepage, `/sample-dashboard`, guest, supplier and free planner pages, and all printing unchanged. No orange, peach or yellow backgrounds, borders or underlines outside the 3D scenes.
11. Typecheck, all tests and build pass.

## Not in this change
RSVP. Saving an exact chair for a guest. New data other than the `kind` filter. The couple's own characters inside the other scenes.

## Review findings and how they are resolved
1. **Photos keeps everything it has:** slideshow (`ShowBlock`), change guest code, photos kept until, open as guest, QR PNG, Unhide, Select with Save to phone and delete, the download progress / failed / retry card, "No album yet" and paid states. They sit in More, the QR sheet, or a row under the heading.
2. **Hidden items:** shown only in All, with the Hidden flag and Unhide, as today. Moment filters use Replay, which leaves hidden ones out; their counts say so ("not counting hidden"). The viewer in a filter has Hide and Delete as well as Move to. Criterion 6 reads: each filter shows what Replay shows today.
3. **Every Replay group is a filter** in the server's order: Before, each moment, Between moments, After, Unsorted, Pocket shots. When the only group is `day` (no moments or no time zone), no filters, and the existing "Set time zone" / "Add moments" line.
4. **`kind` changes only `items`.** `total`, `notes` and `people` stay as now, so Download all, Home and From keep working. The grid shows `total − notes` as its count. Any other value of `kind` is ignored. Test in Vitest.
5. **Claude:** see the Claude line above. Nothing moves out of Settings.
6. **Addresses:** `View` gains `voice` and `claude`; `MEMBER_HIDDEN` gains both. `#replay` is rewritten to `#photos` with `replaceState`. Home's Replay card opens Photos, its Voice notes card and the `replay` need open Voice notes. While Voice notes is open the phone bar marks Photos (the sample's `tabOf`).
7. **Seating room:** `seating(canvas, { tables })` gains `rebuild(tables)`, which disposes the old geometry, materials, textures and instanced meshes on the same renderer (one context, never a second renderer). The glow ring is sized to the seat total; grid, shadow box, fog and camera distances scale with the room size. 3D up to 24 tables and 12 seats a table; past that, table cards only. Homepage and sample call it without `tables` and get exactly today's room (checked by `check-home.mjs` and `check-dash.mjs`).
8. **Day stage:** uses `order(ids, mins)` and `focus` only, never `late()`. Built once with `spare: 12`, `strip: true, solo: true`, on first visit to Day plan, not on Home. Only the fireworks scene keeps its own fixed spot; "Fixed time" on any other moment shows as the row tag and a lock on its label.
9. **Voice:** one guest stands by the recorder for each voice note, up to six (`crowd(n)`); none until the first note. Playing a note turns the camera to its guest (notes past the sixth: the whole scene).
10. **Running late:** the bar's "Other" opens today's existing menu (−5, custom −120 to +240). The moment sheet keeps its route to it at any time, with Unlock if not Full. The bar shows when today's `lateOnRow` rules allow, else nothing.
11. **Graphics on iPhone:** at most three contexts, as in the sample. A stage not visited for 60 seconds frees its context (`forceContextLoss`) and is rebuilt on return. Each stage handles losing its context by itself. Criterion 9 adds: checked in Safari on the iPhone simulator, and on a real iPhone before going live.
12. **Text on night:** `night.css` gives light colours to `.note, .cap, .hint, .eyebrow, .field label, .switch, .link, .empty, .status`, tables, and rows when they sit on the night background. Cards and sheets stay light with dark text. Criterion 1's contrast check is run by script on every screen.
13. **Voice length:** when the browser gives no duration, the row shows "–:–" and the bar counts play time only. If a link has expired (one hour), the list reloads once and tries again.
14. **Tests and exports stay:** `Replay` stays as the component for the filters (its test still passes), `readLocalPlan` and `shouldAdopt` stay in `Planner.tsx`, the free planner keeps `Planner` with `local`, its look and its print portal. Tab components keep their names and props where tests use them.
15. Pixels at most 1.5x on phones and 1.6x elsewhere. The photo viewer and sheets add no history entry, as now: back closes nothing and goes to Home. The note list asks `replay=1` for each note's moment. Chairs follow list order, so names can shift when someone is unseated: said once in the seating help line.
