#!/usr/bin/env node
/**
 * trefolio setup wizard — from a fresh clone to a running local install.
 *
 *   ./setup.sh            (or: node scripts/setup.mjs, or: npm run setup)
 *
 * Asks how you want to configure trefolio, writes .env.local, creates the
 * database from zero, creates your admin account, optionally installs Clara
 * (finance agent) and Will (notes agent), then starts everything.
 *
 * Two ways to run it: in Docker (every app in its own container, nothing else
 * installed on your computer; see docker-compose.yml) or directly with Node.js.
 *
 * Flags:
 *   --yes        Non-interactive: answers come from SETUP_* env vars (see readAnswersFromEnv)
 *   --docker     Run in Docker (same as SETUP_DOCKER=1, or choosing Docker in the wizard)
 *   --native     Run directly with Node.js, without Docker
 *   --reset-db   Delete the local SQLite database and create it again (direct install only)
 *   --no-start   Configure and install, but do not start the dev servers
 *   --help
 *
 * No dependencies: runs before `npm install`.
 */

import { spawnSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, copyFileSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const NON_INTERACTIVE = args.has("--yes") || args.has("-y");
const IS_WIN = process.platform === "win32";
const NPM = IS_WIN ? "npm.cmd" : "npm";
const NPX = IS_WIN ? "npx.cmd" : "npx";

const PORTS = { trefolio: 3010, clara: 3001, will: 3200 };
const PG_PORT = 54329;
const LOCAL_PG = (db) => `postgresql://postgres:postgres@localhost:${PG_PORT}/${db}?schema=public`;
// Inside Docker the apps reach PostgreSQL and each other by service name (docker-compose.yml).
const DOCKER_PG = (db) => `postgresql://postgres:postgres@postgres:5432/${db}?schema=public`;
const DOCKER = "docker";

const c = {
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};

if (args.has("--help") || args.has("-h")) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*?/, ""));
  process.exit(0);
}

// ─── prompts ────────────────────────────────────────────────────────────────

let rl = null;
function iface() {
  if (!rl) rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return rl;
}

function ask(question, def = "") {
  const suffix = def ? c.dim(` [${def}]`) : "";
  return new Promise((resolve) => iface().question(`${question}${suffix} `, (a) => resolve(a.trim() || def)));
}

/** Password prompt that does not echo. */
function askHidden(question) {
  return new Promise((resolve) => {
    const r = iface();
    const out = r.output;
    const original = r._writeToOutput;
    r._writeToOutput = (s) => {
      if (s.includes(question)) out.write(s);
      else out.write("");
    };
    r.question(`${question} `, (a) => {
      r._writeToOutput = original;
      out.write("\n");
      resolve(a);
    });
  });
}

async function confirm(question, def = false) {
  const a = (await ask(`${question} ${def ? "(Y/n)" : "(y/N)"}`)).toLowerCase();
  if (!a) return def;
  return a === "y" || a === "yes" || a === "s" || a === "si" || a === "sí";
}

async function choose(question, options, defIndex = 0) {
  console.log(`\n${c.bold(question)}`);
  options.forEach((o, i) => console.log(`  ${c.cyan(String(i + 1))}) ${o.label}${o.hint ? c.dim(` — ${o.hint}`) : ""}`));
  for (;;) {
    const a = await ask("Choose a number:", String(defIndex + 1));
    const n = Number(a);
    if (Number.isInteger(n) && n >= 1 && n <= options.length) return options[n - 1].value;
    console.log(c.red("  Please type one of the numbers above."));
  }
}

function section(title, text) {
  console.log(`\n${c.bold(c.green("━━ " + title))}`);
  if (text) console.log(c.dim(text));
}

// ─── helpers ────────────────────────────────────────────────────────────────

function run(cmd, argv, opts = {}) {
  console.log(c.dim(`$ ${cmd} ${argv.join(" ")}`));
  const res = spawnSync(cmd, argv, { stdio: "inherit", cwd: opts.cwd ?? ROOT, env: { ...process.env, ...(opts.env ?? {}) } });
  if (res.status !== 0 && !opts.allowFail) {
    console.error(c.red(`\nCommand failed: ${cmd} ${argv.join(" ")}`));
    process.exit(res.status ?? 1);
  }
  return res.status === 0;
}

function has(cmd) {
  const res = spawnSync(IS_WIN ? "where" : "which", [cmd], { stdio: "ignore" });
  return res.status === 0;
}

