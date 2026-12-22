# Phase 3: pages close to Google's first page

Status: approved by Milen 22 Dec 2026 ("yes"), built on branch `seo-phase3`. Data: Search Console, 22 Sep to 21 Dec 2026 (impressions, average position).

## What the data says
- Every quiet page is indexed (URL inspection, 22 Dec). The only exception is `/free-wedding-rsvp`, which is new and unknown to Google. The problem is ranking, not indexing.
- Groom speech guide: "groom speech writer" is at position 7 (4 impressions). The main terms are at 75 to 90: "groom speech" 66, "groom speech template" 33.
- Hashtag tool: about 450 impressions at positions 83 to 91. "wedding hashtag sign" has 51 impressions, and the page says nothing about signs. "best wedding hashtag generator" is at 10.
- iCloud guide: "how many people can be in one shared album" is at 6.3 (17 impressions), and "is there a limit on shared albums" at 4.0.
- Wedding photo QR page: "wedding photo qr code for guests" is at 16, and "qr code for wedding" at 24.
- Joy and The Knot comparisons: almost no impressions ("the knot alternative": 3 at 87). There's nothing to tune, so they stay as they are.

## 1. Speech writer on the four speech guides
Shared layout (`SpeechGuide` in `src/app/pages.tsx`), so all four guides get it.
- **What:** the "Fill-in template" section becomes a writer. There's one labelled text box for each different blank, such as "[partner's name]" or "[a story about you two]". The finished speech shows below and updates as you type. Every place a blank appears gets the same answer. Blanks you haven't filled stay as `[...]`, highlighted as now.
- **Buttons and count:** Copy (as plain text), Print (only the speech), and "Clear". A live count shows words and about how long it takes to say, at 130 words a minute.
- **Saving:** in this browser only (localStorage, one key per guide), so a refresh doesn't lose the work. Nothing is sent to the server. A line says so.
- **Without JavaScript, and for search engines:** the page shows the same template text as today. The writer replaces it only after the page loads, so the text that is indexed doesn't change.
- **Headings:**
  - Groom page: "Groom speech writer: fill in the blanks".
  - Other guides: "Speech writer: fill in the blanks".
  - Groom title: "Groom Speech Writer & Template: Who to Thank · Toast Roll" (57 characters).
  - Groom description: rewritten to mention the writer, kept at 150 to 155 characters as the SEO tests require.
- **Limits:**
  - Each box takes at most 300 characters.
  - Story blanks (the label contains "story" or "memory") get a 3-line box; the rest get a 1-line box.
  - Inputs are labelled.
  - Works by keyboard.
  - No sideways scroll at 390 px.
- **Edge cases:**
  - Brackets typed by the user are shown as text, never treated as a blank.
  - A blank that appears in several lines gets one box.
  - Clear asks nothing, but Undo shows for 5 seconds (the toast pattern the app already uses).

## 2. Hashtag signs on the hashtag tool
- **New section "Wedding hashtag signs":** what to write on one (three wording examples), where to put signs (entrance, bar, each table), what size (A5 on tables, A4 or larger at the entrance and bar), and printing tips (capitalise each word, use a font where I and l look different).
- **Printing a sign:** after copying a hashtag, a "Print a sign" button appears next to the Instagram check. It prints one A5 page with "Share your photos", the hashtag in large type, and the couple's names. It's black on white so any printer handles it. It uses a print-only block and `window.print()`, with no new library.
- **New FAQ:** "What should a wedding hashtag sign say?". The SEO test needs at least 3 FAQs, and there are more already.
- **Description:** rewritten to mention signs, still 150 to 155 characters. The title stays as it is; it already matches "generator" and "creator".
- **New link:** one sentence pointing to `/wedding-photo-qr-code`, saying that a hashtag finds public posts but a QR album also gets the photos guests never post.

## 3. iCloud guide: answer the question as it's searched
- **New first heading:** "How many people can be in one iCloud shared album?", answered in the first sentence: 100 subscribers. It also gives the other limits Apple lists, which the page already has: 200 invites a day, and 5,000 items in legacy albums. No new facts, and the source line stays.
- **New FAQ:** "Is there a limit on iCloud shared albums?", if it's not already there.

## 4. Wedding photo QR page: links in
- Links with the anchor text "wedding photo QR code for guests" go from the hashtag page (section 2), the iCloud guide, and the QR generators blog post. These replace generic link text.

## Not doing
- Joy and The Knot pages: no search demand shows up, so changing their titles could only hurt.
- Baby shower and hen party hashtags: no search data, and they're a different audience.
- Recrawl: there's no API for a normal site. Milen clicks "Request indexing" in Search Console for `/free-wedding-rsvp` and the four changed pages after deploy.

