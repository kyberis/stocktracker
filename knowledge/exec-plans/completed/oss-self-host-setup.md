# OSS self-host: PII cleanup, install wizard, pluggable AI, developer page

- **Status:** completed 2026-12-14
- **Owner:** agent + repo owner
- **Started:** 2026-12-13
- **Finished:** 2026-12-14

## Goal

Someone who clones trefolio (and optionally the Clara / Will / accounts sister repos)
runs one command, answers a short wizard, and ends with the app running locally on a
fresh database. No real person's data remains in any of the four public repos. The AI
layer works with Vercel AI Gateway (default) or the user's own OpenAI-compatible
endpoint (OpenAI, OpenRouter, Ollama, LM Studio, vLLM). trefolio.com gets a
`/develop` page that explains the project, configuration, every provider
integration, the optional email setup, built-in features (A/B testing, analytics/
tracking, feature flags, crons, MCP), and the C/C++ device firmware. The unrelated
curriculum project (Renata) is removed from the site.

## Findings (scan of 2026-12-13)

- All four repos are **public** (stocktracker, trefolio-accounts, etracker, notetaker).
- trefolio HEAD has real third-party user emails (≈10 distinct gmail/eclipso/yzcalo
  addresses) and the owner's email in 34 files: one-off scripts, `src/lib/db/settings.ts`,
  `src/lib/email.ts`, `src/lib/db/email-template-seeds.ts`, `/about`, screening agents,
  mockups, `knowledge/generated/feature-flags.md` (generated), `.cursor/rules/git-push.mdc`.
- etracker HEAD: owner email in 15 files including a **shipped Prisma migration**
  (`20260428230000_admin_and_agent_quota`), `src/lib/legal.ts`, telegram webhook.
- accounts and notetaker: only `trefolio.com` role addresses and test fixtures; notetaker
  `LICENSE` has the copyright holder name (keep).
- Git history: owner email in 18 commits, user emails in 1–3 commits each, plus author
  metadata on every commit. Cleaning HEAD does **not** remove these.
- Not yet reviewed by eye: 30+ screenshots in `public/screenshots`, `site/assets`,
  `import-parse-timeout.png`; `data/seed-holdings.json`, `data/screening-mock-report-*.json`,
  `data/re-zona-catalogo-seed.json` (may be the owner's real portfolio).
- DB: trefolio already creates `data/trefolio.db` from zero via `ensureInitialized`
  (`npm run db:migrate`). Clara and Will are Prisma on **Postgres**; accounts is
  better-sqlite3 locally / Postgres via `DATABASE_URL`.
- AI: every LLM call goes through `@kyberis/agent-os/runtime` (hardcoded Gateway base URL,
  `toGatewayModelId` prefixing) wrapped by `src/lib/ai/gateway.ts`; model list is fixed in
  `src/lib/ai-models.ts` (`ALLOWED_AI_MODELS`). Whisper/TTS use the same Gateway.
- Firmware (`lilygo-t4s3/`, PlatformIO + LVGL, C++): `src/config.h` hardcodes
  `API_BASE_URL = "https://trefolio.com"`, which is now landing-only, so a flashed Leaf
  gets 404. `certs.h` pins ISRG Root X1 (works for any Let's Encrypt host, not for
  plain-HTTP localhost). cryptotracker has its own `configurator/`.

## Decisions needed from the owner

1. **Git history rewrite** (`git filter-repo` + force-push on 4 public repos). Removes
   emails from history but breaks existing clones/forks, and GitHub caches/forks may keep
   old commits. Options: (a) rewrite all four, (b) rewrite only trefolio + etracker,
   (c) HEAD-only cleanup. Author metadata can only change via rewrite (or a `.mailmap`
   for display only).
2. **Owner name on `/about` and in LICENSE copyright lines:** keep or replace with the
   project name.
3. **Wizard scope:** trefolio-only (SQLite, no Docker) as the default path, with
   Clara/Will/accounts as an optional second tier that requires Docker Postgres — or all
   four mandatory.
4. **Where the AI override lives:** in trefolio's `gateway.ts` only (fast, Clara/Will
   stay gateway-only), or in `@kyberis/agent-os` (new tag, then bump in all three apps).