const secret = (bytes = 32) => randomBytes(bytes).toString("base64url");

function parseEnvFile(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return out;
}

function writeEnvFile(file, title, groups) {
  if (existsSync(file)) {
    const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    copyFileSync(file, backup);
    console.log(c.dim(`  Previous ${path.basename(file)} saved as ${path.basename(backup)}`));
  }
  let text = `# ${title}\n# Written by the trefolio setup wizard on ${new Date().toISOString()}.\n# Re-run ./setup.sh to change it, or edit by hand.\n`;
  for (const [heading, vars] of groups) {
    const entries = Object.entries(vars).filter(([, v]) => v !== undefined && v !== null && v !== "");
    if (!entries.length) continue;
    text += `\n# ${heading}\n`;
    for (const [k, v] of entries) text += `${k}=${/[\s#"']/.test(String(v)) ? JSON.stringify(String(v)) : v}\n`;
  }
  writeFileSync(file, text, { mode: 0o600 });
  console.log(c.green(`  ✓ wrote ${path.relative(ROOT, file) || file}`));
}

function checkNode(docker) {
  const major = Number(process.versions.node.split(".")[0]);
  // With Docker, Node.js only runs this wizard (no dependencies); the apps run in containers.
  if (docker && major >= 18) return;
  if (major < 22) {
    console.error(c.red(`trefolio needs Node.js 22 or newer (you have ${process.versions.node}).`));
    console.error("Install it from https://nodejs.org or with nvm: nvm install 22 && nvm use 22");
    process.exit(1);
  }
  if (major !== 22) console.log(c.yellow(`Note: Node ${process.versions.node} detected; the project is tested on Node 22.`));
}

// ─── answers ────────────────────────────────────────────────────────────────

function readAnswersFromEnv() {
  const e = process.env;
  return {
    admin: { email: e.SETUP_ADMIN_EMAIL, password: e.SETUP_ADMIN_PASSWORD, name: e.SETUP_ADMIN_NAME || "" },
    demo: e.SETUP_DEMO === "1",
    docker: chooseDockerFromFlags() ?? e.SETUP_DOCKER === "1",
    db: e.SETUP_TURSO_URL ? { kind: "turso", url: e.SETUP_TURSO_URL, token: e.SETUP_TURSO_TOKEN || "" } : { kind: "sqlite" },
    ai: e.SETUP_AI_BASE_URL
      ? { kind: "custom", baseUrl: e.SETUP_AI_BASE_URL, apiKey: e.SETUP_AI_API_KEY || "", model: e.SETUP_AI_MODEL || "" }
      : e.SETUP_AI_GATEWAY_KEY
        ? { kind: "gateway", key: e.SETUP_AI_GATEWAY_KEY }
        : { kind: "none" },
    market: { alphaVantage: e.SETUP_ALPHAVANTAGE_KEY || "", fmp: e.SETUP_FMP_KEY || "", finnhub: e.SETUP_FINNHUB_KEY || "" },
    email: e.SETUP_RESEND_KEY ? { kind: "resend", key: e.SETUP_RESEND_KEY, from: e.SETUP_EMAIL_FROM || "" } : { kind: "none" },
    snaptrade: { clientId: e.SETUP_SNAPTRADE_CLIENT_ID || "", consumerKey: e.SETUP_SNAPTRADE_CONSUMER_KEY || "" },
    clara: e.SETUP_CLARA === "1",
    will: e.SETUP_WILL === "1",
    postgres: e.SETUP_POSTGRES_URL_CLARA || e.SETUP_POSTGRES_URL_WILL
      ? { kind: "urls", clara: e.SETUP_POSTGRES_URL_CLARA || "", will: e.SETUP_POSTGRES_URL_WILL || "" }
      : { kind: "docker" },
  };
}

function chooseDockerFromFlags() {
  if (args.has("--docker")) return true;
  if (args.has("--native")) return false;
  return null;
}

async function askMode() {
  const flag = chooseDockerFromFlags();
  if (flag !== null) return flag;
  const dockerOk = has(DOCKER);
  section(
    "How do you want to run it?",
    "Docker keeps every app in its own container: nothing else is installed on your computer, and your data\nlives in Docker volumes. Directly with Node.js is faster to start and best if you want to change the code.",
  );
  return choose("Run trefolio", [
    {
      label: "In Docker",
      hint: dockerOk ? "recommended: isolated, one command to start and stop" : "Docker not found: install Docker Desktop first",
      value: true,
    },
    { label: "Directly with Node.js 22", hint: "for development", value: false },
  ], dockerOk ? 0 : 1);
}