## Acceptance criteria
1. On all four speech guides, typing in a box fills every place that blank appears. Copy gives plain text with no `[` for filled blanks. A refresh keeps the answers. Clear empties them, and Undo restores them.
2. With JavaScript off, the speech guides show the same template text as before.
3. The hashtag page has the signs section and the new FAQ. "Print a sign" appears only after an idea is copied, and its print preview shows one A5 page with the hashtag.
4. The iCloud page's first heading answers the 100-person question.
5. The QR page gets links from the hashtag page, the iCloud guide and the QR blog post.
6. All SEO tests pass (description length, FAQ count, word count, links in). The full crawl shows 0 problems, and the link check shows 0 broken links.
7. Phone (390) and desktop (1280) screenshots of each changed page show no overflow and readable contrast.

## Review (22 Dec 2026), resolved
An independent review found no blockers and 5 should-fix points. Where this section and the text above differ, this section wins.

1. **Lengths:** the groom title is 57 characters (the limit is 60). Each new description is checked against 150 to 155 characters by `test/seo.test.ts`. The speech guides keep their word targets (1,500 or more).
2. **Search engines see the same text:** the app uses `createRoot`, not hydration, so the prerendered HTML is simply replaced. The writer renders `s.template` exactly as today during prerender and on first render. It switches to the live writer only after it mounts, and reads localStorage only then, never in Node. **Check:** the prerendered groom HTML still contains every template line.
3. **Blank rules:**
   - Blanks match without regard to case. "[partner's name]" and "[Partner's name]" share one box, labelled as first seen. If the blank starts with a capital, the answer's first letter is capitalised.
   - Brackets that are instructions are not boxes: the label ends in "." or starts with "Optional:" (two lines in total). They show as grey hints and are left out of Copy and Print.
   - Box size: 1 or 2 word labels get a 1-line box; longer labels get a 3-line box.
   - Template lines are keyed by index.
4. **Printing** follows the existing pattern (`styles.css` 258 to 262):
   - The speech and the sign are portalled to `<body>`, with new classes `print-speech` and `print-sign`.
   - Both classes are added to the hide lists. `body[data-print=speech|sign]` is set before `window.print()` and cleared after.
   - No global `@page` rule. The sign prints on the normal page size (A4 or Letter), with the hashtag large and centred. **Check:** the print preview shows one page for the sign and only the speech for the speech.
5. **iCloud:**
   - The facts stay word for word (100 subscribers, 200 invites a day, legacy albums hold 5,000 photos and videos).
   - The change renames the existing heading "2. Maximum 100 subscribers" to "How many people can be in one iCloud shared album?" and moves it first.
   - No new FAQ, because one already exists.
   - `updated` gets bumped.
6. **Hashtag sign:** uses the names already in the tool's form. If they're blank, the sign shows only "Share your photos" and the hashtag.
7. **Saving:** the key is `toastroll.speech.<page slug>`, wrapped in try/catch (private browsing). Old answers whose label no longer exists are ignored.
8. **Undo:** reuses the existing `.toast.undo` toast.
9. **Section 4** is part of sections 2 and 3, plus one link in the QR blog post.
10. **More checks:**
    - Copy leaves no `[` for filled blanks, and keeps `[...]` for empty ones.
    - Every box has a label and can be reached by Tab.
    - The writer reads correctly on the light panel of the night design.
    - Print preview is checked for both prints.

**Note:** the speech writer is a bet. "Groom speech writer" has only 4 impressions, at position 7. It's the biggest piece of work here, but it's also the only feature that matches what these searchers want.

## Built (22 Dec 2026)
- Changes from the plan, found in QA:
  - **Merging blanks:** only names and pronouns ("name" or a "/" in the label) are expected to repeat. The groom template reused "[what they did]" and "[names]" for different people, so those labels are now specific ("what the ushers did", "bridesmaids' names"). A test stops any guide from reusing a label for two different people.
  - **Name boxes** are always one line.
  - **The printed sign:** the hashtag size comes from its length, at most 54 pt, so the longest idea (31 characters) still fits on one line, on A4 and Letter.
  - **Undo above the cookie bar:** toasts now sit above it (z-index 60). It used to cover Undo, which affected the seating planner too.
- **Checked:**
  - 692 tests pass.
  - The prerendered groom page still has all 9 template lines.
  - In Chrome at 390 and 1280: typing fills the speech, Copy leaves no brackets for filled blanks, a refresh keeps the answers, Clear then Undo works, Tab moves through labelled boxes, there's no sideways scroll, and there are no script errors.
  - Print previews: the speech prints alone; the sign is one page on A4 and on Letter.
  - The 9 changed or related pages pass the look check, and their 44 links return 200.
- **Not checked:** printing from a real phone, and Safari.
