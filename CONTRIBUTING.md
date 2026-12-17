# Contributing to Toast Roll

Thanks for helping. Toast Roll is used on real wedding days, so changes are small, tested and reviewed by hand.

## Before you start

- For anything bigger than a bug fix, open an issue first and say what you want to build. It saves you writing something that won't be merged.
- One change per pull request.
- No new dependencies without agreeing it in an issue first. Changes to `package.json`, `package-lock.json` (including `overrides`), `.github/`, `migrations/`, auth, payments (`src/worker/stripe.ts`) or anything that sends data to another service get extra scrutiny and take longer.
- The lockfile must only point at `registry.npmjs.org`; CI checks this.

## Run it

See the [Quickstart](README.md#quickstart) in the README and [self-hosting](docs/self-hosting.md). `npm test`, `npm run typecheck` and `npm run build` must pass; CI runs all three. New behaviour needs a test.

The homepage (`src/home/`) also has browser checks that need a real browser with 3D, so CI doesn't run them. Run them after changing it: `npm run build`, then `npx wrangler dev -c dist/toastroll/wrangler.json --port 4190`, then `node scripts/check-home.mjs` (set `PLAYWRIGHT` to a Playwright install if it isn't in `node_modules`). See `docs/homepage.md`.

## Style

Follow the code around you: plain TypeScript, no framework on the server, short functions, comments only for the why. Plain, short commit messages and pull request descriptions: what changed and how you tested it.

## The contributor agreement

On your first pull request, the CLA Assistant bot asks you to sign the [Contributor License Agreement](CLA.md). It lets the maintainer keep offering Toast Roll under other licenses (for example to a venue that can't use AGPL code) while your contribution stays open source under AGPL. Pull requests can't be merged until it is signed.

- If you contribute as part of your job, make sure your employer allows it before you sign. If that is unclear, we can't merge.
- Say in the pull request if a meaningful part of it was written by an AI tool. That is fine; we just need to know.

## Review

Every pull request is reviewed and merged by the maintainer. Merging never deploys anything: toastroll.com is deployed by hand. Expect a first reply within a week.

## Security

Never report a security problem in a public issue. See [SECURITY.md](SECURITY.md).
