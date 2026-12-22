<p align="center">
  <img src="public/favicon.svg" alt="" width="72" height="72">
</p>

<h1 align="center">🥂 Toast Roll</h1>

<p align="center">
  <b>Open-source wedding-day platform on a single Cloudflare Worker, with a built-in MCP server so your AI assistant can run the day.</b>
</p>

<p align="center">
  <a href="https://github.com/milenoss/toastroll/actions/workflows/ci.yml"><img src="https://github.com/milenoss/toastroll/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
  <a href="#connect-your-ai-assistant-mcp"><img src="https://img.shields.io/badge/MCP-server-black" alt="MCP server"></a>
  <img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <a href="https://github.com/milenoss/toastroll/stargazers"><img src="https://img.shields.io/github/stars/milenoss/toastroll" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="https://toastroll.com/sample-dashboard">Live demo</a> ·
  <a href="docs/">Docs</a> ·
  <a href="docs/self-hosting.md">Self-host</a> ·
  <a href="#connect-your-ai-assistant-mcp">Connect your AI</a>
</p>

<p align="center"><img src=".github/readme/running-late.gif" alt="Tap Running late: every later moment moves and each supplier's phone page updates" width="900"></p>

One plan for the whole wedding that the couple, their guests, every supplier and their AI assistant share: budget, day plan, suppliers, seating and a guest photo album, with no app for anyone to install.

## Why it's interesting

- **One Worker, no server framework.** The React app, the API, the MCP server and a daily cron ship as one Cloudflare Worker; routing is a small regex table in `src/worker/api.ts`. D1 holds the data, R2 the media.
- **An MCP server in one file, no SDK.** [`src/worker/mcp.ts`](src/worker/mcp.ts) speaks stateless Streamable HTTP and calls the same handlers as the web app, so auth, plan gating, validation and undo exist once.
- **An agent with evals and measured cost.** The call-times agent is a capped tool loop on the Claude API. Its eval suite passed 36 of 36 runs at a median $0.023 per run ([evals](docs/evals.md)).

## Features

<table>
  <tr>
    <td width="33%" valign="top"><img src=".github/readme/dashboard.png" alt="The couple's dashboard"><br><b>One dashboard.</b> Budget in any currency, a day plan across several days, suppliers, seating, music and must-take photos.</td>
    <td width="33%" valign="top"><img src=".github/readme/running-late.png" alt="Claude shifts the plan by 20 minutes"><br><b>Running late.</b> Move a moment and everything after it. Fixed times stay, supplier pages update within 30 seconds, one tap undoes it.</td>
    <td width="33%" valign="top"><img src=".github/readme/supplier-page.png" alt="The DJ's page in Italian"><br><b>A page per supplier.</b> Only their moments and cues, with a Now/Next countdown, in one of 8 languages. One link, no login.</td>
  </tr>
  <tr>
    <td valign="top"><img src="public/guides/wedding-qr-table-card.webp" alt="A printable QR table card"><br><b>QR table cards.</b> Print one per table. Guests scan it and upload from the phone's browser, no app.</td>
    <td valign="top"><img src=".github/readme/guest-album.png" alt="What a guest sees after scanning the QR code"><br><b>Guest album and Replay.</b> Full-quality photos, videos and voice notes, each placed under the moment it was taken in. <a href="docs/replay.md">How</a>.</td>
    <td valign="top"><img src=".github/readme/planners-venues.png" alt="The planner and venue page"><br><b>Planners and venues.</b> Every wedding under your own name and colours, house plans to start from, one list of all weddings.</td>
  </tr>
</table>

## Quickstart

