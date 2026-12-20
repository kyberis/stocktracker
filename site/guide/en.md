# Setup guide

This guide takes you from zero to your own trefolio, step by step. You don't need to be a developer: if you can copy and paste, you can do this. Each part says what it's for, so you can stop when you have what you need.

> **The short version:** steps 1 and 2 give you a working portfolio tracker. Everything after that is optional.

## What you need first {#before-you-start}

| You need | Why | Cost |
|---|---|---|
| **Docker Desktop** (recommended) | Runs trefolio in its own isolated containers | Free for personal use — [docker.com](https://www.docker.com/products/docker-desktop/) |
| **Node.js** | Runs the setup wizard (and trefolio itself, if you skip Docker) | Free — [nodejs.org](https://nodejs.org) (pick the version that starts with 22) |
| A **GitHub** account | To download and keep your own copy of the code | Free — [github.com](https://github.com) |
| A **Vercel** account | To put trefolio on the internet | Free plan is enough — [vercel.com](https://vercel.com) |
| A **Turso** account | Your database (where your portfolio is stored) | Free plan is enough — [turso.tech](https://turso.tech) |

Everything else in this guide (AI, broker sync, email, devices…) is optional and has its own section.

**How to open a terminal:** on Mac, open the *Terminal* app. On Windows, open *PowerShell*. Every grey box with commands in this guide goes there: copy it, paste it, press Enter.

## 1. Install it on your computer (5 minutes) {#run-locally}

One command asks you a few questions and leaves trefolio running on your computer with its own database. No accounts or keys needed.

```bash
git clone https://github.com/kyberis/stocktracker.git
cd stocktracker
./setup.sh
```

(On Windows: `node scripts/setup.mjs`.)

The first question is **how to run it**:

- **In Docker (recommended).** trefolio, Clara, Will and their database each run in their own container, isolated from the rest of your computer. Nothing else gets installed, and your data lives in Docker volumes. The first build takes 5–15 minutes.
- **Directly with Node.js 22.** Faster to start and best if you want to change the code.

Then the wizard asks for your administrator email and password, whether you want a demo portfolio, which AI to use (or none), optional market-data keys, whether to send email, and whether to install **Clara** and **Will** too. It creates the database from zero, creates your account and starts trefolio. Press Enter to accept the suggested answer to any question.

Open **http://localhost:3010** and sign in with the email and password you chose.

| | With Docker | Directly with Node.js |
|---|---|---|
| Your data | Docker volume `trefolio_trefolio-data` | File `data/trefolio.db` |
| Start | `docker compose up -d` | `npm run dev` (`npm run dev:selfhost` with Clara and Will) |
| Stop | `docker compose down` | Ctrl+C |
| See what it's doing | `docker compose logs -f` | In the terminal |
| After changing `.env.local` or updating the code | `docker compose up -d --build` | Restart it |

> **Plans and limits.** Every feature is available to every user, but storage limits depend on the user's plan (for example, the Free plan allows up to 100 holdings and 1 portfolio). Your administrator account has no limits. To raise someone else's, open **Admin** (`/admin`) → **Users** and set their plan to *Pro* or *Wealth*. No payment is involved.

>
> **Prefer to let an AI do it?** Open the folder in Claude Code, Codex or Cursor and say *"install trefolio"*. The file `INSTALL_WITH_AI.md` tells the agent everything it needs.

> **"command not found: node"?** Node.js isn't installed. Install it from [nodejs.org](https://nodejs.org) and open a new terminal.
> **"Docker is not running"?** Open Docker Desktop and wait until it says it's running, then run `./setup.sh` again.
> **The wizard says your Node.js is too old?** Check with `node -v`. It must start with `v22`.

Want to know everything the wizard does, or do it by hand? See the [developer guide](/develop/#install).

## 2. Put it online with Vercel {#deploy}

This gives you your own trefolio on the internet, at an address like `https://my-trefolio.vercel.app`, that you can open from your phone.

### 2.1 Make your own copy of the code

Go to [github.com/kyberis/stocktracker](https://github.com/kyberis/stocktracker) and click **Fork** (top right). You now have your own copy, which you can change without affecting anyone.

### 2.2 Create your database (Turso)

1. Sign up at [turso.tech](https://turso.tech) and create a database (any name, for example `trefolio`). Pick the region closest to you.
2. On the database page, copy the **URL**. It starts with `libsql://`.
3. Create a **token** (button *Create token* or *Generate token*) and copy it. It's a long text: keep it secret, it's the key to your database.

You don't need to create any tables: trefolio creates them the first time it starts.

### 2.3 Create two secret passwords

trefolio needs two random secrets. Generate each one by running this in the terminal (run it twice, you get a different value each time):

```bash
openssl rand -hex 32
```

On Windows without `openssl`, use any password generator and make a random text of 64 letters and numbers.

### 2.4 Make the scheduled jobs fit Vercel's free plan

trefolio refreshes prices and sends alerts with scheduled jobs ("crons"). Vercel's free plan (Hobby) only allows jobs that run **once a day**; the default setup runs some every 15 minutes, and Vercel refuses to deploy it with the message *"Hobby accounts are limited to daily cron jobs"*.

If you'll use the free plan, run this once in your `stocktracker` folder, then commit and push the change to your fork:

```bash
node scripts/vercel-hobby-crons.mjs
git add vercel.json
git commit -m "Use daily crons for Vercel Hobby"
git push
```

Prices still update whenever you open the app; only the background refresh becomes daily. If you're on Vercel Pro, skip this step.

### 2.5 Import the project in Vercel

1. In [vercel.com/new](https://vercel.com/new), choose your fork of **stocktracker** and click *Import*.
2. Leave the build settings as they are (Vercel detects Next.js).
3. Open **Environment Variables** and add these:

| Name | Value |
|---|---|
| `STOCKTRACKER_TURSO_DATABASE_URL` | The Turso URL (`libsql://…`) |
| `STOCKTRACKER_TURSO_AUTH_TOKEN` | The Turso token |
| `APP_SESSION_SECRET` | Your first secret from step 2.3 |
| `CRON_SECRET` | Your second secret from step 2.3 |
| `APP_BASE_URL` | Your Vercel address, e.g. `https://my-trefolio.vercel.app` (you can fix it after the first deploy) |
| `REGISTRATION_REQUIRES_APPROVAL` | `false` |
| `TREFOLIO_ADMIN_EMAILS` | Your email |

4. Click **Deploy** and wait a few minutes. When it finishes, open your address, sign up with your email, and you're done.

> **Important — don't set `IDP_CLIENT_SECRET`** unless you run your own accounts server (section 7). If it's empty, trefolio uses its own built-in login, which is what you want for a personal install.

**Your own domain (optional):** in the Vercel project, go to *Settings → Domains*, add your domain and follow the instructions. Then change `APP_BASE_URL` to it and redeploy.

## 3. Where the market data comes from {#market-data}

trefolio works out of the box with free sources that need no key. Add keys only for the extras you want. All of them go in Vercel → *Settings → Environment Variables* (or in `.env.local` on your computer). After adding a variable in Vercel, **redeploy** (Deployments → ⋯ → Redeploy) so it takes effect.

| If you want… | Provider | Variable | Key needed? |
|---|---|---|---|
| Stock, ETF and fund prices, history, currency rates | Yahoo Finance | — | No, works by default |
| Crypto prices | CoinLore | — | No, works by default |
| Find tickers from ISIN codes | OpenFIGI | `OPENFIGI_API_KEY` | Optional (higher limits). Free at [openfigi.com](https://www.openfigi.com/api) |
| News about your holdings | Finnhub | `FINNHUB_API_KEY` | Yes, free at [finnhub.io](https://finnhub.io) |
| Economic indicators (rates, inflation…) | FRED | `FRED_API_KEY` | Yes, free at [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) |
| Company fundamentals and calendars | Financial Modeling Prep | `FMP_API_KEY` | Yes, free plan at [financialmodelingprep.com](https://site.financialmodelingprep.com/developer) |
| Extra market data and ex-dividend calendar | Alpha Vantage | `STOCKTRACKER_ALPHAVANTAGE_API_KEY` | Yes, free key at [alphavantage.co](https://www.alphavantage.co/support/#api-key) |
| Web search for AI earnings digests | Tavily | `TAVILY_API_KEY` | Optional, at [tavily.com](https://tavily.com) |

**Recommended for most people:** Finnhub + FRED. They're free and cover news and the economy.

## 4. Importing your portfolio {#import}

You have three ways to get your positions in. Go to **Import** in the app.

### 4.1 CSV file from your broker (free, recommended)

Download the transactions or positions export from your broker's website and upload it in *Import*. trefolio recognises these formats automatically:

Charles Schwab · DEGIRO · eToro · Fidelity · Firstrade · Freetrade · Interactive Brokers · MyInvestor · Nordnet · Questrade · Revolut · tastytrade · Trade Republic · Trading 212 · Wealthsimple.

If your broker isn't on the list, use *Download Excel template* on the import page, fill it in and upload it, or add positions by hand with *Add*.

### 4.2 PDF statements (needs AI)

Upload a PDF statement and the AI reads the positions for you. Needs the AI setup from section 5.

### 4.3 Automatic broker sync through an API (SnapTrade)

If you want your positions to update by themselves, trefolio connects to 20+ brokers through **SnapTrade**:

1. Create an account at [dashboard.snaptrade.com](https://dashboard.snaptrade.com) and open the **API key** page.
2. Copy the **Client ID** and the **Consumer Key**.
3. Add them as variables: `SNAPTRADE_CLIENT_ID` and `SNAPTRADE_CONSUMER_KEY`. Redeploy.
4. In the app, go to *Import*, click **Connect Brokerage** and log in to your broker in the window that opens.

Check SnapTrade's pricing for the number of connections you'll use. trefolio disconnects connections that haven't been used for 30 days, so idle accounts don't keep costing you.

## 5. AI features (Warren) {#ai}

The AI analyst (chat about your portfolio, PDF import, digests, screening) can use the AI you prefer. The wizard asks; you can also set it in `.env.local`.

- **Vercel AI Gateway** (models from OpenAI, Anthropic, Google and others with one key). On Vercel, open your dashboard → *AI Gateway* and turn it on: your deployed trefolio authenticates by itself. On your computer, create a key in *AI Gateway → API Keys* and set `AI_GATEWAY_API_KEY=…`. Vercel includes a small free monthly credit; after that you pay per use.
- **Your own models or another provider:** any server that speaks the OpenAI API, such as Ollama or LM Studio on your computer, OpenAI or OpenRouter:

```bash
AI_PROVIDER=openai-compatible
AI_BASE_URL=http://localhost:11434/v1   # Ollama
AI_MODEL=qwen3:14b
AI_API_KEY=                             # only if your provider needs one
```

Pick a model that supports tool calling. The [developer guide](/develop/#ai) has more examples.

## 6. Email, login options and notifications {#extras}

All optional. trefolio works without them.

| Feature | What to do | Variables |
|---|---|---|
| **Emails** (verification, price alerts, digests) | Create an account at [resend.com](https://resend.com), verify your domain, create an API key | `RESEND_API_KEY`, `RESEND_FROM_ADDRESS` (e.g. `trefolio <noreply@yourdomain.com>`) |
| **Sign in with Google** | In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an OAuth client. Redirect URI: `https://YOUR-ADDRESS/api/auth/google/callback` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Sign in with Apple** | In [Apple Developer](https://developer.apple.com) create a Services ID. Redirect URI: `https://YOUR-ADDRESS/api/auth/apple/callback` | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` |
| **Bot protection on sign-up** | Create a widget at [Cloudflare Turnstile](https://dash.cloudflare.com/turnstile) | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |
| **Faster rate limiting** | Create a free Redis database at [upstash.com](https://console.upstash.com) | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| **Warren on Telegram** | Create a bot with [@BotFather](https://t.me/BotFather), then run `PUBLIC_BASE_URL=https://YOUR-ADDRESS npx tsx scripts/telegram-set-webhook.ts` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` |
| **Browser push notifications** | Run `npx web-push generate-vapid-keys` and paste the two keys | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (e.g. `mailto:you@example.com`) |

**Payments (Stripe):** leave all `STRIPE_*` variables empty. They belong to the old hosted service; trefolio is free and works fully without them.

The full list of variables, with comments, is in [`.env.local.example`](https://github.com/kyberis/stocktracker/blob/main/.env.local.example).

## 7. One login for Warren, Clara and Will (unified accounts) {#unified-accounts}

Do this only if you want to run **more than one** of the apps (Warren = trefolio, Clara, Will) and use the same account in all of them, plus one AI token that works everywhere. For a single trefolio, skip it.

The piece that makes this work is **trefolio accounts**, your own login server ("identity provider"). Each app sends you there to log in, like "Sign in with Google", but it's yours.

### 7.1 Plan your addresses

Decide where each app will live. For example:

| App | Address |
|---|---|
| Accounts (login) | `https://login.yourdomain.com` |
| Warren (trefolio) | `https://yourdomain.com` |
| Clara | `https://clara.yourdomain.com` |
| Will | `https://will.yourdomain.com` |

### 7.2 Deploy the accounts server

1. Fork [github.com/kyberis/trefolio-accounts](https://github.com/kyberis/trefolio-accounts).
2. Create a **Postgres** database (for example free at [neon.tech](https://neon.tech)) and copy its connection URL. Use the main (read-write) URL, not a read replica.
3. Create the login signing keys on your computer, inside your fork's folder:

```bash
npm install
node -e "
const { generateKeyPairSync } = require('crypto');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
require('fs').writeFileSync('idp-private.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }));
require('fs').writeFileSync('idp-public.pem', publicKey.export({ type: 'spki', format: 'pem' }));
"
```

4. **Tell it your app addresses.** Open `src/lib/oidc.ts` and find `STATIC_CLIENTS`. For `trefolio`, `clara` and `will`, replace the addresses in `redirectUris` with yours:
   - trefolio: `https://yourdomain.com/api/auth/oidc/callback`
   - Clara and Will: keep the path that's already there and just change the domain to yours.

   Change every `https://` address of those three clients (the `callback` ones and the `idp-logout` ones). Leave the `localhost` ones if you also develop on your computer.

   The login server only sends people back to the exact addresses listed here (no wildcards). Commit and push.
5. Import the fork in Vercel. Copy the variables from its `.env.example` and fill in: `DATABASE_URL`, `NEXT_PUBLIC_APP_URL` (the accounts address), `IDP_PRIVATE_KEY_PEM` and `IDP_PUBLIC_KEY_PEM` (open the two `.pem` files you generated and paste their whole content; files aren't uploaded to Vercel), `IDP_SERVICE_TOKEN` (a new secret, `openssl rand -hex 32`), one client secret per app (`IDP_CLIENT_SECRET_TREFOLIO`, `IDP_CLIENT_SECRET_CLARA`, `IDP_CLIENT_SECRET_WILL` — a new secret each), `TREFOLIO_PAT_INTROSPECTION_SECRET` (another secret) and `IDP_ADMIN_EMAILS` (your email). The `.env.example` and the [README](https://github.com/kyberis/trefolio-accounts#readme) explain each one.

### 7.3 Connect Warren (trefolio) to it

In your trefolio Vercel project, add:

| Name | Value |
|---|---|
| `IDP_BASE_URL` | Your accounts address, e.g. `https://login.yourdomain.com` |
| `IDP_CLIENT_ID` | `trefolio` |
| `IDP_CLIENT_SECRET` | The same value as `IDP_CLIENT_SECRET_TREFOLIO` on the accounts server |
| `IDP_SERVICE_TOKEN` | The same value as `IDP_SERVICE_TOKEN` on the accounts server |
| `TREFOLIO_PAT_INTROSPECTION_SECRET` | The same value as on the accounts server |

Redeploy. The *Sign in* button now takes you to your accounts server.

> **Never** leave `IDP_CLIENT_SECRET` set while `IDP_BASE_URL` is empty: trefolio would send logins to the original `user.trefolio.com`, which doesn't know your users.

### 7.4 Clara

1. Fork [github.com/kyberis/etracker](https://github.com/kyberis/etracker) and follow its [Quick start](https://github.com/kyberis/etracker#readme) to deploy it on Vercel with a Postgres database.
2. Add `IDP_BASE_URL` (accounts address), `IDP_CLIENT_ID=clara`, `IDP_CLIENT_SECRET` (= `IDP_CLIENT_SECRET_CLARA`), `IDP_SERVICE_TOKEN` and `TREFOLIO_PAT_INTROSPECTION_SECRET`. Redeploy.
3. In your trefolio project, set `CLARA_BASE_URL` and `NEXT_PUBLIC_CLARA_URL` to Clara's address so trefolio links to it.

### 7.5 Will

1. Fork [github.com/kyberis/notetaker](https://github.com/kyberis/notetaker) and follow its [Quick start](https://github.com/kyberis/notetaker#readme) (Postgres, `NEXTAUTH_SECRET`, AI key).
2. Add `IDP_BASE_URL`, `IDP_CLIENT_ID=will`, `IDP_CLIENT_SECRET` (= `IDP_CLIENT_SECRET_WILL`), `IDP_SERVICE_TOKEN` and `TREFOLIO_PAT_INTROSPECTION_SECRET`. Redeploy.
3. In your trefolio project, set `WILL_BASE_URL` to Will's address.

### 7.6 One AI token for all three

Log in to your accounts server, open **Developer**, click *Generate token* and copy the `tfp_pat_…` value (it's shown only once). That token lets Claude, Cursor or ChatGPT read your data in Warren, Clara and Will. See section 8.

## 8. Use Warren from Claude, Cursor or ChatGPT (MCP) {#mcp}

trefolio includes an MCP server, so your AI assistant can read your portfolio and run analyses.

This is not the same as `mcp.trefolio.com`, a separate hosted service with pay-per-call tax tools. That one does not read your portfolio, and it is the one listed in `trefolio.com/.well-known/mcp.json`.

1. **This needs the unified accounts server (section 7)**: personal tokens are created and checked there. Get your `tfp_pat_…` token from *Developer* on your accounts server (7.6).
2. Add the server to your assistant. For **Claude Code**:

```bash
claude mcp add --transport http trefolio https://YOUR-ADDRESS/api/mcp/user/mcp --header "Authorization: Bearer tfp_pat_YOUR_TOKEN"
```

For **Cursor**, add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "trefolio": {
      "url": "https://YOUR-ADDRESS/api/mcp/user/mcp",
      "headers": { "Authorization": "Bearer tfp_pat_YOUR_TOKEN" }
    }
  }
}
```

3. Ask: *"List my portfolios and holdings in trefolio."*

**Warren for Claude**, a ready-made investment research agent for Claude Desktop and Claude Code built on this MCP, will be published soon.

## 9. trefolio Leaf (desk device) {#trefolio-leaf}

A small AMOLED screen that shows your trefolio portfolio. It talks to **your** trefolio server, so do section 2 first.

**You need:** a [LilyGO T4-S3](https://lilygo.cc/en-us/products/t4-s3) board, a USB-C data cable, and [VS Code](https://code.visualstudio.com) with the [PlatformIO](https://platformio.org/install/ide?install=vscode) extension (or the PlatformIO command line).

1. Plug in the board and flash it:

```bash
cd lilygo-t4s3
pio run -e lilygo-t4-s3 --target upload
```

   If the board isn't detected: hold **BOOT**, press and release **RESET**, release **BOOT**, and try again.
2. On first start the Leaf creates a Wi-Fi network called `trefolio-XXXX`. Join it from your phone and open `http://192.168.4.1`. Choose your Wi-Fi and type your **trefolio server URL**: your Vercel address (`https://YOUR-ADDRESS`), or, if trefolio runs on your computer, its address on your network (for example `http://192.168.1.20:3010`, started with `npm run dev -- -H 0.0.0.0`).
3. In trefolio, go to **Profile → Widget & devices**, generate a pairing code and type it in the same page or on the device.

   HTTPS addresses must use a Let's Encrypt certificate, like Vercel's (or update `lilygo-t4s3/src/certs.h`).

**Firmware updates over Wi-Fi (optional):** the Leaf asks your server for new versions. To publish one, set `FIRMWARE_LATEST_VERSION`, `FIRMWARE_LATEST_URL`, `FIRMWARE_LATEST_SHA256` and `FIRMWARE_LATEST_SIZE` in Vercel. The [firmware OTA guide](https://github.com/kyberis/stocktracker/blob/main/docs/FIRMWARE_OTA_GUIDE.md) explains how.

## 10. Crypto Wallet Leaf (crypto desk device) {#crypto-wallet-leaf}

Shows your BTC, ETH and SOL wallets on the same LilyGO T4-S3 board. It works **on its own**: no trefolio server needed. It only uses your *public* addresses — never type a private key or seed phrase anywhere.

1. Flash the firmware (PlatformIO installed as above):

```bash
git clone https://github.com/kyberis/cryptotracker.git
cd cryptotracker
pio run -e t4-s3 -t upload
```

   The screen then shows *"Configura el dispositivo"* (configure the device).
2. Open the configurator (desktop Chrome, Edge, Brave or Opera — they support USB from the browser):

```bash
cd configurator
node start.mjs
```

   It opens `http://localhost:5177`. Click **Connect via USB** and choose the board.
3. Enter your Wi-Fi (2.4 GHz), paste your BTC, ETH and SOL addresses, choose your currency, and save.

The [Crypto Wallet Leaf README](https://github.com/kyberis/cryptotracker#readme) covers staking, price alerts and the Bluetooth lock.

**Prefer your phone?** The same tracker exists as an iOS home-screen widget: [Scriptable crypto widget](https://github.com/kyberis/scripteablecrypto).

## 11. Updating to new versions {#updating}

On GitHub, open your fork and click **Sync fork → Update branch**. Vercel redeploys automatically. Database changes are applied automatically when the new version starts.

If you made the crons daily (step 2.4) and the update brings back the original `vercel.json`, run `node scripts/vercel-hobby-crons.mjs` again and push.

## 12. Something went wrong {#troubleshooting}

| Problem | Fix |
|---|---|
| Vercel says *"Hobby accounts are limited to daily cron jobs"* | Do step 2.4. |
| I hit a limit (holdings, portfolios, alerts) | As administrator, open *Admin → Users* and set the plan to *Pro* or *Wealth*. |
| After signing up I see *"pending approval"* | Add `REGISTRATION_REQUIRES_APPROVAL=false` and redeploy, or add your email to `TREFOLIO_ADMIN_EMAILS`, redeploy and log in again. |
| The build fails talking about the database | Check `STOCKTRACKER_TURSO_DATABASE_URL` starts with `libsql://` and the token is complete (no spaces). |
| Login sends me to `user.trefolio.com` | Remove `IDP_CLIENT_SECRET`, or finish section 7 and set `IDP_BASE_URL` to your own accounts server. |
| No news or no economic data | Add `FINNHUB_API_KEY` or `FRED_API_KEY` (section 3) and redeploy. |
| AI says it isn't configured | Turn on AI Gateway in Vercel, or set `AI_GATEWAY_API_KEY` (section 5). |
| The Leaf says it can't connect | Check the server URL you typed in the setup portal: your full address with `http://` or `https://`. To type it again, choose **Unlink** in the device's settings: it restarts in setup mode. |

Still stuck? [Open an issue on GitHub](https://github.com/kyberis/stocktracker/issues/new) with what you did and the error message (remove any keys or tokens first).

## Support the project {#donate}

trefolio is free. If it's useful to you, you can [make a donation](/donate/) in BTC, ETH or SOL, of any amount.
