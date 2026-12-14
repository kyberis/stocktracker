<div align="center">

<img src="public/favicon.png" width="80" alt="trefolio" />

# trefolio

### Your portfolio. Understood.

**Free, open-source, AI-powered portfolio tracker built for European investors.** Track holdings across 20+ exchanges and 21 currencies, get EU tax reports, analyze stocks with AI, and sync brokers automatically — in 35 languages.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](#-license)
[![GitHub Repo stars](https://img.shields.io/github/stars/kyberis/stocktracker?style=social)](https://github.com/kyberis/stocktracker/stargazers)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Turso](https://img.shields.io/badge/Turso-libSQL-4FF8D2?logo=turso&logoColor=black)](https://turso.tech)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![CI](https://img.shields.io/github/actions/workflow/status/kyberis/stocktracker/ci.yml?label=CI&logo=githubactions&logoColor=white)](/.github/workflows/ci.yml)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#-contributing)

**[Website](https://trefolio.com) · [Setup guide](https://trefolio.com/guide/) · [Quick start](#-quick-start) · [Features](#-features) · [Contributing](#-contributing) · [Donate](https://trefolio.com/donate/)**

</div>

---

## ✨ Features

| | |
|---|---|
| 📊 **Real-time portfolio** | Live quotes from Yahoo Finance across NYSE, NASDAQ, XETRA, LSE and 20+ exchanges |
| 💱 **21-currency support** | Automatic FX conversion with impact tracking. EUR as base — display in any currency |
| 🤖 **AI analysis** | Plain-language company analysis, market intelligence, and tax optimization. In your language |
| 🧾 **EU tax reports** | Germany, France, Spain, Netherlands, Italy — with AI Tax Assistant |
| 🔗 **Broker sync** | 20+ brokerages via SnapTrade + 14 CSV import formats + AI-powered PDF import |
| 📱 **Mobile** | PWA + native iOS & Android via Capacitor |
| 🌿 **trefolio Leaf** | ESP32-S3 AMOLED hardware device — your portfolio on your desk |
| 📅 **Calendars** | Earnings calendar for your holdings, economic events, IPO calendar |
| 🔔 **Alerts** | Price alerts via in-app, email, and push notifications |
| 🌍 **35 languages** | Full UI localization across European languages |
| 💰 **Net worth** | Manual assets + holdings in one view |
| 🔍 **Stock screener** | 600+ stocks, 6 filters, 5 preset strategies |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    User --> Web[Next.js 15 App Router]
    User --> Mobile[iOS / Android — Capacitor]
    User --> Device[trefolio Leaf — ESP32-S3]
    Web --> API[API Routes]
    Mobile --> API
    Device --> API
    API --> DB[(Turso libSQL)]
    API --> AI[OpenAI GPT]
    API --> Market[Yahoo Finance / Alpha Vantage / FMP]
    API --> Snap[SnapTrade broker sync]
    API --> Stripe[Stripe billing — optional]
    API --> Clara[Clara agent — etracker submodule]
```

Data access is purely through `src/lib/db/` — no ORM, parameterized libSQL queries. EUR is the base currency in all storage; display conversion happens at render time. See [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 🧱 Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router, Server Components) |
| Language | TypeScript 5 (strict) |
| Database | [Turso](https://turso.tech) (libSQL / SQLite-compatible) |
| Styling | Tailwind CSS 4 · 4 dashboard themes · dark/light mode |
| Charts | Recharts |
| Auth | bcrypt + jose (JWT) · Google/Apple OAuth · Passkeys |
| AI | OpenAI GPT — analysis, tax assistant, PDF import |
| Market data | Yahoo Finance · Alpha Vantage · FMP · Finnhub · CoinLore |
| Broker sync | SnapTrade (20+ brokerages) |
| Payments | Stripe (optional) |
| Email | Resend |
| Mobile | PWA + Capacitor (iOS, Android) |
| Firmware | PlatformIO + LVGL (ESP32-S3 AMOLED) |
| Hosting | Vercel (serverless) |
| Testing | Vitest (unit) · Playwright (E2E) |

---

## 🚀 Quick start

You need git, Node.js and, recommended, [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
git clone https://github.com/kyberis/stocktracker.git
cd stocktracker
./setup.sh
```

The wizard asks whether to run in **Docker** (every app in its own container, isolated) or directly
with Node.js 22, then a few questions (your admin account, demo data, AI, Clara and Will). It creates
the database from zero and starts trefolio at [http://localhost:3010](http://localhost:3010).
With Docker, `docker compose up -d` and `docker compose down` start and stop it later.
No accounts or keys are needed: it uses a local SQLite file and free Yahoo Finance data.

> 🤖 **Prefer to let an AI do it?** Open this folder in Claude Code, Codex or Cursor and say
> *"install trefolio"*. [`INSTALL_WITH_AI.md`](INSTALL_WITH_AI.md) tells the agent everything
> it needs, including how to connect trefolio to it over MCP afterwards.

Step-by-step guide: [trefolio.com/guide](https://trefolio.com/guide/) ·
Developer guide: [trefolio.com/develop](https://trefolio.com/develop/)

---

## ⚙️ Environment variables

Full reference in [`.env.local.example`](.env.local.example). Minimum to run locally:

<details>
<summary><strong>Core</strong> (required)</summary>

| Variable | Description |
|---|---|
| `STOCKTRACKER_TURSO_DATABASE_URL` | Turso DB URL (`libsql://...`) or `file:local.db` for local SQLite |
| `STOCKTRACKER_TURSO_AUTH_TOKEN` | Turso auth token (leave empty for `file:` URL) |
| `APP_SESSION_SECRET` | 64-char hex for JWTs — `openssl rand -hex 32` |
| `APP_BASE_URL` | Public URL e.g. `http://localhost:3000` |

</details>

<details>
<summary><strong>AI features</strong></summary>

| Variable | Description |
|---|---|
| `STOCKTRACKER_OPENAI_API_KEY` | OpenAI API key — required for AI analysis, PDF import, tax assistant |

</details>

<details>
<summary><strong>Optional integrations</strong></summary>

| Group | Variables |
|---|---|
| Market data (optional) | `STOCKTRACKER_ALPHAVANTAGE_API_KEY` |
| Broker sync | SnapTrade credentials (see `.env.local.example`) |
| Payments (optional, can be removed) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, Stripe price IDs |
| Email | `RESEND_API_KEY`, `RESEND_FROM_ADDRESS` |
| Auth | `GOOGLE_CLIENT_ID/SECRET`, `APPLE_CLIENT_ID/TEAM_ID/KEY_ID/PRIVATE_KEY` |
| Rate limiting | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Observability | `GRAFANA_CLOUD_OTLP_URL`, `GRAFANA_CLOUD_API_TOKEN` |

</details>

---

## ☁️ Deploy to Vercel

```bash
# 1. Create a Turso database
brew install tursodatabase/tap/turso
turso auth signup
turso db create trefolio
turso db show trefolio --url    # → STOCKTRACKER_TURSO_DATABASE_URL
turso db tokens create trefolio  # → STOCKTRACKER_TURSO_AUTH_TOKEN

# 2. Import repo in Vercel dashboard and set env vars
# 3. Push to main — migrations run automatically on deploy
```

For self-hosting on any Node 22+ server: clone, set env vars, `npm run build && npm start`. The app is a standard Next.js app with no Vercel-specific requirements.

---

## 📁 Repo structure

```
src/
  app/
    (app)/          Authenticated dashboard (portfolio, tools, alerts…)
    (marketing)/    Public landing, demo
    api/            REST API routes
  components/       Shared React components
  hooks/            Reusable hooks
  lib/
    api-providers/  Yahoo, Alpha Vantage, FMP, Finnhub, CoinLore, OpenFIGI
    auth/           Sessions, guards, bcrypt, passkeys
    broker-parsers/ 14 CSV broker formats
    db/             Data access layer (one file per feature)
    locales/        35-language i18n
scripts/            Build and maintenance scripts
lilygo-t4s3/        trefolio Leaf firmware (PlatformIO + LVGL) and SDL simulator
ios/ android/       Capacitor native shells
data/               Seed + demo static JSON
knowledge/          Agent knowledge base (specs, design docs, architecture)
external/etracker/  Clara — AI financial-agents submodule (read-only context)
```

---

## 🧪 Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start Next.js dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run db:migrate` | Run DB migrations locally |
| `npm run knowledge:gen` | Regenerate `knowledge/generated/` from schema/crons |
| `npm run knowledge:lint` | Lint the knowledge base for consistency |

---

## 🗺️ Roadmap

- [x] 35-language UI
- [x] EU tax reports (DE, FR, ES, NL, IT)
- [x] SnapTrade broker sync (20+ brokerages)
- [x] Native iOS & Android (Capacitor)
- [x] trefolio Leaf hardware device (ESP32-S3 AMOLED)
- [x] Stock screener
- [x] Net worth tracking
- [ ] More broker sync providers
- [ ] Additional EU tax jurisdictions
- [ ] trefolio Leaf v2 (e-ink variant)

Have an idea? [Open an issue](https://github.com/kyberis/stocktracker/issues/new) — half-formed ideas are welcome too.

---

## 🤝 Contributing

Contributions are welcome — read [CONTRIBUTING.md](./CONTRIBUTING.md) and the [Code of Conduct](./CODE_OF_CONDUCT.md).

Good first contributions:
- 🌍 **New broker CSV parsers** — see `src/lib/broker-parsers/` for examples
- 🐛 **Bug reports** with reproduction steps via [Issues](https://github.com/kyberis/stocktracker/issues)
- 🌐 **Locale improvements** — `src/lib/locales/`
- ⭐ **A star** if this saves you time

Before opening a PR, run:

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

CI enforces the same gates on every PR.

---

## 🙏 Credits

Built on the shoulders of:

- [Next.js](https://nextjs.org) · [React](https://react.dev) · [Vercel](https://vercel.com)
- [Turso](https://turso.tech) · [libSQL](https://github.com/tursodatabase/libsql)
- [Tailwind CSS](https://tailwindcss.com) · [shadcn/ui](https://ui.shadcn.com) · [Lucide](https://lucide.dev)
- [Recharts](https://recharts.org) · [Zod](https://zod.dev) · [Vitest](https://vitest.dev)
- [SnapTrade](https://snaptrade.com) · [Stripe](https://stripe.com) · [Resend](https://resend.com) · [OpenAI](https://openai.com)

---

## Donate

This project is **free**: no paid plans, no subscriptions, no paywalled features. The only way to support it is a voluntary donation. If it's useful to you, **[donate at trefolio.com/donate](https://trefolio.com/donate/)**: pick BTC, ETH or SOL and a fixed or open amount, then scan the QR, open your wallet, or pay from a browser wallet. You can also send directly to these addresses:

| Network | Address |
|---|---|
| Bitcoin (BTC) | `bc1qxgn962xn2lmpuj7fva3p2xch076xceg3zkeaqg` |
| Ethereum (ETH) | `0xb3992DC41E971311C504800c648b6ECF20C2aD8A` |
| Solana (SOL) | `4xwvG5AGm1EESzfjMLPbgA5cdPrvi6KgWZX7p2Rp65Nu` |

Send each coin only on its own network, and double-check the address before sending. Donations are voluntary and don't unlock anything; they help keep the software going.

The codebase still contains optional Stripe billing code (used by the hosted app in the past). The software itself is free: if you download or self-host it, you can leave the Stripe variables unset or remove the billing integration entirely. Donations are for the software, not for access to it.

## 📄 License

[MIT](./LICENSE) — free to use, fork, and self-host.

---

<div align="center">

**[⭐ Star on GitHub](https://github.com/kyberis/stocktracker)** · **[🐛 Report a bug](https://github.com/kyberis/stocktracker/issues/new)** · **[🌐 trefolio.com](https://trefolio.com)**

_Made in Europe 🇪🇺_

</div>
