# Sample dashboard: Invitations tab gets the 3D couple

Status: reviewed (findings below, all resolved); approved by Milen ("yes do it").

## Why

The homepage ("see the invitations") and `/free-wedding-rsvp` ("See it in the sample dashboard") both send people to `/sample-dashboard#invites`. Day plan, Seating and Voice notes there have a 3D scene. Invitations has only a table and a phone mock-up, so it looks unfinished next to them (Milen: "it doesn't show our 3D characters"). On phones the Remind buttons drop to their own line, under "Not yet".

## What the visitor gets

1. **A 3D stage above the table**, the same size and frame as the Day plan stage: the 3D bride and groom on their dance floor, with **one 3D guest for each person who said yes** (5 in the sample). It's the same scene that real guests see on their invitation page (`src/invite/scene.js`), so the sample shows what the couple's guests will see.
2. **Answering in the phone mock-up plays out on the stage.** The mock-up asks the first household that hasn't answered: The Okafors (4 people), then Aunt Mei (1). If the visitor taps "Yes, we'll be there", the envelope, addressed to that household, flies off, the fireworks go up, and that household's people walk onto the dance floor. "Sorry, we can't come" sends the envelope with no fireworks and no new guests. The counts and the table update as they do today.
3. **A Remind tap** changes the chip to "Reminded", as it does today. The stage doesn't change.
4. **The usual stage controls:** "Hide 3D" / "Show the 3D view" (the setting all tabs share), and the "Setting the scene…" text while it loads.

## Phone layout fix

At the phone breakpoint (820 px and under), `.tbl tr` is a two-column grid, so the Remind cell (a third `td`) wraps to its own line. For the invitations table only, use three columns: the name cell takes `1fr`, then the chip, then the Remind button, all on one line. At 320 px a "Not yet" chip and a Remind button must fit beside a name, and long names wrap inside their own cell.

## Rules and edge cases

- **Nothing is saved.** This is the sample: no network calls and no database writes, the same as today. The real RSVP already stores its data in D1 (tables `invites` and `invite_optouts`, migration `0033`), and this change doesn't touch it.
- **Reduced motion** (`prefers-reduced-motion`): the scene draws still. People appear without walking, and there's no envelope flight and no fireworks. The scene already supports this through `still`.
- **No WebGL, or the scene fails to load:** the stage hides itself and the table and phone mock-up work as they do today (the existing `lost` path).
- **3D turned off by the visitor:** "Show the 3D view" button, same as on other tabs.
- **Everyone has answered:** the phone mock-up already says "Everyone has answered." The stage keeps the guests who said yes.
- **More guests than front-row places:** the scene already puts extra guests on a raised back row. The sample tops out at 5 + 4 + 1 = 10 people.
- **Leaving the tab and coming back** rebuilds the stage from the current sample answers, so any yes the visitor gave is still on the dance floor.
- **Loading cost:** the invite scene loads only when the Invitations tab opens (dynamic import), so Home, Day and Seating load nothing new. three.js is already on the page.
- **Leaving the tab** stops drawing, like the other stages, so no frames are drawn for a scene that isn't showing.

## Integration (how it plugs into the sample dashboard)

- **Loader.** `make3('invites')` builds a canvas and does `import('../invite/scene.js')`, then `stage(canvas, { still: calm, wedding: SAMPLE_W, to: 'Tim & Kylie', look: 'dusk', mail: true })`. It does not go through `build3`, which loads the other scene file. `SAMPLE_W` is the sample wedding: Tim and Kylie, the sample's date (`WED`), "Villa in the hills, Tuscany", stamp day and year from `WED`.
- **Adapter.** The dashboard's loop and `mount()` expect `draw(dt, now)`, `size`, `pick`, `turn` and `focus`. The invite scene gets a small wrapper:
  - `draw` calls `o.draw(now, STATE)` with `STATE = { crowd: true, couple: 1, mail: false, night: 0.6 }`. `crowd` frames the couple and every guest whatever the box shape. `mail: false` hides the envelope until `send()` shows it.
  - `size` is passed through.
  - `pick` returns -1, and `turn` and `focus` do nothing.
  - No labels.