```
git clone https://github.com/milenoss/toastroll && cd toastroll
npm ci
cp wrangler.example.jsonc wrangler.jsonc && cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

Needs Node 22. `npm test`, `npm run typecheck` and `npm run build` need no accounts or keys: D1 runs locally through wrangler, the same way CI runs. To deploy your own copy, see [self-hosting](docs/self-hosting.md).

## Architecture

Two things talk to a model, in opposite directions: the MCP server lets a couple's own assistant call the handlers (their model, their bill), and the call-times agent is a tool loop the Worker runs against the Claude API (our model, our bill, capped).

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

| Who | Credential | Where it is checked |
|---|---|---|
| Couple or planner | 12-character admin code, `Authorization: Bearer` | `admin()` in `src/worker/api.ts`, HMAC against `events.admin_code_hash` |
| Guest | 8-character guest code in the URL | `guest()` in `src/worker/api.ts` |
| Supplier | 20-character token in `/s/<token>` | `src/worker/dayapi.ts` |
| Venue screen | 20-character token in `/show/<token>` | `src/worker/api.ts` |
| AI assistant | 24-character token in `/mcp/<token>`, stored hashed | `src/worker/mcp.ts`, then the same handlers as the couple |

## Connect your AI assistant (MCP)

A Full-wedding couple creates a private link in Settings and adds it to Claude, Claude Code, Cursor or any MCP client:

```
claude mcp add --transport http toastroll https://toastroll.com/mcp/<token>
```

21 tools. Results never carry media URLs, codes, page tokens or email addresses. Deletes and `sensitive` tools take two calls: a preview, then a one-time confirm after the couple says yes. Guest-written text reaches the model, so nothing irreversible runs on one call.

| Tool | Kind | What it does |
|---|---|---|
| `get_wedding` | read | The couple's names, wedding date, venue, time zone, plan and album state. |
| `get_day_plan` | read | Days, moments, suppliers with roles and call times, notes, music cues, must-take photos, rules, checklist. |
| `add_moments` | write | Add 1 to 200 timeline items to the day plan. |
| `update_moment` | write | Change one timeline item. |
| `delete_moment` | write | Delete one timeline item, with its supplier tasks and music cues. |
| `shift_plan` | sensitive | Running late (or early): move this item and everything after it. |
| `undo_shift` | sensitive | Undo the last `shift_plan`. |
| `add_supplier` | write | Add a supplier (DJ, photographer, caterer...). |
| `update_supplier` | write | Change a supplier's details or agreed price. |
| `delete_supplier` | write | Delete one supplier. |
| `get_budget` | read | Budget lines, payments with due dates and paid status, currency and exchange rates. |
| `add_budget_line` | write | Add a budget line. |
| `update_budget_line` | write | Change a budget line. |
| `delete_budget_line` | write | Delete one budget line with its payments and receipts. |
| `add_payment` | write | Add a payment (deposit, balance...) to a budget line. |
| `update_payment` | write | Change a payment: amount, label, due date, or mark it paid or unpaid. |
| `delete_payment` | write | Delete one payment record. |
| `get_seating` | read | Tables and guests with their table, plus a revision number. |
| `update_seating` | write | Save the whole seating plan after a change. |
| `get_replay` | read | Guest media grouped under the moment it was taken in (Full plan). |
| `get_moment_media` | read | The media in one Replay group, 60 at a time. No media links. |

## Going deeper

- **[Replay](docs/replay.md):** how guest photos are placed under moments at read time from capture times and the live plan, with nothing stored per photo.
- **[Call-times agent](docs/call-times-agent.md):** a tool-use loop that drafts supplier call times, fenced by caps and rate limits, with every run's cost logged.
- **[Evals](docs/evals.md):** 12 seeded weddings with planted traps, graded by deterministic checks, reported as pass rate, cost and latency.
- **[Self-hosting](docs/self-hosting.md):** D1, R2, secrets and `npx wrangler deploy` on your own Cloudflare account.

## Hosted or self-hosted

| | Hosted at [toastroll.com](https://toastroll.com) | Self-hosted |
|---|---|---|
| Planning (budget, day plan, suppliers, seating) | Free | Free |
| Guest album | $39 once | Free |
| Full wedding (supplier pages, running late, Replay, AI assistant) | $79 once | Free |
| Planners and venues | $119 or $249 a month | Free |
| You run | Nothing | A Cloudflare account; Stripe, Resend and Anthropic optional |

Same code either way. The hosted plans pay for the project.

Free tools and guides on the hosted site, no sign-up: [wedding hashtag generator](https://toastroll.com/tools/wedding-hashtag-generator) · [wedding QR code generator](https://toastroll.com/tools/wedding-qr-code-generator) · [free wedding seating chart](https://toastroll.com/free-wedding-seating-chart) · [wedding day timeline template](https://toastroll.com/wedding-day-timeline-template) · [how to collect wedding photos from guests](https://toastroll.com/how-to-collect-wedding-photos-from-guests) · [wedding photo sharing apps compared](https://toastroll.com/compare).

## Roadmap and good first issues

Next: harder eval cases (tighter buffers, conflicting house rules, a supplier on overlapping moments), more supplier-page languages, and a self-hosting guide tested end to end by someone new. Small, scoped tasks are labelled [good first issue](https://github.com/milenoss/toastroll/labels/good%20first%20issue).

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; you sign a short [contributor agreement](CLA.md) on your first pull request. Security problems go to hello@toastroll.com, never a public issue ([SECURITY.md](SECURITY.md)).

## License

Copyright (C) 2026 Milen Khanal. Licensed under the [GNU Affero General Public License v3.0](LICENSE): if you run a changed version as a service, you must publish your changes under the same license.

The Toast Roll name and logo, and the photos in `public/`, are not covered by the license: see [NOTICE](NOTICE).