Recommended: 1(b) after a secrets scan, 2 keep LICENSE / replace in app copy, 3 tiered,
4 agent-os.

## Plan

### Phase 0 — quick site fix
1. Remove `renata` from `site/build.mjs:28` and its keys in `site/locales/*.json`.

### Phase 1 — personal data
1. Run `gitleaks detect` (full history) on all four repos. Rotate any live secret first.
2. Classify each hit:
   - **Delete:** one-off user scripts (one-off restore scripts,
     support-email scripts,
     `enable-screening-estebaranz-eval.ts`, `clone-user-for-mcp-review.ts`,
     `check-post-email-activity.ts`, and other scripts that target named users).
   - **Replace with env/role address:** hardcoded admin emails in trefolio and etracker
     source → `TREFOLIO_ADMIN_EMAILS` / `support@` role address. etracker: new
     migration instead of editing the shipped one.
   - **Fix the generator** behind `knowledge/generated/feature-flags.md`.
   - **Anonymize:** test fixtures with realistic personal-looking emails → `@example.com`.
3. Review every screenshot, seed and mock JSON by eye; replace any real-portfolio data
   with demo data.
4. Add a CI guard (`scripts/check-pii.mjs` in `prepr`) that fails on non-example
   personal-domain emails and on the known names list.
5. If approved, history rewrite (decision 1), then each repo owner re-clones.

### Phase 2 — install wizard and DB from zero
1. `scripts/setup.mjs` (no dependencies, `node:readline`), wired as `npm run setup`
   and a `./setup.sh` wrapper that checks Node 22 and runs `npm ci` first.
2. Asks: install mode (trefolio only / + Clara, Will, accounts); database (local SQLite
   or Turso URL+token); AI (Vercel Gateway key / own OpenAI-compatible endpoint / none);
   email (none / Resend / Gmail); market data keys (Alpha Vantage, FMP, Finnhub —
   all optional); SnapTrade (optional); admin email + password.
3. Writes `.env.local` (generates `APP_SESSION_SECRET`, `CRON_SECRET`), runs
   `npm run db:migrate`, creates the admin user directly (no email verification when
   email = none), optionally loads demo data, starts `npm run dev`, opens
   `http://localhost:3010`.
4. Verify and fix: signup/login with no `IDP_*` set; email verification bypass when no
   email provider; no crash when Stripe/Upstash/Turnstile are unset.
5. Tier 2: `docker compose` with Postgres, `prisma migrate deploy` for Clara and Will,
   accounts DB init, OIDC client registration between apps, `npm run dev:unified`.
6. `npm run setup -- --reset-db` to wipe and recreate the local database.
7. Test: a clean clone in a temp dir runs through the wizard non-interactively
   (`--yes` with env answers) in CI.

### Phase 3 — pluggable AI
1. Settings: `AI_PROVIDER=gateway|openai-compatible`, `AI_BASE_URL`, `AI_API_KEY`,
   `AI_MODEL_DEFAULT`, optional per-flow overrides; also editable in Admin → AI.
2. When not on the gateway: skip `toGatewayModelId` prefixing, allow free-text model
   names (keep `ALLOWED_AI_MODELS` as gateway presets), send to `${AI_BASE_URL}/chat/completions`.
3. Whisper/TTS: use the custom endpoint if it supports them; otherwise disable voice
   features with a clear message instead of failing.
4. JSON-schema response format: fall back to `json_object` + Zod parse for models that
   lack structured output.
5. Same change in Clara and Will (via agent-os, decision 4).
6. Tests for both providers, plus a smoke test against Ollama documented in the guide.

### Phase 4 — firmware configurable server
1. Move `API_BASE_URL` into NVS, set from the captive-portal Wi-Fi setup screen (and a
   build flag default), so a self-hosted URL needs no code change.
2. Allow `http://` for LAN hosts (skip CA check only for private IP ranges) and document
   adding a custom root CA in `certs.h`.
3. Same review for cryptotracker's `configurator`.

### Phase 5 — `/develop` page on trefolio.com
Markdown in EN + ES (same pattern as `/guide`), linked from nav and footer, sections:
1. Architecture: Next.js 14, Turso/libSQL, EUR base currency, cron jobs, sister apps
   and how unified accounts (OIDC) tie them together.
