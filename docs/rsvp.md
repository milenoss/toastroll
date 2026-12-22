# RSVP invitations

Status: draft 22 Dec 2026, independently reviewed the same day (16 findings, resolved below; where a line above and the review section differ, the review section wins). Built from the prototype Milen approved on 19 Dec ("prototype is good"), in `~/personal/toastroll-home-prototype/rsvp/`. Milen's decisions (22 Dec): every guest party gets **its own link**, shared by the couple over WhatsApp or text, **and Toast Roll can email it**. The feature is **free on every wedding**, including unpaid ones. A **yes puts the guest in the seating planner**, with their food needs.

## Outcome
A couple sends every guest a personal invitation from the dashboard. The guest opens their link and sees the 3D invitation from the prototype: the envelope opens, the day plays out, and the reply form comes last. They answer for everyone in their party. The couple sees who's coming, chases the rest, gets the food needs for the caterer, and finds every "yes" already waiting in the seating planner.

## Words
- **Party**: the people one invitation goes to, for example "Rosa & Theo". A party has one link. It's 1 to 8 names, plus a plus-one if the couple allows it.
- **Person**: one name in a party. Each person answers yes or no on their own.

## Guest side: `/i/:token`
- This is the prototype's `invite.html`, with real data. The envelope shows the party's names, the seal opens, the card unfolds, the couple appears, then day turns to night: ceremony, dinner, dancing, with their names on the chairs. The reply form comes last. "Reply now" skips straight to the form.
- **The form:** yes or no for each person. If the couple asks (on by default), each "yes" gives their food needs: vegetarian, vegan, halal, allergies (free text, up to 80 characters). There is no dinner choice: couples plan the menu with their caterer, and only need to know who eats what. If the plus-one is allowed: a toggle and a name. Optional song (up to 80 characters) and note to the couple (up to 500).
- **After a yes:** their 3D characters join the couple on the dance floor (prototype behaviour), with a line like "See you on 19 June". After a no: a kind line, and the couple still sees the note.
- **Changing the reply:** the same link shows the saved answers, and the guest can change them until the reply-by date. After that the form is read-only: "Replies closed on 1 May. Message Tim & Kylie if something changed." Couples can reopen one party's reply from the dashboard.
- Reduced motion, no WebGL and old phones get the flat card and form, which the prototype already does. The page has to work in the browsers that WhatsApp and Instagram open links in.
- `noindex`, no analytics or pixel, and a short "How Toast Roll uses your reply" line linked to the privacy page.

