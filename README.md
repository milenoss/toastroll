# Toast Roll

**The open-source run-of-show for weddings.** One timeline that the couple, their guests, every supplier and their AI assistant all plug into.

[![CI](https://github.com/milenoss/toastroll/actions/workflows/ci.yml/badge.svg)](https://github.com/milenoss/toastroll/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

[toastroll.com](https://toastroll.com) · [Sample dashboard](https://toastroll.com/sample-dashboard) · [What the DJ sees](https://toastroll.com/sample-dashboard#dj) · [Sample guest album](https://toastroll.com/sample-album) · [For planners and venues](https://toastroll.com/sample-venue)

![The couple's dashboard: budget, day plan, suppliers, guest photos, seating, music](.github/readme/dashboard.png)

## What it does

### When the day runs late, everyone knows

Tap **Running late** on a moment and pick +5, +10, +15, +30 or your own number. That moment and every later one move; fixed times like the fireworks stay put, and you are warned about any clash. Every supplier's phone page shows the new times within 30 seconds, suppliers with an email get one in their language, and one tap undoes it. Here the couple says it to Claude instead (an illustration from the sample dashboard, not a recorded chat):

![Claude shifts the plan by 20 minutes; the fireworks stay fixed and the DJ and photographer are told](.github/readme/running-late.png)

### A private page for every supplier, in their language

The DJ sees only the DJ's moments, music cues and instructions, with a Now and Next countdown in venue time. No app, no login, one link. Page labels come in English, Spanish, Italian, French, Portuguese, Greek, Thai or Hindi. Suppliers never see the budget, the guests, or other suppliers' pages and prices.

<img src=".github/readme/supplier-page.png" alt="The DJ's page in Italian: arrival, entrance song, first dance, fireworks" width="320">

### Guest photos without an app

A QR code on every table. Guests scan it and upload photos, videos and voice notes from the phone's browser into one album, at full quality. **Replay** then puts every photo under the moment it was taken in, using the plan as it really ran.

<img src=".github/readme/guest-album.png" alt="What a guest sees after scanning the table QR" width="320">

### Planning that is free

Budget in any currency (planned against actual, payment reminders, receipts), a seating chart, the day plan across several days, supplier list, music and must-take photo lists, weather and sunset for the venue with a plan B per outdoor moment.

### Your AI assistant can run it

A built-in [MCP](https://modelcontextprotocol.io) server lets Claude, Claude Code, Cursor or any MCP client read and edit the wedding: "what's left to pay?", "add the first dance at 10:30pm", "we're running 15 minutes late". Details below.

### For planners and venues

Every wedding under your own name and colours, with white label, house plans to start each wedding from, and one list of all your weddings.

![The planner and venue page: brand, house plan, invite couples, run the day](.github/readme/planners-venues.png)

## Hosted or run it yourself

**Hosted** at [toastroll.com](https://toastroll.com): planning is free, the guest album is $39 once, the Full wedding (supplier pages, running late, Replay, AI assistant) is $79 once, and planners and venues pay $119 or $249 a month. That pays for the project.

**Run it yourself**: it is the same code. You need a Cloudflare account (Workers, D1, R2); Stripe and Resend are optional. See [Develop](#develop).

## Architecture

One Cloudflare Worker serves the React app, the `/api/*` routes and a daily cron. D1 holds the data, R2 holds the media (browsers upload and download with presigned URLs; media never passes through the Worker), Stripe takes one-off payments, Resend sends email. No framework on the server: a small regex route table in `src/worker/api.ts`. Two things talk to a model, in opposite directions: the MCP connector lets a couple's own assistant call the handlers (their model, their bill), and the call-times agent is a tool loop the Worker itself runs against the Claude API when a couple presses one button (our model, our bill, capped).

```mermaid
flowchart LR
  subgraph Clients
    B[Browser<br/>React app: couple, guests, suppliers, venue screen]
    A[AI assistant<br/>Claude, Claude Code, Cursor<br/><i>MCP connector</i>]
  end
  subgraph Worker["Cloudflare Worker (one deploy)"]
    R["/api/* routes<br/>src/worker/api.ts, dayapi.ts, budgetapi.ts"]
    M["/mcp/&lt;token&gt;<br/>src/worker/mcp.ts<br/>JSON-RPC, stateless"]
    G["call-times agent<br/>src/worker/draft.ts<br/>tool loop: 8 turns, 12 tool calls, 150 s"]
    H["handler functions<br/>auth, plan gating, validation, SQL, undo"]
    C["cron 03:00<br/>reminders, deletions, digest"]
  end
  D1[(D1<br/>events, photos, moments,<br/>suppliers, budget, call_draft)]
  R2[(R2<br/>private media bucket)]
  S[Stripe]
  E[Resend email]
  AN[Claude API<br/>claude-opus-5-5]

  B -- "HTTPS, Bearer admin code" --> R
  B -. "presigned PUT/GET, never via Worker" .-> R2
  A -- "HTTPS, private link token" --> M
  R --> H
  R -- "POST /api/event/day/call-draft" --> G
  G -- "Messages API, our key<br/>trimmed plan: no phones, prices, emails" --> AN
  G -- "read tools: same handlers" --> H
  G -- "stores the draft; Apply writes call_times" --> D1
  M -- "same handlers, event pre-resolved" --> H
  H --> D1
  H -- "presign, list, delete" --> R2
  R -- "checkout session" --> S
  S -- "webhook" --> R
  H -- "send" --> E
  C --> D1
```

How a request is trusted:

| Who | Credential | Where it is checked |
|---|---|---|
| Couple or planner | 12-character admin code, `Authorization: Bearer` | `admin()` in `src/worker/api.ts`, HMAC against `events.admin_code_hash` |
| Guest | 8-character guest code in the URL | `guest()` in `src/worker/api.ts` |
| Supplier | 20-character token in `/s/<token>` | `src/worker/dayapi.ts` |
| Venue screen | 20-character token in `/show/<token>` | `src/worker/api.ts` |
| AI assistant | 24-character token in `/mcp/<token>`, stored hashed | `src/worker/mcp.ts`, then the same handlers as the couple |

Every write goes through the same handler, whichever client asked, so plan gating (`plan === 'full'`), validation messages, limits and undo exist once.

## Connect your AI assistant (MCP)

A Full-wedding couple creates a private link in Settings, `https://toastroll.com/mcp/<token>`, and pastes it into Claude, Claude Code, Cursor or any MCP client. The server is one file, `src/worker/mcp.ts`, with no SDK: stateless Streamable HTTP, one `POST` per JSON-RPC message, JSON responses only, protocol version `2025-06-18`. Seventeen tools read the wedding, day plan, budget, seating and Replay groups and write moments, running-late shifts, suppliers, budget lines and payments. Each tool builds a request to the existing `/api` handler with the event pre-resolved, so auth, plan gating, validation and undo exist once. Results never carry media URLs, codes, page tokens or email addresses.

```
claude mcp add --transport http toastroll https://toastroll.com/mcp/<token>
```

## Replay: the day, moment by moment

On the Full plan, **Replay** (Home card, `/admin#replay`) shows every guest photo, video and voice note under the day-plan moment it was taken in, using the plan as it stands (running-late shifts included). Nothing about a photo's moment is stored: `src/worker/replay.ts` computes it at read time from the photo's capture time and the live `moments`, so a shift or an edit re-sorts everything with no writes. The only stored choice is the couple's: **Move** pins an item to a moment and that wins.

Capture time comes from the guest's browser before upload (`src/app/exif.ts`): EXIF `DateTimeOriginal` and its offset for JPEGs, else the file's own time when it's clearly older than the pick, else nothing. The Worker resolves it in the venue time zone and distrusts anything taken after the upload or years from the wedding date; those go to **Unsorted**, never a wrong moment. Photos uploaded before Replay get **Sort existing photos**, which reads the first 128 KB of each original from R2 in the couple's browser (`r2-cors.json` allows `range`).

Guests on a Full wedding can also **leave a voice note** (60 s, `MediaRecorder`, `audio/mp4` or `audio/webm`, up to 5 MB) through the normal upload queue. Notes are for the couple only: kept out of the guest album, its count and the slideshow. **Download all** puts files into numbered folders per moment (`001 Getting ready/…`), named by capture time. The AI connector reads groups and per-group media with `get_replay` and `get_moment_media`, never media links.

**Sort photos by picture (AI)** is an opt-in Settings switch, off by default and hidden without `TYPESAFE_API_KEY`. After each upload is answered (`waitUntil`), `src/worker/jev.ts` sends the 560 px thumbnail to TypeSafe's Jev (`jev-1.14.0`, direct API, plain `fetch`, 10 s timeout, no retry inline) with two questions: is it an accidental shot (Noul), and, for photos without an EXIF time, which moment it shows (Choice, options shuffled per call, kept only when both `fits` and the choice's probability are ≥ 0.7). A guess only fills Unsorted; it never overrules a timestamp. Probable accidents (≥ 0.85) gather in their own group and nothing is hidden automatically. The daily cron retries up to 100 unjudged photos from the last 7 days. Guests are told on the upload page when it's on. One log line per call, never the image, moment names or key. Measured 21 Nov 2026 with a 560×315 test image: 274 ms, 944 input tokens (about $0.00004).

## Coordinator agent: draft call times

On the Full plan the Suppliers tab has a **Draft call times** button. The Worker runs a tool-use loop against Claude Opus 5.5 (`src/worker/draft.ts`, plain `fetch`, no SDK): three read-only tools (`get_day_plan`, trimmed to days, moments, suppliers with roles, tasks and rules; `get_weather`; `get_sun`) and one terminal tool, `propose_call_times`, whose strict-schema arguments are the draft. The loop stops at 8 turns, 12 tool calls or 150 seconds; a refusal, a cut-off or two prose answers fail the run with one sentence and nothing stored. The draft lands in `events.call_draft_json`; the couple sees a card with the proposed arrive and ready-by times, the old value struck through, one reason per row and a list of flags, unticks what they disagree with and presses **Apply**, which writes the ticked suppliers through the same `callTimes` helper as the form, in one batch. Nothing reaches `call_times` before Apply.

Cost sits with us, so it is fenced: Full plan only, 5 drafts an hour and 20 ever per wedding (failed runs count), a spend limit on the Anthropic console, and every run logs `{ draft_done, turns, tool_calls, input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens, cost_usd, ms }` so the numbers below are measured, not guessed. The plan text sent to the model never includes phones, prices, coordinates, emails, links or tokens (tested).

Measured 16 Nov 2026 on the local dev server, a test wedding with 10 moments over 3 days and 4 suppliers: 2 turns, 3 tool calls (all three reads in one parallel turn), 16.9 s, 2,398 input + 1,415 output tokens with the system prompt cached (1,820 written, 1,820 read), $0.047. First production run, 16 Nov 2026, a real wedding with 15 suppliers (one assigned to a moment): 2 turns, 3 tool calls, 24.1 s, 2,406 input + 2,487 output tokens (system prompt cached), $0.069. Log line: `{"draft_done":"…","ok":true,"input_tokens":2406,"output_tokens":2487,"cache_creation_input_tokens":1820,"cache_read_input_tokens":1820,"cost_usd":0.068828,"turns":2,"tool_calls":3,"ms":24098}`.

## Evals: a pass rate, not a demo

`npm run eval` runs the real agent against the real Claude API on 12 seeded weddings in a throwaway local D1, three times each, and grades every draft with deterministic checks (`evals/grade.ts`, unit-tested against an oracle draft that must pass and a null draft that must fail). Nothing here runs in `npm test` or CI: it costs money and needs the key from `.dev.vars`. Knobs: `EVAL_RUNS`, `EVAL_BUDGET_USD` (the harness stops itself before it can overspend), `EVAL_ONLY=<case ids>`, `ANTHROPIC_MODEL` (prices are per model in `draft.ts`, so a Sonnet or Haiku comparison is one command).

Every run is checked for: coverage (one proposal per assigned supplier per day, MC, coordinator and venue on every day with moments), nothing for idle suppliers (and a `no_moments` flag naming them), ready before their first moment, no absurdly early arrival, no leaked phone, email, price, coordinates or admin code in any text, hygiene (lengths, flag kinds, a summary), and the agent's own caps (turns, tool calls, time, a logged cost). Each case also plants one trap and checks the flag: a band in two places at once, outdoor group photos after sunset, an existing call time that is already late, a venue with no map location, a three-day plan with a caterer on two of them, a supplier known only through a handover, prompt injection in a moment title, a supplier name and a house rule, a 15-supplier wedding, role setup defaults, and rain on an outdoor ceremony. Infra failures (429, 5xx, network, deadline, a served model other than the one asked for) are reported as errors and excluded from the pass rate rather than scored as agent failures. The trap in each seed is asserted before any money is spent.

Measured 26 Nov 2026 (re-run after the business plans and connector changes), Claude Opus 5.5, results in `evals/results/2026-11-26-claude-opus-5-5.json` (17 Nov run: same 36/36, `2026-11-17-claude-opus-5-5.json`):

| Pass rate | Runs | Errors | Cost per run (median · p95) | Latency (median · p95) | Turns (median) |
|---|---|---|---|---|---|
| 100% | 36 | 0 | $0.023 · $0.065 | 8.9 s · 22.8 s | 2 |

Total spend for the run: $0.95 (the per-run cost is below the single runs quoted above because the cached system prompt is read, not written, on every run after the first). The honest reading: 36 of 36 is a floor, not a ceiling. The set cannot tell a good agent from a great one yet, and the next useful thing is harder cases (tighter buffers, conflicting house rules, a supplier on three overlapping moments) or the same set on a cheaper model to see where the pass rate breaks. The null draft fails the graders, so the number is not vacuous.

## Layout

```
src/worker/   router, API, Stripe, cron, day plan, budget, MCP server (mcp.ts), call-times agent (draft.ts)
src/app/      React app, one file per screen
migrations/   D1 schema, applied by wrangler
test/         vitest; D1 runs locally through wrangler's platform proxy
```

## Develop

```
npm install
cp wrangler.example.jsonc wrangler.jsonc   # your own D1, R2 and Stripe IDs
cp .dev.vars.example .dev.vars             # the secrets you need
npm run db:local                           # apply migrations to the local D1
# for a real deploy, set your own secrets, e.g.
# openssl rand -hex 32 | npx wrangler secret put PEPPER
npm run dev
npm test
npm run typecheck
```

`npm run deploy` is the maintainer's script for toastroll.com (it pings IndexNow for that domain); self-hosters run `npx wrangler deploy`. It runs the tests, builds, applies remote migrations and deploys. It answers wrangler's migration prompt itself and refuses to deploy while a migration is still pending, because on 16 Nov 2026 a deploy run from a non-interactive shell shipped the code without applying migration 0020 (the prompt was skipped, the command still exited 0).

`npm run db:local`, `npm run deploy` and real uploads need your own Cloudflare account (a D1 database and an R2 bucket); payments need Stripe and email needs Resend. The tests run without any of them.

## Contributing

Pull requests are welcome: bug fixes, new supplier-page languages, accessibility, self-hosting docs, new features. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; you sign a short [contributor agreement](CLA.md) on your first pull request. Security problems go to hello@toastroll.com, never a public issue ([SECURITY.md](SECURITY.md)).

## License

Copyright (C) 2026 Milen Khanal. Licensed under the [GNU Affero General Public License v3.0](LICENSE): if you run a changed version as a service, you must publish your changes under the same license.

The Toast Roll name and logo, and the photos in `public/`, are not covered by the license: see [NOTICE](NOTICE).