async function askAnswers(docker) {
  const a = { docker };

  section("1. Your admin account", "This is the owner account of your install. Nothing is sent anywhere: it lives in your own database.");
  for (;;) {
    a.admin = { email: (await ask("Admin email:")).toLowerCase() };
    if (a.admin.email.includes("@")) break;
    console.log(c.red("  That does not look like an email address."));
  }
  a.admin.name = await ask("Display name:", a.admin.email.split("@")[0]);
  for (;;) {
    const p1 = await askHidden("Password (8+ characters):");
    if (p1.length < 8) {
      console.log(c.red("  Too short."));
      continue;
    }
    const p2 = await askHidden("Repeat password:");
    if (p1 === p2) {
      a.admin.password = p1;
      break;
    }
    console.log(c.red("  Passwords do not match."));
  }
  a.demo = await confirm("Load a demo portfolio into your account so you can look around?", true);

  section("2. Database", "trefolio creates its database from scratch. A local file is the simplest; Turso (libSQL, free tier) is what you want if you will deploy to Vercel.");
  a.db = await choose("Where should trefolio keep its data?", [
    {
      label: docker ? "Local file (in a Docker volume)" : "Local file (data/trefolio.db)",
      hint: "recommended to start, no account needed",
      value: { kind: "sqlite" },
    },
    { label: "Turso", hint: "hosted libSQL, needed for Vercel", value: { kind: "turso" } },
  ]);
  if (a.db.kind === "turso") {
    a.db.url = await ask("Turso database URL (libsql://…):");
    a.db.token = await askHidden("Turso auth token:");
  }

  section(
    "3. AI (Warren, AI import, screening, digests)",
    "Built for Vercel AI Gateway, but you can use your own models: any OpenAI-compatible server works.\nWithout AI the portfolio, imports from CSV and prices still work; AI features show a 'not configured' message.",
  );
  a.ai = await choose("Which AI provider?", [
    { label: "Vercel AI Gateway", hint: "one key, many models (OpenAI, Anthropic, Google…)", value: { kind: "gateway" } },
    { label: "OpenAI API directly", value: { kind: "custom", baseUrl: "https://api.openai.com/v1" } },
    { label: "Ollama on this computer", hint: "free, private; run `ollama pull llama3.1` first", value: { kind: "custom", baseUrl: "http://localhost:11434/v1" } },
    { label: "LM Studio on this computer", value: { kind: "custom", baseUrl: "http://localhost:1234/v1" } },
    { label: "OpenRouter", value: { kind: "custom", baseUrl: "https://openrouter.ai/api/v1" } },
    { label: "Another OpenAI-compatible server", hint: "vLLM, LiteLLM, Azure proxy…", value: { kind: "custom", baseUrl: "" } },
    { label: "No AI for now", value: { kind: "none" } },
  ]);
  if (a.ai.kind === "gateway") {
    console.log(c.dim("  Create a key at https://vercel.com → AI Gateway → API keys."));
    a.ai.key = await askHidden("AI Gateway API key:");
  } else if (a.ai.kind === "custom") {
    if (!a.ai.baseUrl) a.ai.baseUrl = await ask("Base URL (ends in /v1):");
    const local = a.ai.baseUrl.includes("localhost") || a.ai.baseUrl.includes("127.0.0.1");
    a.ai.apiKey = local ? "" : await askHidden("API key:");
    const defModel = a.ai.baseUrl.includes("11434") ? "llama3.1" : a.ai.baseUrl.includes("openai.com") ? "" : "";
    console.log(c.dim("  One model for every AI feature. Leave empty to use the per-feature models in Admin → AI (OpenAI names)."));
    a.ai.model = await ask("Model name:", defModel);
  }

  section(
    "4. Market data",
    "Prices come from Yahoo Finance by default: free, no key, no account.\nIf you pay for (or have a free key of) a provider trefolio already supports, add it for fundamentals,\nestimates and fallbacks. You can add or change these later in .env.local.",
  );
  a.market = {};
  if (await confirm("Add keys for Alpha Vantage, Financial Modeling Prep or Finnhub?", false)) {
    a.market.alphaVantage = await ask("Alpha Vantage key (empty to skip):");
    a.market.fmp = await ask("Financial Modeling Prep key (empty to skip):");
    a.market.finnhub = await ask("Finnhub key (empty to skip):");
  }

  section("5. Email", "Email is optional. Without it, everything works; you just get no password-reset, alert or digest emails.");
  a.email = await choose("Send emails?", [
    { label: "No emails", hint: "recommended for a personal install", value: { kind: "none" } },
    { label: "Yes, with Resend", hint: "free tier, needs a domain you own", value: { kind: "resend" } },
  ]);
  if (a.email.kind === "resend") {
    a.email.key = await askHidden("Resend API key:");
    a.email.from = await ask("From address:", "trefolio <noreply@yourdomain.com>");
  }

  section("6. Broker connections (optional)", "CSV import from 15 brokers works without anything. For live API sync with your broker, trefolio uses SnapTrade.");
  a.snaptrade = {};
  if (await confirm("Configure SnapTrade now?", false)) {
    a.snaptrade.clientId = await ask("SnapTrade client ID:");
    a.snaptrade.consumerKey = await askHidden("SnapTrade consumer key:");
  }

  section(
    "7. Clara and Will",
    "Clara is an AI finance agent (expenses, budgets, Telegram). Will is an AI notes agent.\nBoth are separate apps that need PostgreSQL. They talk to trefolio and to each other over MCP.",
  );
  a.clara = await confirm("Install Clara (finance agent) too?", false);
  a.will = await confirm("Install Will (notes agent) too?", false);
  a.postgres = { kind: "docker" };
  // With Docker, PostgreSQL comes in its own container (docker-compose.yml).
  if ((a.clara || a.will) && !docker) {
    const dockerOk = has("docker");
    a.postgres = await choose("Where should Clara/Will keep their data?", [
      {
        label: "PostgreSQL in Docker on this computer",
        hint: dockerOk ? "the wizard starts it for you" : "Docker not found: install Docker Desktop first",
        value: { kind: "docker" },
      },
      { label: "I have PostgreSQL URLs", hint: "e.g. Neon free tier, or a local server", value: { kind: "urls" } },
    ], dockerOk ? 0 : 1);
    if (a.postgres.kind === "urls") {
      if (a.clara) a.postgres.clara = await ask("PostgreSQL URL for Clara:");
      if (a.will) a.postgres.will = await ask("PostgreSQL URL for Will:");
    }
  }
  return a;
}

