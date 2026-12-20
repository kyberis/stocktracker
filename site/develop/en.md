# Developer guide

This page is for people who want to run, change or extend trefolio. It explains how the code is organised, how to install everything with one command, which providers it can use, and the tools that come built in: AI with your own models, MCP servers, feature flags, A/B tests, analytics, an admin panel and firmware for two desk devices.

If you only want to use trefolio, the [setup guide](/guide/) is shorter.

## What's in the project {#architecture}

trefolio is a set of small apps that work alone and get better together. Every one is open source.

| Project | What it does | Stack | Repository |
|---|---|---|---|
| **trefolio** (with the AI analyst **Warren**) | Portfolio tracker: holdings in many currencies, imports from 14 brokers, dividends, tax reports, screener, alerts, AI analysis | Next.js 14 (App Router), TypeScript, SQLite / Turso (libSQL) | [kyberis/stocktracker](https://github.com/kyberis/stocktracker) |
| **Clara** | Personal finance assistant: monthly budget, income, expenses, savings | Next.js, Prisma, PostgreSQL | [kyberis/etracker](https://github.com/kyberis/etracker) |
| **Will** | Notes and reminders assistant, with voice | Next.js, Prisma, PostgreSQL | [kyberis/notetaker](https://github.com/kyberis/notetaker) |
| **Unified accounts** | One login and one access token for all the apps (OpenID Connect) | Next.js, SQLite | [kyberis/trefolio-accounts](https://github.com/kyberis/trefolio-accounts) |
| **agent-os** | The AI runtime the apps share: model routing, tools, quotas | TypeScript, no runtime dependencies | [kyberis/agent-os](https://github.com/kyberis/agent-os) |
| **trefolio Leaf** | Firmware for an AMOLED desk screen that shows your portfolio | C++, PlatformIO, LVGL | [`lilygo-t4s3/`](https://github.com/kyberis/stocktracker/tree/main/lilygo-t4s3) in the main repository |
| **Crypto Wallet Leaf** | Firmware for a desk screen that shows your crypto wallets, plus a USB configurator | C++, PlatformIO, LVGL | [kyberis/cryptotracker](https://github.com/kyberis/cryptotracker) |

Clara, Will and unified accounts are included in the main repository as git submodules under `external/`, so one clone has everything.

Inside the main repository:

```text
src/app/          pages and API routes (src/app/api/cron/* are the scheduled jobs)
src/lib/          domain logic: db/, ai/, broker-parsers/, api-providers/, mcp/, auth/
src/locales/      interface text in 35 languages
scripts/          setup wizard, migrations, maintenance scripts
lilygo-t4s3/      trefolio Leaf firmware and its desktop simulator
site/             this website (static, built separately)
knowledge/        design notes and one spec per feature: start here before a big change
external/         Clara, Will and unified accounts (git submodules)
```

Some rules hold everywhere: money is stored in euros and converted only for display; data from outside (providers, CSV files) is checked with Zod when it comes in; anything experimental goes behind a feature flag.

## Install with the wizard {#install}

You need **git** and **Node.js** (22 to run the apps directly; any version from 18 is enough to run the wizard with Docker). **Docker Desktop** is recommended.

```bash
git clone https://github.com/kyberis/stocktracker.git
cd stocktracker
./setup.sh
```

On Windows, run `node scripts/setup.mjs` instead of `./setup.sh`.

The wizard asks one question at a time and explains each one:

0. **Docker or direct.** With Docker, every app runs in its own container (see [Docker](#docker) below). Directly, the apps run on your computer with Node.js, which is better for changing the code.
1. **Your administrator account**: name, email and password. The administrator can use every feature with no limits.
2. **Demo portfolio**: load an example portfolio, or start empty.
3. **Database**: a local SQLite file (the default, nothing to set up) or a Turso database in the cloud.
4. **AI**: Vercel AI Gateway, OpenAI, Ollama, LM Studio, OpenRouter, any other OpenAI-compatible server, or no AI.
5. **Market data**: Yahoo Finance works with no key. You can add keys for Alpha Vantage, Financial Modeling Prep and Finnhub now or later.
6. **Email**: none, or Resend.
7. **Broker sync**: SnapTrade keys, if you have them.
8. **Clara?** and then **Will?**: install the finance and notes assistants too. They need PostgreSQL: with Docker it comes in its own container; directly, the wizard can start one in Docker or use a database you give it.

Then it does the work for you:

- writes `.env.local` (and `external/etracker/.env`, `external/notetaker/.env`), with new random secrets, and keeps a dated backup of any file it replaces;
- installs the dependencies;
- **creates the database from zero** (`npm run db:migrate`) and your administrator account (`npm run db:create-admin`);
- for Clara and Will, creates their databases and the same administrator account;
- starts everything.

| App | Address |
|---|---|
| trefolio | http://localhost:3010 |
| Clara | http://localhost:3001 |
| Will | http://localhost:3200 |
| PostgreSQL (Docker) | localhost:54329 |

Run `./setup.sh` again at any time to change your answers. It keeps a backup of your current `.env.local` and reuses its secrets, so existing sessions stay valid.

**Options:**

| Command | What it does |
|---|---|
| `./setup.sh --docker` / `--native` | Skip the first question: run in Docker, or directly with Node.js |
| `./setup.sh --no-start` | Configure and create the databases, but don't start the apps |
| `./setup.sh --reset-db` | Direct install only: delete the local SQLite database and create an empty one. Your data is lost |
| `./setup.sh --yes` | No questions: takes the answers from `SETUP_*` environment variables, for scripts and CI. `./setup.sh --help` lists them |
| `npm run dev:selfhost` | Start trefolio, Clara and Will together later |

### Docker {#docker}

`docker-compose.yml` at the root defines four services, each built from source on your computer:

| Service | Image | Port | Data |
|---|---|---|---|
| `trefolio` | `Dockerfile` | 3010 (open to your network, so a Leaf can reach it) | SQLite in the `trefolio-data` volume |
| `clara` (profile `clara`) | `docker/clara.Dockerfile`, from `external/etracker` | 127.0.0.1:3001 | PostgreSQL |
| `will` (profile `will`) | `docker/will.Dockerfile`, from `external/notetaker` | 127.0.0.1:3200 | PostgreSQL |
| `postgres` (with Clara or Will) | `postgres:16-alpine` | not published | `postgres-data` volume |

The apps run as production builds (`next start`). Each one brings its database schema up to date when it starts, so updating is `git pull && git submodule update && docker compose up -d --build`.

Configuration is the same files as the direct install: `.env.local` for trefolio and `external/*/.env` for Clara and Will, passed to the containers with `env_file`. The wizard writes them with Docker addresses: the apps reach each other by service name (`http://clara:3001`), and an AI server on your computer through `host.docker.internal` (for example `http://host.docker.internal:11434/v1` for Ollama). A `.env` file next to `docker-compose.yml` lists the optional apps in `COMPOSE_PROFILES` and the Clara address your browser uses.

| Command | What it does |
|---|---|
| `docker compose up -d` | Start everything |
| `docker compose down` | Stop (data is kept) |
| `docker compose logs -f trefolio` | Follow one app's log |
| `docker compose up -d --build` | Rebuild after changing `.env.local` or the code |
| `docker compose exec trefolio sh` | Open a shell inside the trefolio container |
| `docker compose down -v` | Stop and **delete all data** |

**Without the wizard:** copy `.env.local.example` to `.env.local`, fill it in, then run `npm install`, `npm run db:migrate`, `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=… npm run db:create-admin` and `npm run dev`. Every variable is explained in [`.env.local.example`](https://github.com/kyberis/stocktracker/blob/main/.env.local.example).

> **No default password.** A self-hosted install made by the wizard sets `DISABLE_DEFAULT_ADMIN=true`, so the old `admin` / `admin` account is never created.

## Use your own AI models {#ai}

All the AI features (Warren's chat, PDF and photo imports, digests, Clara and Will) go through one setting. You can use the Vercel AI Gateway, or any server that speaks the OpenAI API: OpenAI itself, OpenRouter, or models on your own computer with Ollama or LM Studio.

```bash
# Vercel AI Gateway (default). On Vercel no key is needed; on your computer:
AI_GATEWAY_API_KEY=...

# Any OpenAI-compatible server:
AI_PROVIDER=openai-compatible
AI_BASE_URL=http://localhost:11434/v1   # Ollama. LM Studio: http://localhost:1234/v1
AI_API_KEY=                             # empty for local servers
AI_MODEL=qwen3:14b                      # optional: use this model for everything
```

| Provider | `AI_BASE_URL` | Key |
|---|---|---|
| Ollama | `http://localhost:11434/v1` | none |
| LM Studio | `http://localhost:1234/v1` | none |
| OpenAI | `https://api.openai.com/v1` | yes |
| OpenRouter | `https://openrouter.ai/api/v1` | yes |

Good to know:

- Choose a model that supports **tool calling**. Warren uses tools to read your portfolio.
- Without `AI_MODEL`, each feature asks for its usual model (for example `openai/gpt-4o-mini`). OpenAI and OpenRouter understand those names; local servers need `AI_MODEL`.
- Voice (speech to text and text to speech) needs a server with `/audio` endpoints, such as OpenAI. It always uses the audio model, not `AI_MODEL`.
- The same four variables work in trefolio, Clara and Will. The shared code lives in [agent-os](https://github.com/kyberis/agent-os) (`resolveLlmEndpoint`).

## Data providers {#providers}

**Market data.** trefolio uses **Yahoo Finance** by default for stock, ETF and fund prices, history and currency rates. It's free and needs no key. If you want more, these are already built in and you only add a key:

| Provider | What it adds | Variable | Plans |
|---|---|---|---|
| **Alpha Vantage** | Extra quotes and the ex-dividend calendar | `STOCKTRACKER_ALPHAVANTAGE_API_KEY` | Free key with low limits, paid plans |
| **Financial Modeling Prep** | Company fundamentals, earnings and economic calendars, the moat analysis | `FMP_API_KEY` | Free plan, paid plans |
| **Finnhub** | News about your holdings | `FINNHUB_API_KEY` | Free plan, paid plans |
| FRED | Economic indicators | `FRED_API_KEY` | Free |
| OpenFIGI | Find tickers from ISIN codes | `OPENFIGI_API_KEY` | Works without a key; free key for higher limits |
| CoinLore | Crypto prices | none | Free |
| Tavily | Web search for AI earnings digests | `TAVILY_API_KEY` | Free tier, paid plans |

Each provider sits in its own file in `src/lib/api-providers/`, behind a shared interface. To add one, copy an existing provider.

**Brokers.** CSV and PDF imports for 14 brokers (DEGIRO, Interactive Brokers, Trading 212, Revolut, Trade Republic, Nordnet and others) live in `src/lib/broker-parsers/`, one parser per broker with tests. Automatic sync with brokers uses **SnapTrade** (`SNAPTRADE_CLIENT_ID`, `SNAPTRADE_CONSUMER_KEY`).

**Other optional services:** Turso (cloud database), Upstash Redis (rate limiting), Cloudflare Turnstile (bot protection on sign-up), Google and Apple sign-in, Telegram (talk to Warren from Telegram), Web Push. The [setup guide](/guide/#extras) explains each.

## Email is optional {#email}

trefolio works fully without email. Whether it sends email is part of the configuration:

- **No email** (the wizard's default): the wizard turns off the weekly and market digests. Your administrator account is created already verified. Turn on `REGISTRATION_REQUIRES_APPROVAL` if other people will sign up, and approve them in the admin panel.
- **With email:** create a key at [Resend](https://resend.com), verify your domain, and set `RESEND_API_KEY` and `RESEND_FROM_ADDRESS`. trefolio then sends account verification, password reset, price alerts and digests. Each email type can be turned on or off in **Admin → Email flows**.

Email templates are in `src/lib/email-i18n/`, translated like the rest of the interface.

## MCP: every app talks to your AI, and to each other {#mcp}

This is the server you host yourself; `mcp.trefolio.com` is a separate hosted service with pay-per-call tax tools.

This is one of the most powerful parts of trefolio. **trefolio, Clara and Will each run an MCP server**, so any MCP client (Claude Desktop, Claude Code, Cursor, ChatGPT and others) can use your data, and the apps' own agents consult each other.

| App | MCP address | Some of the tools |
|---|---|---|
| trefolio (Warren) | `/api/mcp/user/mcp` | `listPortfolios`, `listHoldings`, `getPortfolioSummary`, `getQuotes`, `listTransactions`, `getDividendSummary`, `screenStocks`, `getTaxReport`, `getMoatEvaluation`, `getPortfolioNews` |
| Clara | `/api/mcp/user/mcp` | `getOverview`, `getMonth`, `addExpenseToMonth`, `markLinePaid`, `getSavings`, `addSavingsMovement`, `getYearTimeline`, `createEvent` |
| Will | `/api/mcp/user/mcp` | `listRecentNotes`, `searchNotes`, `getNote`, `createNote` |

**One token for all three.** With unified accounts (next section), you create one personal access token (`tfp_pat_…`) and it works on every app. Add all three to Claude Code:

```bash
TOKEN=tfp_pat_YOUR_TOKEN
claude mcp add --transport http trefolio http://localhost:3010/api/mcp/user/mcp --header "Authorization: Bearer $TOKEN"
claude mcp add --transport http clara    http://localhost:3001/api/mcp/user/mcp --header "Authorization: Bearer $TOKEN"
claude mcp add --transport http will     http://localhost:3200/api/mcp/user/mcp --header "Authorization: Bearer $TOKEN"
```

Now one conversation can mix them: *"How much did I save this month in Clara, how much of it could go into my trefolio portfolio, and write a note in Will to buy on Friday."*

**The agents also talk to each other.** In trefolio's **Office** (`/office`), Warren can ask Clara for your savings and ask Will for your notes, then propose a plan. Every step waits for you to press *Confirm*. Clara can ask Warren about your investments in the same way. These calls are server to server (`/api/internal/office/*`), signed with `IDP_SERVICE_TOKEN`, and they find the right user through unified accounts.

Tools are defined in `src/lib/mcp/` (trefolio) and in `src/lib/mcp/` of each sister app. The [MCP spec](https://github.com/kyberis/stocktracker/blob/main/knowledge/product-specs/trefolio-mcp-user.md) has every tool and its scope.

## Unified accounts (advanced) {#unified-accounts}

Unified accounts is a small OpenID Connect server (`external/accounts`, port 3300). It gives your people one login for trefolio, Clara and Will, and it issues the personal tokens the MCP servers accept. It's only needed for single sign-on, MCP, and the agents consulting each other. Each app also works alone with its own login.

Setup step by step: [setup guide, section 7](/guide/#unified-accounts), and in more depth the [unified accounts design note](https://github.com/kyberis/stocktracker/blob/main/knowledge/design-docs/unified-accounts-and-billing.md).

## Built-in product tools {#product-tools}

trefolio comes with the tools a product team uses every day. They all work on a self-hosted install, with no outside service.

**Admin panel** (`/admin`, only for emails in `TREFOLIO_ADMIN_EMAILS`): users and their plans, registration approval, AI usage logs and quotas, email flows, scheduled job runs, engagement reports.

**Feature flags.** Flags are declared in code, and the admin can turn them on per user in **Admin → Feature flags**. In code: `getFeatureFlag()` on the server, `useFeatureFlag()` in React. New and experimental work goes behind a flag.

**A/B tests.** Experiments have two or more variants. Each signed-in user gets a variant and keeps it. The results page joins each variant to the conversion events you chose. Create one from the command line:

```bash
npx tsx scripts/create-experiment.ts --key new_onboarding --name "New onboarding" \
  --variants control:50,treatment:50 --metrics holding_add,import_completed
```

Then start it and watch the results in **Admin → Experiments**.

**Analytics and tracking.** Product events are stored in your own database (`analytics_events`), with no personal data, through one `track(name, payload)` helper. **Admin → Analytics** shows funnels and usage. If you also want Google Analytics, set `NEXT_PUBLIC_GA_MEASUREMENT_ID`. Leave it empty and nothing leaves your server.

**AI quotas.** Each plan has a monthly AI budget, counted per user and per feature. Administrators have no limit. Change a user's plan in **Admin → Users**; no payment is involved.

**Scheduled jobs.** Price refresh, alerts, snapshots and digests live in `src/app/api/cron/*`, are listed in `src/lib/cron-registry.ts` and scheduled in `vercel.json`. On Vercel they run by themselves. On your own server, call them with any scheduler and `Authorization: Bearer $CRON_SECRET`.

**Also:** release notes (`src/lib/release-notes.ts`), 35 interface languages, a demo mode, and iOS and Android apps (Capacitor, in `ios/` and `android/`).

## Devices: trefolio Leaf and Crypto Wallet Leaf (C++) {#devices}

Both devices use the **LilyGO T4-S3** (ESP32-S3 with a 2.41" AMOLED screen). The firmware is C++ with the Arduino framework and the LVGL graphics library, built with **PlatformIO**.

**What you need:** the board, a USB-C *data* cable, and [PlatformIO](https://platformio.org/install), either the VS Code extension or the command line (`pip install platformio`).

### trefolio Leaf

Shows your trefolio portfolio. It needs your trefolio server.

```bash
cd lilygo-t4s3
pio run -e lilygo-t4-s3 --target upload   # build and flash
pio device monitor                         # see the logs (115200 baud)
```

If the board isn't detected: hold **BOOT**, press and release **RESET**, release **BOOT**, and try again.

**Point it at your server.** The device has no default server. Choose one of these:

1. **Setup portal:** on first start the Leaf creates a Wi-Fi network called `trefolio-XXXX`. Join it, open `http://192.168.4.1`, choose your Wi-Fi, and enter your *trefolio server URL*. Use your computer's address on your network (for example `http://192.168.1.20:3010`) or your public address (`https://portfolio.example.com`).
2. **USB:** while the device is in setup mode, type `SERVER http://192.168.1.20:3010` in `pio device monitor`.
3. **When you build:** add `-DTRE_API_BASE_URL=\"http://192.168.1.20:3010\"` to `build_flags` in `platformio.ini`.

`http://` addresses work on your local network. `https://` addresses are checked against the Let's Encrypt root certificate in `src/certs.h`. Vercel and most hosts use it; if yours doesn't, add your root certificate there.

> **Running trefolio on your computer?** Start it with `npm run dev -- -H 0.0.0.0` so other devices on your network can reach it.

To change the address later, choose **Unlink** in the device's settings: it restarts in setup mode.

**Pair it.** In trefolio, open **Profile → Widget & devices**, create a pairing code, and type it in the portal or on the device.

**Other build targets** in `platformio.ini`:

| Target | What it's for |
|---|---|
| `lilygo-t4-s3` | The real firmware |
| `simulator` | Runs the interface on your computer in a window (needs `brew install sdl2`). `pio run -e simulator && .pio/build/simulator/program --mock` uses sample data. Use `--token CODE` with a running trefolio |
| `hello`, `display-test`, `display-cycle`, `text-demo` | Hardware checks for the screen |
| `bare-serial`, `bare-serial-nopsram` | The smallest program, for a board that won't start |

**Wi-Fi without the portal (development):** copy `src/wifi_preset_secret.example.h` to `src/wifi_preset_secret.h` and put your network in it. The file is ignored by git.

**Updates over Wi-Fi.** The Leaf asks your server for new firmware. Publish a version by setting `FIRMWARE_LATEST_VERSION`, `FIRMWARE_LATEST_URL`, `FIRMWARE_LATEST_SHA256` and `FIRMWARE_LATEST_SIZE` in trefolio. See the [firmware update guide](https://github.com/kyberis/stocktracker/blob/main/docs/FIRMWARE_OTA_GUIDE.md).

### Crypto Wallet Leaf

Shows your BTC, ETH and SOL wallets. It works on its own, with no trefolio server, and uses only your *public* addresses.

```bash
git clone https://github.com/kyberis/cryptotracker.git
cd cryptotracker
pio run -e t4-s3 -t upload
cd configurator && node start.mjs        # opens http://localhost:5177
```

The configurator connects over USB from Chrome, Edge, Brave or Opera on a computer. There you set the Wi-Fi, your addresses, the currency, price alerts, and the Bluetooth lock that hides the amounts when your phone is away. The [README](https://github.com/kyberis/cryptotracker#readme) has the details.

## Deploy {#deploy}

**On Vercel** (recommended): import your fork, set the variables from your `.env.local` in *Settings → Environment Variables*, and use Turso for the database. The scheduled jobs and the AI Gateway work with no extra setup. Clara and Will are separate Vercel projects, each with its own PostgreSQL (Neon or similar). The [setup guide](/guide/#deploy) goes step by step.

**On your own server:** `npm ci && npm run build && npm start` (Node.js 22). Use Turso or keep the SQLite file on a persistent disk, put a reverse proxy with HTTPS in front (Caddy is in `dev/`), and call the scheduled jobs with cron as described above.

## Contributing {#contributing}

```bash
npm test             # unit tests (Vitest)
npm run prepr        # lint, feature checks, knowledge base check and personal-data check
npm run pii:check    # make sure no real emails or home folders are committed
```

Before a big change, read [`AGENTS.md`](https://github.com/kyberis/stocktracker/blob/main/AGENTS.md) and the spec for the feature in `knowledge/product-specs/`. A new feature gets a new spec. Pull requests are welcome on GitHub.