- **`mount()`** maps the kind to its canvas: room, worlds or invites. Everything else in `mount()` stays the same.
- **Guests.** `guests()` gets one entry per person who said yes, with the stable key `household index + person index` and `lookFor(name)`. Unnamed people (the "4 guests" of The Okafors) are named `The Okafors 1…4`, so each gets its own steady look.
- **Answering.** `DO.rsvp` already calls `show(1)`, which keeps the same canvas and scene. After that it calls `paper(...)` to address the envelope to the household, then `send(yes)`, then updates `guests()`. Remind calls `show(1)` only, so the stage doesn't change.
- **Coming back to the tab** reuses the cached scene. `guests()` gets the same keys, so nobody walks in again.
- **Lost context.** A `webglcontextlost` listener on the canvas adds `invites` to `lost` and calls `show()`. The stage then hides like the others, and the "Show the 3D view" button is hidden.
- **Cost.** This is at most a third WebGL canvas, only after Invitations is opened. Pixel ratio is capped by the existing `dpr(1.6)`. The scene already uses 1024 shadows under 900 px.
- **While it loads** the stage shows the usual "Setting the scene…".

## Review findings and how they were resolved

1. The loop and `mount()` can't drive scene.js directly: resolved by the Integration adapter and loader above.
2. Camera state was unspecified: `STATE` is fixed above. AC1 now checks framing at both sizes.
3. The envelope needed wedding fields and had to be hidden before an answer: `SAMPLE_W`, `mail: false` and `paper()` are set above. AC2 checks the flight isn't clipped.
4. The numbers were wrong: corrected in the ACs.
5. Rebuilding on `show(1)`: the scene is kept and the keys are stable (Integration).
6. WebGL context limits: handled under Lost context and Cost.
7. The phone layout was under-specified: the three-column rule above, checked at 320 px.
8. Loading only on Invitations: a new `setups.invites` plus dynamic import.
9. Reduced motion: on a yes the guests just appear, with no envelope flight or fireworks.
10. No modulepreload: added to AC7.
11. The tests were not named: listed in AC8.

## Not in scope

- No change to the real couple's Invitations screen in the app, or to the real guest page.
- No new 3D models. Guest looks come from the existing `lookFor(name)`.
- No envelope on the stage before an answer. It appears only when the visitor sends one.

## Acceptance criteria

1. At 1280×900 and 390×844, `/sample-dashboard#invites` shows the couple and 5 guests (Nonna Rosa; Sam and Priya; Lena and Tom) fully inside the stage within a few seconds. Each figure is at least 60 px tall, there are no script errors, and the page doesn't scroll sideways.
2. Tapping "Yes" for The Okafors plays the envelope, which stays inside the stage, and the fireworks. Then 4 more guests walk on (9 guests and the couple). "Coming" goes from 5 to 9 and "Not answered yet" from 5 to 1. Then "Yes" for Aunt Mei gives 10 guests, "Coming" 10, and the mock-up says "Everyone has answered."
3. From the start, tapping "No" for The Okafors plays the envelope only. There are still 5 guests on stage, and "Can't come" goes from 2 to 6.
4. With reduced motion (emulated), the stage draws the same people. A yes adds the guests with no envelope flight or fireworks.
5. "Hide 3D" removes the stage and "Show the 3D view" brings it back. The choice holds on the Day plan tab too.
6. At 390 px and 320 px, every Remind button is on the same line as its chip.
7. Home, Day plan, Seating and Voice look and behave as before. Before Invitations opens, nothing loads `scene.js`, and the build adds no `<link rel=modulepreload>` for it to `dash.html`.
8. `npm test` passes, including `test/sample-dashboard.test.tsx` and `test/dash-logic.test.ts`, and `scripts/check-dash.mjs` passes. Manual screenshots at 1280 and 390 for ACs 1 to 6.

## Built (2026-12-22)

- `src/dash/app.js`: `make3('invites')` loads `src/invite/scene.js` and wraps it in an adapter. Also `SW`, `who3`, `people3`, `setups.invites`, and `stage('invites')` on the tab. `DO.rsvp` addresses the envelope and sends it.
- `src/dash/style.css`: on phones `.tbl.inv` uses three columns, so Remind stays beside its chip.
- **Checked:** Chrome with the GPU on, at 1280×900, 390×844 and 320×568, against AC1–7.
  - The scene starts with the couple and 5 guests, all in frame.
  - Yes for The Okafors: the envelope stays inside the stage, then 9 guests. Coming 5→9 and Not answered 5→1. Then Aunt Mei: 10 guests, and "Everyone has answered."
  - No: 5 guests stay and Can't come goes 2→6.
  - Reduced motion: no envelope or fireworks.
  - Hide 3D also hides the Day plan stage, and Show brings it back.
  - Remind is on the same line as its chip at 320 px.
  - `scene.js` isn't requested before Invitations opens, and there's no modulepreload for it.
  - No script errors and no sideways scroll.
  - `npm test`: 692 pass (`org.test.ts` has an old timing flake that passes when rerun).
  - `scripts/check-dash.mjs`: ALL PASS.
- **Not checked:** a real iPhone (three WebGL canvases on iOS Safari) and an actual lost WebGL context.