## Couple side: the "Invitations" dashboard tab
- It goes in the menu after Guest page. It's for the couple only: members (coordinators) don't see it, because it holds guests' email addresses.
- **Stage:** everyone who said yes stands with the couple in 3D (the prototype's `couple.js`). Same `Stage` rules as the rest of the dashboard: tap labels are real buttons, and the page works without 3D.
- **Heading:** "18 coming · 4 can't · 9 waiting", plus the buttons **Add guests** and **Send**.
- **Guest list,** filtered by All, Not sent, Waiting (sent or opened), Coming, and Can't come. Each row shows the names, and status. Tapping a row opens a sheet with the full reply, Edit (names, email, plus-one allowed), Copy link, Share, Email, Remind, Reopen reply, and Delete.
- **Adding guests:** paste one party per line ("Rosa & Theo", "Sam +1", "Ada, Ben & Chloe <ada@x.com>"), add parties one at a time, or **Add from seating**, which brings in seating guests that aren't in a party yet, one party each.
- **Sending:**
  - Share: the phone's share sheet, or WhatsApp (`wa.me`) and text (`sms:`) links on a computer. The message comes ready to send: "Tim & Kylie would love you at their wedding. Your invitation: <link>". Sharing marks the party as sent, and the couple can undo that.
  - Email: Toast Roll sends it from `MAIL_FROM`, with the couple's email as reply-to. The subject is "Tim & Kylie's wedding: your invitation" and the button says "Open your invitation". "Email everyone not sent" sends to every party with an email and no send yet, after a confirm that shows the count.
  - Remind: the same channels, with the line "Tim & Kylie still need your reply by 1 May". Email reminders are limited to 2 per party, at least 3 days apart.
- **For the caterer:** how many are coming and how many have food needs, the food-needs list with names, and the song list. Download as CSV, and print.
- **The invitation itself (sheet):** the line, a message, the reply-by date (default 8 weeks before the wedding, never after it), the 4 envelope colours, which questions to ask (food needs, song). Names, date, venue and time come from the wedding details. **Preview** opens one party's real page the way supplier preview does (`?preview=1` with the admin code): no reply can be saved, and it isn't counted as opened.
- **Status:** Not sent, Sent (with date and channel), Opened, Replied. Opened is set by the page's own API call, never by the HTML, so WhatsApp and iMessage link previews don't count. The couple's preview never counts either.

## Seating: a yes goes into the planner
- When a reply is saved, every person who said yes, plus a named plus-one, appears in the seating plan as a guest without a chair. The guest's note is their food needs ("Vegetarian, no nuts"). The invite keeps track of which seating guest each person became.
- **Changing to no:** if that seating guest has no chair, they're removed. If they're already at a table, they stay, and the dashboard shows "Omar can't come any more, but he's still at Table 3", with a button to take him off. Nothing the couple placed moves without them.
- **Name or food change:** the seating guest's name and note update, but only if they still match what the RSVP last wrote. If the couple has edited them, the couple's version wins.
- **Matching guests already in the plan:** a guest added by "Add from seating" is linked to their seating entry from the start, so a yes never creates a duplicate. For anyone else, a yes creates a new seating guest, with no name matching.
- **How it's saved:** the server updates `seating_json` with the same compare-and-swap it uses for `PUT /api/event/seating` (it retries up to 3 times), and keeps `seating_prev` as it does now. The planner already shows the newest plan when there's a conflict, so a couple who is editing seating while a reply arrives gets a fresh plan, not lost work.
- The seating plan's 256 KB limit still applies, and notes stay within 80 characters (longer food needs are cut with "…"; the full text is kept in the reply). If a reply would go over them, the reply is still saved, and the dashboard shows "Seating is full. Add Rosa by hand."

## Data
Migration `0033_invites.sql` (also `events.email_verified_at`, `invite_optouts`, `invites.email_status`):
- `invites`: `id`, `event_id`, `token` (unique, stored as it is, like supplier tokens, so the couple can copy the link again), `names_json`, `plus_allowed`, `email`, `status`, `sent_at`, `sent_via`, `opened_at`, `replied_at`, `reopened_at`, `reply_json` (people with yes and diet; plus-one; song; note), `seat_json` (person → seating guest id, and the name/note the RSVP last wrote), `reminders`, `last_reminded_at`, `created_at`. Indexed on `event_id`.
- `events.invite_json`: line, message, reply-by date, colour, questions.
- Limits: 300 parties per wedding, 8 names per party. Tokens are 22 characters from `randId`.
- When a wedding is deleted, its invites are deleted with it, the same way as everything else.

## API
- Couple, admin only: `GET/PUT /api/event/invite` (settings); `GET/POST /api/event/invites`, `PATCH/DELETE /api/event/invites/:id`, `POST /api/event/invites/:id/sent|email|remind|reopen`; `POST /api/event/invites/email-all`; `GET /api/event/invites.csv`.
- Guest: `GET /api/i/:token` returns only that party's names, the wedding's public details, the settings and their own saved reply, nothing about other guests. `POST /api/i/:token/reply` takes the whole reply. Both are rate-limited per address and per token, like `/api/s/:token`.
- Unknown or deleted token: 404 with "This invitation isn't active. Ask the couple for a new link."

## Email: free, so it has to be safe from abuse
- A couple can email invites only after confirming their email address. The app doesn't do this today, so this change adds `events.email_verified_at`, set by a one-time confirm link (built like `recovery_tokens`). Changing the email clears it.
- Caps per wedding: 300 invitation emails in total, 100 a day, plus reminders as above. Over the cap, the couple sees: "You've sent today's 100 emails. The rest go tomorrow, or share the links yourself."
- Every email names the couple as the sender of the invitation and links to a "Stop emails about this wedding" page. Once a guest stops them, that address gets no more mail for that wedding, and the dashboard says so.
- The couple's line and message go out as plain text, and any link in them is removed. There's no word blocklist. A Resend webhook (`POST /api/resend/webhook`, signature checked) marks bounced addresses on their row. A complaint, or more than 10% bounces after 20 sends, pauses that wedding's email and emails the operator.
- Email failures show on the row ("Email didn't send. Share the link instead"), so they're never silent.

## Guest page and connector
- When the couple has any invites, the guest page's RSVP section says "Reply with the personal link in your invitation" instead of showing the custom RSVP link. With no invites, the custom link works as it does now.
- The Claude connector gets one read-only tool, `get_rsvps` (counts, food needs, no emails). It can't send, edit or delete. MCP tools aren't otherwise in scope.

## Edge cases
- Wedding date or venue changes after sending: guests see the new details the next time they open the link. No email goes out automatically, and the couple can send a reminder.
- Wedding date has passed: the form is closed, and links still show the saved reply.
- The same email in two parties: allowed, with a warning on add.
- A party is deleted after replying: its seating guests stay, and the couple sees a confirm that says so.
- Two people in one party reply at once: each save carries the version it read. The second save is refused with "Someone else in your party just replied. Here's what they said", and the form reloads.
- Names with emoji and right-to-left text: escaped everywhere, and the 3D name labels fall back to plain HTML labels.
- Frozen or deleted-requested wedding: links show "This invitation isn't active", and no emails go out.

## Build order (one branch, each step committed)
1. Migration, API, seating write and its tests.
2. Guest page `/i/:token` from the prototype, with lazy-loaded 3D.
3. Dashboard tab: list, add, share, settings and preview.
4. Email: confirm, send, remind, caps, stop link.
5. Caterer view and CSV, guest page switch, connector tool.

## Acceptance criteria
1. Manual QA with a stopwatch on iPhone Safari: add 30 parties by pasting, preview the invitation, and share one link on WhatsApp in under 2 minutes.
2. Opening a guest link shows only that party's names and reply. Another party's token, or a guessed one, shows nothing.
3. A yes for 2 people adds 2 unseated seating guests, with their food needs as the note. Changing one to no removes them if they're unseated, or warns if they're seated.
4. A couple editing the seating plan while a reply arrives loses nothing, and seating stays within its limits.
5. Email invites send only from a confirmed couple email, stop at 100 a day and 300 in total, carry a working stop link, and show failures on the row.
6. After the reply-by date the form is closed, and Reopen lets one party reply again.
7. The caterer counts, food-needs list and CSV match the replies.
8. Phone (iPhone Safari and the WhatsApp in-app browser), tablet and desktop work, as do reduced motion and no WebGL. Every action works without 3D.
9. Members can't see the tab or call its API (403).
10. Unpaid weddings get all of it.
11. With a screen reader, a keyboard, 200% text and reduced motion, the reply form can be filled in. Focus moves to the form after the envelope opens, targets are at least 44 px, and contrast passes AA.
12. `npm test` passes, with new tests for the seating sync, token isolation, the caps and the closed form.

## Not in this change
Languages other than English (v1 is English only, for both the page and the emails); paper invitations; collecting gifts or the honeymoon fund; reply by text message; several events (welcome dinner, brunch) with separate RSVPs; guests choosing seats; translation beyond the existing languages.

## Review findings and how they are resolved
1. **No email confirmation exists** (api.ts:143-152, 232-243). Added `email_verified_at` and the confirm link, cleared when the email changes. Invite email returns 403 `email_unverified` until it's set. Supplier emails have the same gap today, but they're capped at 150 a day. They're left as they are, and noted for later.
2. **No bounce handling, and `sendEmail` can't set headers.** Added the Resend webhook and the pause rule above. `sendEmail` gets a `headers` option, and invite emails carry `List-Unsubscribe` and `List-Unsubscribe-Post` (one click).
3. **Stop emails needs a home.** `invite_optouts(event_id, email_hash)`. The link opens a page with one "Stop emails" button (a POST), and one-click unsubscribe posts straight to it. It covers that address in every party of the wedding. The row shows "Stopped emails", and Share still works.
4. **There's no 300-guest cap, and notes are capped at 80 characters** (seating.ts:44-45, api.ts:248). "300" is dropped, and the note is cut to fit as above.
5. **Seating write.**
   - RSVP writes compare-and-swap `seating_json` and leave `seating_prev` alone, so the assistant's undo point survives.
   - "Still matches" means exactly the same name and note.
   - If the couple deletes a linked seating guest, the link is dropped. A later change only re-adds them if the person is still a yes, and the dashboard says so.
   - A test covers a planner save with `if-match` racing a reply.
6. **Routing and CSP.** Add `/i/*` to `run_worker_first` in both wrangler files, and add noindex, `Referrer-Policy` and the token scrub in the logs, as for `/s/*`. The 3D comes bundled from `src/home/three`, with no inline script. Prerender skips `/i/`.
7. **Rate limits.**
   - GET: 600 an hour per address and token after a token is found, as `/api/s/:token` does.
   - Reply: 30 an hour per token, with Turnstile held back as a switch.
   - Preview reuses `isCouple`.
   - Opened is set from the API, skipping bots.
8. **Deletion, freeze, retention.**
   - `DELETE FROM invites` and `invite_optouts` are added to the purge in cron.ts.
   - Deleted and delete-requested weddings: links are inactive.
   - Frozen weddings (a payment dispute): guests can still see their reply read-only, and no emails go out.
   - 90 days after the wedding, emails and replies are removed, and counts are kept.
9. **Privacy.**
   - `/privacy` gets a guests section.
   - The form says why it's asking and who sees the answers.
   - Food needs are optional, with "No medical details needed".
   - The guest has "Delete my reply" on their page.
10. **Roles.** The invite routes use `admin()`, so member headers get 403 (tested). The coordinator's seating view shows "from RSVP" on those guests, without revealing anything else.
11. **Dates.** Reply-by closes at 23:59 in the wedding's time zone (`ev.tz`). "Date has passed" uses the same rule. Dates are written in English.
12. **Languages.** v1 is English only, as stated in Not in this change.
13. **Accessibility.** New acceptance criterion 11.
14. **Contradictions.**
   - The email caps are the price of "free".
   - The blocklist is replaced by plain text with links removed.
   - Criterion 1 is a stopwatch QA step.
   - Concurrent replies use a version check.
   - `get_rsvps` is a `read` tool with scope `wedding:read`, its output never contains emails, and it's added to the connector docs page.
15. **Account-wide cap.** A global limit of 2,000 invite emails a day across all weddings, through `hourly(env, key, max, 86400)` like dayapi.ts:148. Past it: "Email is busy today. Share the links, or try tomorrow."
16. **Limits match.** 300 parties of up to 8 names. If seating would go over 256 KB, the reply still saves, and the dashboard shows "Seating is full. Add Rosa by hand."

## Built (22 Dec 2026), and what differs
- Built on branch `rsvp-invitations` as specified, with these small differences:
  - Dinner choice was removed on 22 Dec 2026 (Milen's decision): guests give food needs only.
  - The caterer view has CSV download but no print button.
  - Coordinators' seating view doesn't mark guests as "from RSVP".
  - A guest's "Change my look" isn't saved between visits.
  - The couple's 3D stage shows homepage figures, not each guest's own look.
- Before deploying:
  - Set the `RESEND_WEBHOOK_SECRET` secret, and add a Resend webhook for `email.bounced` and `email.complained` to `https://toastroll.com/api/resend/webhook`.
  - Keep `/i/*` in `run_worker_first` in the local `wrangler.jsonc` (it is git-ignored).
