# Open-source landing on trefolio.com (landing-only deploy)

- **Status:** completed (2026-12-13)
- **Owner:** Claude Code (with Marcos)
- **Started:** 2026-12-13
- **Target:** 2026-12-13

## Goal

trefolio.com stops serving the hosted app and serves only a static, multilingual
landing page that sells the open-source ecosystem: links to every repo, a
download CTA, a crypto-donation CTA (fixed or open amount), and a
"for dummies" setup guide so anyone can download, install, and use trefolio
(Warren), the unified accounts IdP, Clara, Will, trefolio Leaf, and Crypto
Wallet Leaf. The app code stays in the repo, untouched, for self-hosters.

## Acceptance criteria

- [x] `site/` is a standalone static site (no Next.js, no secrets, no runtime)
      built by `npm run build` inside `site/` into `site/dist/`.
- [x] Landing in English at `/`, with `/es/`, `/pt/`, `/fr/`.
- [x] Setup guide at `/guide/` (English) and `/es/guide/` (Spanish).
- [x] Repo links: stocktracker, trefolio-accounts, etracker (Clara), notetaker (Will),
      cryptotracker, scripteablecrypto, curriculumsupport (Renata),
      warrent-investment-agent (Warren for Claude), and the trefolio Leaf firmware folder.
- [x] Donations: BTC / ETH / SOL addresses from README `## Donate`; preset EUR
      amounts (5 / 10 / 25) converted at the live price in the browser, plus an
      open amount; QR + copy + wallet deep link. No monthly sponsor tier.
- [x] Any other path (old app routes such as `/login`, `/demo`) lands on the landing.
- [x] Vercel project `trefolio` builds only `site/` (Root Directory = `site`), so the
      root `vercel.json` (sub-daily crons, rejected on Hobby) no longer blocks deploys.
- [x] `https://trefolio.com` serves the new landing (verified with curl).
- [x] Self-hosters on Vercel Hobby have a documented, scripted way to make the
      app's crons daily (`scripts/vercel-hobby-crons.mjs`).

## Plan

1. `site/`: `package.json` (deps: `marked`, `qrcode-generator`), `build.mjs`,
   `locales/{en,es,pt,fr}.json`, `templates/` (landing + guide shell),
   `guide/{en,es}.md`, `assets/` (CSS, donate JS, Leaf screenshots), `vercel.json`
   (cleanUrls, headers, 404 → landing).
2. Guide content (EN + ES), sourced from `.env.local.example`, sibling READMEs
   and design docs: local run, Vercel + Turso deploy, provider matrix (what for /
   provider / env var / free tier), imports (CSV brokers, PDF via AI, SnapTrade API),
   AI, email/login/bots, unified accounts (IdP + client secrets + redirect URIs),
   Clara, Will, Warren for Claude (MCP), trefolio Leaf, Crypto Wallet Leaf,
   Scriptable widget, Stripe (leave unset), troubleshooting.
3. `scripts/vercel-hobby-crons.mjs` for self-hosters on Hobby.
4. Exclude `site/` from root tsconfig / eslint / vitest / `.vercelignore` as needed.
5. Knowledge: product spec + index entry, this plan, release note entry.
6. `npm run prepr`, `npm run build && npm test`, `site` build.
7. Commit to `main`, push.
8. Vercel: set Root Directory `site`, framework none, build `npm run build`,
   output `dist`; redeploy production; verify trefolio.com.

## Decisions log

- 2026-12-13: Landing-only production (Marcos chose to switch off the hosted app).
- 2026-12-13: Crypto-only donations, fixed or open amount; no Stripe, no monthly tier.
- 2026-12-13: Languages EN (default), ES, PT, FR; guide in EN + ES.
- 2026-12-13: Separate static site in `site/` instead of a landing-only mode inside the
  Next.js app: no secrets, no functions, Hobby-safe, and the root app stays deployable
  as-is for self-hosters.
- 2026-12-13: Built on top of 0761e95c (README donate section, FUNDING.yml).

- 2026-12-13: Vercel project was paused, which BLOCKED every deploy; unpaused it (asked:
  "activate the project"). First release went out with
  `vercel deploy --prod --local-config site/vercel.json`; the next push (dcd109a6) deployed
  from git with Root Directory = `site` and reached READY.
- 2026-12-13: Download CTAs point at repo pages: neither stocktracker nor cryptotracker
  has GitHub releases yet.
- 2026-12-13: Landing copy says limits are set per plan by the admin (soft caps in
  `SOFT_CAPS` still apply; admin bypasses plan/quota guards, not the holdings cap).

## Risks

- Existing users lose access to the hosted app; data stays in Turso. Stripe
  subscriptions must be cancelled by Marcos (not automated here).
- Already-shipped trefolio Leaf devices point at `https://trefolio.com` API and stop
  updating; guide explains how to point firmware at a self-hosted URL.
- Warren for Claude repo is private: link 404s until Marcos makes it public.
- Live crypto price fetch can fail (CORS / rate limit): fall back to open amount.

## Follow-ups

- Decide what to do with Turso data and IdP accounts of former hosted users.
- Archive or repoint clara.trefolio.com / will.trefolio.com / user.trefolio.com if they
  should also go landing-only.
