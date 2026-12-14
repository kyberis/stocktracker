# Install and use trefolio with an AI agent

This file is for AI coding agents (Claude Code, Codex, Cursor and others) opened in this
folder. It tells you what trefolio is and how to get it running for the person you are
helping. People can read it too.

**If the person just cloned this repository, or asks you to "install", "set up", "run" or
"try" trefolio: follow the playbook below.** Offer it yourself if they open the folder
without a clear request. Talk to them in their language.

If they want to change the code instead, read [`AGENTS.md`](AGENTS.md).

## What trefolio is

A free, open-source (MIT), self-hosted portfolio tracker for European investors, with an
AI analyst called Warren. It is a small family of apps:

| App | What it does | Where | Local address |
|---|---|---|---|
| **trefolio** (Warren) | Portfolio: holdings in many currencies (stored in EUR), imports from 14 brokers, dividends, tax reports, screener, alerts, AI analysis | this repo, Next.js 14 + SQLite/Turso | http://localhost:3010 |
| **Clara** (optional) | Personal finance: budget, income, expenses, savings | `external/etracker`, Next.js + PostgreSQL | http://localhost:3001 |
| **Will** (optional) | Notes and reminders, with voice | `external/notetaker`, Next.js + PostgreSQL | http://localhost:3200 |
| **Unified accounts** (advanced) | One login and one MCP token for the three apps (OpenID Connect) | `external/accounts` | http://localhost:3300 |
| **trefolio Leaf** (hardware) | ESP32-S3 desk screen showing the portfolio | `lilygo-t4s3/`, C++/PlatformIO | — |

Market data comes from Yahoo Finance by default (free, no key). Alpha Vantage, Financial
Modeling Prep and Finnhub are optional extras with their own keys. Email is optional (Resend).
AI is optional and can be Vercel AI Gateway or any OpenAI-compatible server, including models
running on the person's own computer (Ollama, LM Studio).

Full documentation: https://trefolio.com/develop/ (technical) and https://trefolio.com/guide/ (step by step).

## Playbook: install it for the person

### 1. Check the computer

```bash
git --version
node -v               # 18+ is enough with Docker; 22 for the direct install
docker info           # Docker installed and running?
```

**Prefer Docker** when it is installed and running: every app runs in its own container,
isolated from the rest of their computer, and nothing else gets installed. Use the direct
install (Node.js 22) when they want to change the code, or have no Docker and don't want it.
If Docker is installed but not running, ask them to open Docker Desktop.

If Node.js is missing, tell them how to install it (https://nodejs.org, or `nvm install 22`
since the repo has `.nvmrc`) and wait.

Also check whether a local AI server is already running, so you can offer it:

```bash
curl -s http://localhost:11434/api/tags   # Ollama: lists installed models
curl -s http://localhost:1234/v1/models   # LM Studio
```

### 2. Ask what they want, in one short message

- **Email** for their administrator account (any address; no email is sent unless they set up Resend).
- **Demo portfolio** to look around, or start empty? (Default: demo.)
- **AI:** none, a local model you found in step 1, OpenAI / OpenRouter (needs a key), or Vercel AI Gateway (needs a key). (Default: the local model if there is one, otherwise none.)
- **Clara and Will** too? (Default: no. They need Docker or PostgreSQL.)

Use the defaults for anything they don't care about. Don't ask about Turso, SnapTrade, market-data
keys or email unless they bring them up: all can be added later in `.env.local`.

**Secrets.** Don't ask them to paste API keys or passwords into the chat if they'd rather not:
they can run `./setup.sh` themselves (it is interactive), or add keys to `.env.local` afterwards.
For the admin password, generate one (`openssl rand -base64 18`), use it only in the setup
command, show it to them once and tell them to change it in their profile.

### 3. Run the installer without questions

`./setup.sh` is interactive. You run it with `--yes`, and the answers come from `SETUP_*`
environment variables:

```bash
SETUP_ADMIN_EMAIL=person@example.com \
SETUP_ADMIN_PASSWORD='generated-password' \
SETUP_ADMIN_NAME='Their name' \
SETUP_DEMO=1 \
SETUP_AI_BASE_URL=http://localhost:11434/v1 SETUP_AI_MODEL=qwen3:14b \
./setup.sh --yes --docker
```

`--docker` builds the containers, creates the databases and starts everything (the first build
takes 5–15 minutes: run it in the background and tell them). For the direct install use
`--native --no-start` instead, then start it as in step 4.

| Variable | Meaning |
|---|---|
| `SETUP_ADMIN_EMAIL`, `SETUP_ADMIN_PASSWORD` | Required. The administrator account (also used for Clara and Will) |
| `SETUP_ADMIN_NAME` | Display name |
| `SETUP_DEMO=1` | Load a demo portfolio into the account |
| `SETUP_TURSO_URL`, `SETUP_TURSO_TOKEN` | Use a Turso cloud database instead of the local SQLite file |
| `SETUP_AI_BASE_URL`, `SETUP_AI_API_KEY`, `SETUP_AI_MODEL` | Any OpenAI-compatible server (Ollama `http://localhost:11434/v1`, LM Studio `http://localhost:1234/v1`, OpenAI `https://api.openai.com/v1`, OpenRouter `https://openrouter.ai/api/v1`). Pick a model with tool calling |
| `SETUP_AI_GATEWAY_KEY` | Vercel AI Gateway key (used when `SETUP_AI_BASE_URL` is empty) |
| `SETUP_ALPHAVANTAGE_KEY`, `SETUP_FMP_KEY`, `SETUP_FINNHUB_KEY` | Optional market-data keys |
| `SETUP_RESEND_KEY`, `SETUP_EMAIL_FROM` | Send email through Resend |
| `SETUP_SNAPTRADE_CLIENT_ID`, `SETUP_SNAPTRADE_CONSUMER_KEY` | Broker sync through SnapTrade |
| `SETUP_CLARA=1`, `SETUP_WILL=1` | Also install Clara / Will |
| `SETUP_POSTGRES_URL_CLARA`, `SETUP_POSTGRES_URL_WILL` | Direct install only: their PostgreSQL URLs. Without them the installer starts PostgreSQL in Docker on port 54329. With `--docker`, PostgreSQL always runs in its own container |

