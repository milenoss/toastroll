# Self-hosting

Toast Roll runs as one Cloudflare Worker with a D1 database and an R2 bucket. This guide takes you from a clone to your own deploy. For local development only, the [Quickstart](../README.md#quickstart) is enough and needs no accounts.

## What you need

- Node 22 (`.nvmrc`) and a Cloudflare account. The Workers free plan works.
- A domain on Cloudflare, or change the config to use a `workers.dev` address.
- Optional: Stripe (payments), Resend (email), an Anthropic API key (the call-times agent), a TypeSafe key (AI photo sorting in Replay). Without them those features are off or hidden; see [Secrets](#secrets).

## 1. Clone and configure

```
git clone https://github.com/milenoss/toastroll && cd toastroll
npm ci
cp wrangler.example.jsonc wrangler.jsonc
cp .dev.vars.example .dev.vars
npx wrangler login
```

In `wrangler.jsonc`, replace toastroll.com's values with yours:

- `routes`: your domain. For a `workers.dev` address instead, remove `routes` and set `"workers_dev": true`.
- `vars.APP_URL`: the address the site is served from, for example `https://wedding.example.com`. Links in emails and QR codes use it.
- `vars.MAIL_FROM` and `vars.SUPPORT_EMAIL`: your sender and support addresses.

In `.env.production`, set `VITE_TURNSTILE_SITEKEY` to your own Turnstile site key (Cloudflare dashboard → Turnstile → add your domain). It is built into the page.

## 2. Create the database

```
npx wrangler d1 create toastroll
```

Copy the `database_id` it prints into `d1_databases[0].database_id` in `wrangler.jsonc`, then apply the migrations:

```
npx wrangler d1 migrations apply toastroll --remote
```

## 3. Create the media bucket

```
npx wrangler r2 bucket create toastroll-media
```

Browsers upload and download media directly with presigned URLs, so the bucket needs CORS. Edit `r2-cors.json`: replace the toastroll.com origins with your `APP_URL` (keep `http://localhost:5173` for local work). Then:

```
npx wrangler r2 bucket cors set toastroll-media --file r2-cors.json
```

Set `vars.R2_ACCOUNT_ID` in `wrangler.jsonc` to your Cloudflare account ID, and `vars.R2_BUCKET` if you used another bucket name. In the dashboard, R2 → Manage API tokens → create a token with Object Read & Write on this bucket; you need its access key ID and secret below.

## 4. Secrets

Set each one with `npx wrangler secret put <NAME>` (it prompts for the value). The same names go in `.dev.vars` for local work.

| Name | Required | What it does |
|---|---|---|
| `PEPPER` | yes | Key for hashing admin codes and tokens. Use a long random value: `openssl rand -hex 32 \| npx wrangler secret put PEPPER`. Never use the example value. Changing it later makes existing admin codes stop working. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | yes | The R2 API token from step 3, used to sign upload and download URLs. |
| `TURNSTILE_SECRET` | yes | The secret for your Turnstile site key. Checked when a couple creates a wedding. |
| `OPERATOR_EMAIL` | yes | Where operational emails (`[ops] …`) go. |
| `RESEND_API_KEY` | no | Sends email. Without it, emails are not sent (admin codes are still shown on screen). |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | for payments | Checkout and the webhook at `/api/stripe/webhook`. Also set the `STRIPE_PRICE*` IDs in `wrangler.jsonc` (`STRIPE_PRICE_PLANNER` and `STRIPE_PRICE_VENUE` are optional; without them business checkout answers 503). |
| `ANTHROPIC_API_KEY` | no | The call-times agent. Without it the Draft call times button is hidden. `ANTHROPIC_MODEL` overrides the model. |
| `TYPESAFE_API_KEY` | no | AI photo sorting in Replay. Without it the setting is hidden and nothing is sent. |

For Stripe, add a webhook endpoint `https://<your domain>/api/stripe/webhook` listening to `checkout.session.completed`, `customer.subscription.*`, `invoice.paid` and `invoice.payment_failed`.

## 5. Deploy

```
npm test
npm run build
npx wrangler deploy
```

`npm run deploy` is the maintainer's script for toastroll.com (it also pings IndexNow for that domain); use `npx wrangler deploy` instead. After pulling new code, apply new migrations before deploying:

```
npx wrangler d1 migrations apply toastroll --remote
```

The daily cron (`0 3 * * *`, reminders and deletions) is set in `wrangler.jsonc` and deploys with the Worker.

## Check it works

Open your address, create a wedding, upload a photo through the guest link and open it in the couple's album. If the upload fails, check the R2 CORS origins and the R2 token first.