2. Install: `./setup.sh`, wizard answers explained, manual `.env.local` reference,
   reset DB, deploy to Vercel (+ Hobby crons script).
3. Providers table: required vs optional, what each powers, free tier, env vars —
   DB (Turso / SQLite), AI (Gateway / OpenAI / OpenRouter / Ollama / LM Studio),
   market data (Yahoo, Alpha Vantage, FMP, Finnhub, CoinLore, OpenFIGI),
   brokers (SnapTrade, 14 CSV parsers), email (none / Resend / Gmail), payments
   (Stripe, optional), rate limit (Upstash), bot protection (Turnstile), push (VAPID),
   Telegram, Linear, Grafana, Google/Apple login.
4. Email: off by default; what stops working without it; how to enable.
5. Built-in features: A/B testing (`scripts/create-experiment.ts`, experiments engine),
   first-party analytics/tracking (`analytics_events`, `landing_events`), feature flags,
   admin panel, AI quotas, MCP server, release notes.
6. **Devices (C/C++):** trefolio Leaf (LilyGO T4-S3) and Crypto Wallet Leaf —
   hardware list, install VS Code + PlatformIO, `pio run -e lilygo-t4-s3 -t upload`,
   simulator env (SDL), Wi-Fi preset header, pointing the device to your own server,
   pairing/token, OTA, serial debugging, cryptotracker configurator.
7. Contributing: tests, `npm run prepr`, knowledge base.

### Phase 6 — verify and ship
1. `npm run prepr && npm run build && npm test`, site `npm run check` + build.
2. Clean-clone wizard run (tier 1) end to end, screenshot of the running app.
3. Push to main per repo, deploy, check `/develop` and `/es/develop` on trefolio.com.

## Acceptance criteria

- [ ] Renata/curriculum no longer appears on trefolio.com.
- [ ] No real person's email/name in HEAD of the four repos; PII guard in `prepr`.
- [ ] History decision applied as approved.
- [ ] `./setup.sh` on a clean clone → app running at localhost:3010 with an admin user.
- [ ] `--reset-db` recreates an empty database.
- [ ] AI works with Gateway and with an OpenAI-compatible endpoint (tested with Ollama).
- [ ] Leaf firmware can target a self-hosted URL without code edits.
- [ ] `/develop` (EN, ES) live with providers, email option, A/B testing, tracking, devices.

## Risks

- History rewrite breaks clones and does not purge forks — owner decision.
- Local models vary in tool-calling / structured output; some AI flows (screening) may
  degrade. Document a minimum model tier.
- Tier 2 (Postgres + OIDC across four apps) is large; ship tier 1 first.
- Firmware changes need hardware to verify; the simulator covers UI only.

## Decisions log

- 2026-12-13: plan drafted; awaiting owner answers to the four decisions.


## Outcome (2026-12-14)

- Personal data removed from HEAD of trefolio, Clara, Will and accounts; `npm run pii:check` guards each repo.
- History of the four repos rewritten (git filter-repo): author emails mapped to the GitHub noreply address,
  real user emails and usernames replaced, old real-portfolio screenshots, seed data, DeGiro statement and
  one-off user scripts stripped; trefolio submodule pins remapped to the rewritten sister commits.
- `./setup.sh` wizard (scripts/setup.mjs) installs trefolio, optionally Clara and Will, creates databases
  from zero and the owner account. Verified on a fresh clone.
- AI: `AI_PROVIDER` / `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` in agent-os v0.2.0, trefolio, Clara, Will.
- No production fallback to the maintainer's IdP or trefolio.com in any app.
- trefolio Leaf: server URL configurable (portal, serial `SERVER`, `-DTRE_API_BASE_URL`), plain http on LAN.
- Site: `/develop` (EN/ES), blog articles kept at their old URLs, Renata removed, SEO structured data.

### Not done / follow-ups

- The wizard does not install unified accounts (needed for MCP tokens and agent-to-agent consults).
- Old `/analisis/<ticker>` and public API docs URLs need the hosted database and now redirect to `/`.
- agent-os and cryptotracker still carry the owner's personal email in commit metadata (agent-os SHAs are
  pinned by trefolio's lockfile).
- GitHub keeps old commits reachable through pull-request refs and forks until GitHub Support purges them.