// ─── env builders ───────────────────────────────────────────────────────────

/** Inside a container, "localhost" is the container itself: reach the host's AI server instead. */
function hostUrl(url, docker) {
  return docker ? url.replace(/\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/, "//host.docker.internal") : url;
}

function aiEnv(ai, docker) {
  if (ai.kind === "gateway") return { AI_GATEWAY_API_KEY: ai.key };
  if (ai.kind === "custom") {
    return { AI_PROVIDER: "openai-compatible", AI_BASE_URL: hostUrl(ai.baseUrl, docker), AI_API_KEY: ai.apiKey, AI_MODEL: ai.model };
  }
  return {};
}

function trefolioEnv(a, previous) {
  return [
    ["Core", {
      APP_BASE_URL: `http://localhost:${PORTS.trefolio}`,
      APP_SESSION_SECRET: previous.APP_SESSION_SECRET || secret(48),
      CRON_SECRET: previous.CRON_SECRET || secret(24),
      TREFOLIO_ADMIN_EMAILS: a.admin.email,
      DISABLE_DEFAULT_ADMIN: "true",
    }],
    ["Database", a.db.kind === "turso"
      ? { TREFOLIO_TURSO_DATABASE_URL: a.db.url, TREFOLIO_TURSO_AUTH_TOKEN: a.db.token, STOCKTRACKER_USE_REMOTE_DB_IN_DEV: "true" }
      : {}],
    ["AI", aiEnv(a.ai, a.docker)],
    ["Market data (Yahoo Finance is the free default; these are optional)", {
      STOCKTRACKER_ALPHAVANTAGE_API_KEY: a.market.alphaVantage,
      FMP_API_KEY: a.market.fmp,
      FINNHUB_API_KEY: a.market.finnhub,
    }],
    ["Email", a.email.kind === "resend"
      ? { RESEND_API_KEY: a.email.key, RESEND_FROM_ADDRESS: a.email.from }
      : { WEEKLY_DIGEST_EMAIL_DISABLED: "true", MARKET_DIGEST_EMAIL_BROADCAST_DISABLED: "true" }],
    ["Broker API (SnapTrade)", { SNAPTRADE_CLIENT_ID: a.snaptrade.clientId, SNAPTRADE_CONSUMER_KEY: a.snaptrade.consumerKey }],
    ["Sister apps", {
      // Server-to-server address (inside Docker: the service name).
      CLARA_BASE_URL: a.clara ? `http://${a.docker ? "clara" : "localhost"}:${PORTS.clara}` : "",
      WILL_BASE_URL: a.will ? `http://${a.docker ? "will" : "localhost"}:${PORTS.will}` : "",
      // Address your browser opens for Clara.
      NEXT_PUBLIC_CLARA_URL: a.clara ? `http://localhost:${PORTS.clara}` : "",
    }],
  ];
}

