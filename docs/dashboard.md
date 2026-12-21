# Signed-in dashboard, step 1: menu, Home, look, couple and "Make them you"

Status: draft 19 Dec 2026, reviewed the same day (independent review, 12 findings, resolved below), approved by Milen 19 Dec 2026 ("ok build"). Milen asked for it the same day: "needs to be built with mobile in mind, basically everything". Look: the sample dashboard (`docs/sample-dashboard.md`). Nothing is deployed before Milen has seen it.

## Outcome
A couple signs in on their phone and lands in the same night venue as the homepage: their own names huge, the two of them dancing in 3D in front, and everything else one thumb-tap away. They make the characters look like themselves, and the characters look the same on their other phone and on the laptop.

## Order of work for the whole dashboard
1. This. 2. Day plan. 3. Seating. 4. Photos and voice notes. 5. Suppliers, budget, guest page, Claude. 6. RSVP. Until its turn, each screen keeps today's contents and behaviour, inside the new menu, fonts and colours.

## Phone first (820 px wide or less, or 500 px high or less)
- **Bottom bar**, always in thumb reach: Home, Day, Seating, Photos, More. A planner or venue (member) has no Photos, so theirs is Home, Day, Seating, Suppliers, More. More opens the existing `Sheet` with every other section, Settings and Sign out. The bar respects the iPhone's bottom safe area; toasts sit above it; its z-index is below the sheets, and it is hidden while a sheet or the photo viewer is open. Its taps have no card to return focus to, so Back lands on the names.
- **Top line:** the logo, and the plan tag ("Free plan", "Full wedding", …) or, for members, "All weddings".
- **Home:** countdown and date, names, couple, "Make them you", then what needs them, the steps, and the cards. Cards lose their fixed 240 px height on phones.
- **Other sections:** today's screen on one light panel, so its dark text stays readable.

Wide screens get the sample's left menu (logo, Home, the sections, Settings, Sign out) instead of the bar and top line.

## Make them you
- A button under the couple. Phone: a bottom sheet about 284 px high that never scrolls up and down; the couple stays fully visible above it, larger than on Home, and changes with each tap. Sideways phones and wide screens: the same controls in a card on the right, the couple to the left of it.
- Height budget, with 44 px targets: header with "Start again" and "Done" 44, partners 44, tabs 44, choices 84, gaps and padding about 60, so about 284 px plus the safe area. There is no separate Close button. The top line and bar are hidden while picking; sizes use `dvh`.
- Tapping the couple sets off a firework as on Home; it does not close the picker.
- In the sheet: the two partners (their names when the couple's names split into two, else "Partner 1" / "Partner 2"), then four tabs (Outfit, Skin, Hair, Hair colour), then one row of choices for the open tab. Hair and outfit choices are small drawings in the chosen skin and hair colour, with a label; a row too long for the phone swipes sideways. Same choices as the sample: 3 outfits, 7 skin tones, 8 hair styles, 7 hair colours, any outfit and hair for either partner.
- **Saved with the wedding**, when the picker closes by any route (Done, Escape, tap outside, back, leaving the page; the request uses `keepalive`), and only if something changed. One save at a time, then the latest. While a look is unsaved or being saved, the screen's version wins over anything the server returns. New nullable column `events.cast_json` (migration 0031); `PATCH /api/event` takes `cast`, returned as `cast` by `GET /api/event`. The server accepts exactly two partners with known values and rejects anything else with 400; nothing stored means the default couple. Partner 2's default hair becomes `#17110f`, because the sample's `#1d1514` is not one of the seven choices. When a wedding is deleted, the wipe in `cron.ts` clears the column too. Members can't change it (the existing 403), and see the couple's choice. A failed save says so, keeps the look on screen, and tries again at the next close.
- House plans (`is_template`) have no couple: no 3D and no picker.

## How
- `src/app/night.css`, every rule under `html.dn` inside `@media screen`: public pages, guest and supplier pages and all printing stay as they are. `Dashboard` puts `dn` on `<html>` while mounted. Mostly the existing variables get new values; the table card preview (`.tcard`) gets the old values back, because it shows what will be printed. The class is set before first paint; loading and error screens are dark too. The light panel must never have a transform, filter, opacity, isolation or hidden overflow, because sheets and sticky bars live inside it.
- 3D: `build3('founders')` from `src/home/load3d.js`, as in the sample, loaded after the first render. One canvas for the page's lifetime, moved back in when Home opens again. The loader is one shared promise, so a double mount reuses it; after lost graphics memory the still picture stays until the next page load. `recast` frees the characters it replaces. It draws only while on screen and the tab is visible; phones at 1.5x at most.
- `src/app/Couple3D.tsx` holds the hero, the couple and the picker. The menu goes in `src/app/Menu.tsx`. `Sheet` is reused for More and the picker. More adds no history entry and closes on back and when a section opens. The picker adds one of its own, so a phone's back swipe closes it and stays on Home. One media query decides phone or wide layout for the menu and the picker. Sign out keeps its "Have your code?" step, inside More on phones.
- Unchanged: the hash addresses, one-swipe-back-to-Home history, focus handling, checkout return, all payment states, every API other than `cast`.

## Edge cases
- Names: 1 to 80 characters, one name, no "&", very long words, any script. Never cut, never wider than the screen.
- No WebGL, 3D fails to load, or graphics memory taken back: the still picture, and no "Make them you" (nothing would change on screen).
- Reduced motion: a still pose; picks still show.
- Signed-out session, unpaid, open, expired, frozen, deletion scheduled, payment being confirmed: same content as today.
- 320 px wide to desktop, and 844x390.

## Acceptance criteria
1. At 320x568, 375x667, 390x844, 844x390, 820x1180, 1024x768 and 1440x900: Home and every section have no sideways page scroll, nothing hidden behind the bar at the end of the page, and menu and picker targets of at least 44 px.
2. Every section is reachable from the menu, and the open one is marked. Back from any section goes to Home; a reload on a section stays there; back again leaves the dashboard. More closes on choose, Escape and tap outside.
3. Picker on a phone: couple and all controls visible together without vertical scroll at 375x667 and up; at 320x568 and 844x390 the controls still all fit. Each pick changes the couple. After reload, and in a second browser, the same look.
4. Server: valid `cast` saved and returned; wrong length, unknown value, `{}`, `[]`, `null` → 400 and nothing changed; member → 403. (Vitest.)
5. Members: no Photos, Replay, Budget, Settings, Sign out or picker. House plan: no couple.
6. WebGL off and reduced motion: every screen usable, no page errors.
7. Printing table cards gives the same output as before; `/`, `/sample-dashboard`, guest and supplier pages unchanged.
8. No orange, peach or yellow background, border or underline on the dashboard (the logo is exempt, and so are the 3D scene's lights).
9. Typecheck, all tests and build pass.

## Not in this change
New layouts inside the sections (steps 2 to 5); the couple's characters on the guest page, seating or invitations; voice notes as their own section; a Claude section (it stays in Settings).