No AI variable means no AI: the tracker works fully, only the AI features are off. Give a local
AI server as `localhost`: with Docker the installer rewrites it to `host.docker.internal`.

The installer writes `.env.local` (and `external/*/.env`), creates the databases from zero, the
admin account and the demo data. If an `.env.local` already exists it is backed up, and its
secrets are reused.

### 4. Start it and check it works

With Docker it is already running (`docker compose ps` lists the containers). For the direct install:

```bash
npm run dev            # trefolio only, port 3010
npm run dev:selfhost   # trefolio + Clara + Will
```

Run it in the background, wait until it answers, then check:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3010/login   # expect 200
```

The first page load compiles and can take ~30 seconds.

### 5. Hand over

Tell them, briefly:

- Open http://localhost:3010 and sign in with the email and the password.
- Their data lives in a Docker volume (direct install: `data/trefolio.db`), or in Turso if chosen.
- With Docker: `docker compose up -d` to start, `docker compose down` to stop, `docker compose logs -f` to see what it does. Direct install: `npm run dev` (or `npm run dev:selfhost`).
- To import a portfolio: *Import* in the app, with the CSV from their broker.
- To change answers later: run `./setup.sh` again, or edit `.env.local` and restart (Docker: `docker compose up -d --build`).

## Use trefolio from the person's own AI (MCP)

trefolio, Clara and Will each run an MCP server at `/api/mcp/user/mcp`. With it, the person's
assistant (you included) can read their portfolio, budget and notes. A few of the tools:

- **trefolio:** `listHoldings`, `getPortfolioSummary`, `getQuotes`, `listTransactions`, `getDividendSummary`, `screenStocks`, `getTaxReport`.
- **Clara:** `getOverview`, `getMonth`, `addExpenseToMonth`, `getSavings`.
- **Will:** `searchNotes`, `createNote`.

The MCP servers accept personal access tokens (`tfp_pat_…`), which are issued by the **unified
accounts** server. So this needs one extra step that the installer doesn't do yet: set up
`external/accounts` as described in https://trefolio.com/guide/#unified-accounts. Then the person
creates a token in *Developer* on their accounts server, and you connect:

**Claude Code**

```bash
claude mcp add --transport http trefolio http://localhost:3010/api/mcp/user/mcp --header "Authorization: Bearer tfp_pat_..."
claude mcp add --transport http clara    http://localhost:3001/api/mcp/user/mcp --header "Authorization: Bearer tfp_pat_..."
claude mcp add --transport http will     http://localhost:3200/api/mcp/user/mcp --header "Authorization: Bearer tfp_pat_..."
```

**Codex** (`~/.codex/config.toml`; export the token as `TREFOLIO_TOKEN`)

```toml
[mcp_servers.trefolio]
url = "http://localhost:3010/api/mcp/user/mcp"
bearer_token_env_var = "TREFOLIO_TOKEN"
```

**Cursor** (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "trefolio": { "url": "http://localhost:3010/api/mcp/user/mcp", "headers": { "Authorization": "Bearer tfp_pat_..." } } } }
```

Then they can ask things like *"What are my five largest holdings and how did they do this month?"*

Inside the app, Warren (the built-in analyst) also consults Clara and Will when all three run with
unified accounts.

## The desk device (optional)

If they have a LilyGO T4-S3 board: `cd lilygo-t4s3 && pio run -e lilygo-t4-s3 --target upload`
(needs PlatformIO). On first start it opens a Wi-Fi network `trefolio-XXXX`; at
`http://192.168.4.1` they choose their Wi-Fi and type the server address, which is this computer's
LAN address (for example `http://192.168.1.20:3010`). The Docker install already listens on the
network; for the direct install start trefolio with `npm run dev -- -H 0.0.0.0`. Details: https://trefolio.com/develop/#devices

## When something fails

| Symptom | What to do |
|---|---|
| `node: command not found` or wrong version | Install Node.js 22, open a new terminal |
| `npm ci` fails building native modules | Usually the wrong Node major; check `node -v` |
| Port 3010 already in use | Another trefolio or app is running; stop it or `npm run dev -- -p 3011` |
| "Docker is not running" | Open Docker Desktop and wait until it is running, then run the installer again |
| A container keeps restarting | `docker compose logs <service>` shows why (usually a value in `.env.local` or `external/*/.env`) |
| Can't sign in | Make sure the email/password are the ones used in setup; `npm run db:create-admin` with `ADMIN_EMAIL` and `ADMIN_PASSWORD` resets them |
| AI says it is not configured | Check `AI_PROVIDER`, `AI_BASE_URL` and `AI_MODEL` in `.env.local`, and that the local AI server is running |
| Clara/Will database errors (direct install) | Is Docker running? `docker compose -f dev/selfhost/docker-compose.yml up -d` |
| Start over with an empty database | Docker: `docker compose down -v`, then the installer again. Direct: `./setup.sh --reset-db`. Both delete the data |

## Rules for agents working in this repo

- Never commit `.env.local`, `external/*/.env` or anything in `data/*.db`: they hold the person's secrets and portfolio.
- trefolio is not a financial advisor. When you talk about their portfolio, give information, not investment advice.
- Do not send their portfolio data to any service they didn't choose.