function agentEnv(a, app, dbUrl, previous) {
  return [
    ["Core", {
      DATABASE_URL: dbUrl,
      NEXTAUTH_URL: `http://localhost:${PORTS[app]}`,
      NEXTAUTH_SECRET: previous.NEXTAUTH_SECRET || secret(32),
      ADMIN_EMAILS: app === "will" ? a.admin.email : "",
      // Links back to this trefolio (never the old hosted trefolio.com).
      ...(app === "clara" ? { TREFOLIO_PUBLIC_URL: `http://localhost:${PORTS.trefolio}` } : {}),
    }],
    ["AI", aiEnv(a.ai, a.docker)],
    ["Email", a.email.kind === "resend" ? { RESEND_API_KEY: a.email.key, RESEND_FROM_ADDRESS: a.email.from } : {}],
  ];
}

// ─── steps ──────────────────────────────────────────────────────────────────

function envFromFile(file) {
  return parseEnvFile(file);
}

function ensureDependencies(dir, label) {
  if (existsSync(path.join(dir, "node_modules"))) return;
  console.log(c.bold(`\nInstalling ${label} dependencies (first run takes a few minutes)…`));
  run(NPM, ["ci", "--no-audit", "--no-fund"], { cwd: dir });
}

function ensureSisterRepo(app) {
  const dir = path.join(ROOT, "external", app === "clara" ? "etracker" : "notetaker");
  if (existsSync(path.join(dir, "package.json"))) return dir;
  const repo = app === "clara" ? "etracker" : "notetaker";
  if (existsSync(path.join(ROOT, ".git"))) {
    run("git", ["submodule", "update", "--init", `external/${repo}`], { allowFail: true });
  }
  if (!existsSync(path.join(dir, "package.json"))) {
    mkdirSync(path.dirname(dir), { recursive: true });
    rmSync(dir, { recursive: true, force: true });
    run("git", ["clone", "--depth", "1", `https://github.com/kyberis/${repo}.git`, dir]);
  }
  return dir;
}

function startDockerPostgres() {
  if (!has("docker")) {
    console.error(c.red("Docker is not installed. Install Docker Desktop, or re-run and choose 'I have PostgreSQL URLs'."));
    process.exit(1);
  }
  console.log(c.bold("\nStarting PostgreSQL in Docker…"));
  run("docker", ["compose", "-f", path.join(ROOT, "dev", "selfhost", "docker-compose.yml"), "up", "-d", "--wait"]);
}

function setupAgent(a, app) {
  const label = app === "clara" ? "Clara" : "Will";
  section(`Setting up ${label}`);
  const dir = ensureSisterRepo(app);
  const dbUrl = a.postgres.kind === "docker" ? LOCAL_PG(app) : a.postgres[app];
  const envFile = path.join(dir, ".env");
  writeEnvFile(envFile, `${label} configuration`, agentEnv(a, app, dbUrl, envFromFile(envFile)));
  ensureDependencies(dir, label);
  const env = { ...envFromFile(envFile) };
  // Clara ships a full migration history; Will syncs its schema (as its own deploy does).
  if (app === "clara") run(NPX, ["prisma", "migrate", "deploy"], { cwd: dir, env });
  else run(NPX, ["prisma", "db", "push"], { cwd: dir, env });
  run(NPM, ["run", "db:seed-user"], {
    cwd: dir,
    env: { ...env, SEED_EMAIL: a.admin.email, SEED_PASSWORD: a.admin.password, SEED_NAME: a.admin.name || "", SEED_ADMIN: "1" },
  });
  return dir;
}

// ─── Docker ─────────────────────────────────────────────────────────────────

function compose(argv, opts = {}) {
  return run(DOCKER, ["compose", ...argv], opts);
}

function requireDocker() {
  const ok = has(DOCKER) && spawnSync(DOCKER, ["info"], { stdio: "ignore" }).status === 0;
  if (!ok) {
    console.error(c.red("Docker is not running. Install Docker Desktop (https://www.docker.com/products/docker-desktop/), start it,"));
    console.error(c.red("and run ./setup.sh again — or choose the direct install with ./setup.sh --native."));
    process.exit(1);
  }
}

/** Writes the configuration and installs everything into Docker containers. */
function setupDocker(a) {
  requireDocker();
  const envLocal = path.join(ROOT, ".env.local");
  section("Configuring trefolio");
  writeEnvFile(envLocal, "trefolio configuration", trefolioEnv(a, envFromFile(envLocal)));

  const profiles = [a.clara && "clara", a.will && "will"].filter(Boolean);
  // .env next to docker-compose.yml: which optional apps to run, and build-time settings.
  writeEnvFile(path.join(ROOT, ".env"), "Docker Compose settings for trefolio", [
    ["Optional apps to run (clara, will)", { COMPOSE_PROFILES: profiles.join(",") }],
    ["Address your browser opens for Clara", { NEXT_PUBLIC_CLARA_URL: a.clara ? `http://localhost:${PORTS.clara}` : "" }],
  ]);

  for (const app of ["clara", "will"]) {
    if (!a[app]) continue;
    const dir = ensureSisterRepo(app);
    const envFile = path.join(dir, ".env");
    writeEnvFile(envFile, `${app === "clara" ? "Clara" : "Will"} configuration`, agentEnv(a, app, DOCKER_PG(app), envFromFile(envFile)));
  }

  section("Building the containers", "The first build downloads and compiles everything: 5–15 minutes. Later starts take seconds.");
  compose(["build"]);

  console.log(c.bold("\nCreating the database…"));
  // Secrets go through the environment (-e NAME without a value), not the command line.
  const admin = { ADMIN_EMAIL: a.admin.email, ADMIN_PASSWORD: a.admin.password, ADMIN_NAME: a.admin.name || "", SEED_DEMO: a.demo ? "1" : "0" };
  compose(
    ["run", "--rm", "--no-deps", ...Object.keys(admin).flatMap((k) => ["-e", k]), "trefolio", "sh", "-c", "npm run db:migrate && npm run db:create-admin"],
    { env: admin },
  );
  const seed = { SEED_EMAIL: a.admin.email, SEED_PASSWORD: a.admin.password, SEED_NAME: a.admin.name || "", SEED_ADMIN: "1" };
  for (const app of profiles) {
    const schema = app === "clara" ? "npx prisma migrate deploy" : "npx prisma db push";
    compose(["run", "--rm", ...Object.keys(seed).flatMap((k) => ["-e", k]), app, "sh", "-c", `${schema} && npm run db:seed-user`], { env: seed });
  }
}

async function startDocker(a) {
  console.log(c.bold(c.green("\nStarting…")));
  compose(["up", "-d"]);
  process.stdout.write("Waiting for trefolio to answer");
  const url = `http://localhost:${PORTS.trefolio}/login`;
  for (let i = 0; i < 90; i++) {
    try {
      const res = await fetch(url);
      if (res.status < 500) {
        console.log(c.green(" ✓"));
        return;
      }
    } catch {
      // not up yet
    }
    process.stdout.write(".");
    await new Promise((r) => setTimeout(r, 2000));
  }
  console.log(c.yellow("\n  trefolio did not answer yet. See what it is doing with: docker compose logs -f trefolio"));
}

function startAll(a) {
  const names = ["trefolio"];
  const cmds = ["npm run dev"];
  if (a.clara) {
    names.push("clara");
    cmds.push("npm --prefix external/etracker run dev");
  }
  if (a.will) {
    names.push("will");
    cmds.push("npm --prefix external/notetaker run dev");
  }
  console.log(c.bold(c.green("\nStarting… (Ctrl+C to stop; next time just run: npm run dev" + (names.length > 1 ? " or npm run dev:selfhost" : "") + ")")));
  const argv = names.length === 1
    ? ["run", "dev"]
    : ["concurrently", "-k", "-n", names.join(","), "-c", "blue,magenta,green", ...cmds.map((x) => JSON.stringify(x))];
  const child = names.length === 1
    ? spawn(NPM, argv, { cwd: ROOT, stdio: "inherit" })
    : spawn(NPX, argv, { cwd: ROOT, stdio: "inherit", shell: true });
  child.on("exit", (code) => process.exit(code ?? 0));
}

function printSummary(a) {
  console.log(`\n${c.bold(c.green("✓ trefolio is ready."))}`);
  console.log(`  trefolio  → ${c.cyan(`http://localhost:${PORTS.trefolio}`)}   sign in with ${a.admin.email}`);
  if (a.clara) console.log(`  Clara     → ${c.cyan(`http://localhost:${PORTS.clara}`)}   same email and password`);
  if (a.will) console.log(`  Will      → ${c.cyan(`http://localhost:${PORTS.will}`)}   same email and password`);
  if (a.docker) {
    console.log(c.dim("\n  Running in Docker. Stop: docker compose down · Start again: docker compose up -d"));
    console.log(c.dim("  Logs: docker compose logs -f · Your data stays in Docker volumes (docker compose down -v deletes it)."));
    console.log(c.dim("  After editing .env.local or pulling new code: docker compose up -d --build"));
  }
  console.log(c.dim("\n  Settings live in .env.local (and external/*/.env). Re-run ./setup.sh any time."));
  console.log(c.dim("  Full documentation: https://trefolio.com/develop/"));
}

// ─── main ───────────────────────────────────────────────────────────────────

async function main() {
  console.log(c.bold("\ntrefolio setup"));
  console.log(c.dim("Open-source portfolio tracker. This wizard configures a local install; nothing leaves your computer\nexcept calls to the providers you choose."));

  const envLocal = path.join(ROOT, ".env.local");

  const docker = NON_INTERACTIVE ? (chooseDockerFromFlags() ?? process.env.SETUP_DOCKER === "1") : await askMode();
  checkNode(docker);

  if (args.has("--reset-db") && docker) {
    console.error(c.red("--reset-db is for the direct install. With Docker: docker compose down -v (deletes all data), then ./setup.sh."));
    process.exit(1);
  }
  if (args.has("--reset-db")) {
    for (const f of ["trefolio.db", "trefolio.db-shm", "trefolio.db-wal"]) rmSync(path.join(ROOT, "data", f), { force: true });
    console.log(c.green("✓ local database deleted"));
    if (existsSync(envLocal)) {
      const env = envFromFile(envLocal);
      run(NPM, ["run", "db:migrate"], { env });
      console.log(c.green("✓ empty database created. Run ./setup.sh again (or npm run db:create-admin) to recreate your admin."));
      process.exit(0);
    }
  }

  const a = NON_INTERACTIVE ? { ...readAnswersFromEnv(), docker } : await askAnswers(docker);
  if (rl) rl.close();
  if (!a.admin.email || !a.admin.password) {
    console.error(c.red("An admin email and password are required (SETUP_ADMIN_EMAIL / SETUP_ADMIN_PASSWORD with --yes)."));
    process.exit(1);
  }

  if (a.docker) {
    setupDocker(a);
    if (!args.has("--no-start")) await startDocker(a);
    printSummary(a);
    return;
  }

  section("Configuring trefolio");
  writeEnvFile(envLocal, "trefolio configuration", trefolioEnv(a, envFromFile(envLocal)));
  ensureDependencies(ROOT, "trefolio");
  const env = envFromFile(envLocal);
  console.log(c.bold("\nCreating the database…"));
  run(NPM, ["run", "db:migrate"], { env });
  run(NPM, ["run", "db:create-admin"], {
    env: { ...env, ADMIN_EMAIL: a.admin.email, ADMIN_PASSWORD: a.admin.password, ADMIN_NAME: a.admin.name, SEED_DEMO: a.demo ? "1" : "0" },
  });

  if ((a.clara || a.will) && a.postgres.kind === "docker") startDockerPostgres();
  if (a.clara) setupAgent(a, "clara");
  if (a.will) setupAgent(a, "will");

  printSummary(a);
  if (!args.has("--no-start")) startAll(a);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
