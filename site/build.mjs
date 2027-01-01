// Static site generator for trefolio.com (open-source landing, donate app, setup guide).
// Independent from the Next.js app at the repo root: no secrets, no runtime.
//   npm run build   → site/dist/
//   npm run check   → validate translations + donate addresses only
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { parseDonateAddresses, README_PATH, DONATE_JSON_PATH } from "./scripts/sync-donate.mjs";
import { homePage } from "./pages/home.mjs";
import { MCP_JSON_PATH, EXAMPLE_JSON_PATH } from "./scripts/sync-mcp.mjs";
import { INDEXNOW_KEY } from "./scripts/indexnow.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, "dist");
const SITE_URL = "https://trefolio.com";
const LOCALES = ["en", "es", "pt", "fr"];
const GUIDE_LOCALES = ["en", "es"];
const GH = "https://github.com/kyberis";
const MAIN_REPO = `${GH}/stocktracker`;

// Flip `public` to true once kyberis/warrent-investment-agent is made public.
const REPOS = [
  { key: "stocktracker", url: MAIN_REPO },
  { key: "leaf", url: `${MAIN_REPO}/tree/main/lilygo-t4s3` },
  { key: "accounts", url: `${GH}/trefolio-accounts` },
  { key: "etracker", url: `${GH}/etracker` },
  { key: "notetaker", url: `${GH}/notetaker` },
  { key: "cryptotracker", url: `${GH}/cryptotracker` },
  { key: "scriptable", url: `${GH}/scripteablecrypto` },
  { key: "warren", url: `${GH}/warrent-investment-agent`, public: false },
];

// ---------- data + validation ----------

// The hash changes with the file, so returning visitors never mix a new page with an old cached asset.
const asset = (name) => `/assets/${name}?v=${createHash("sha256").update(readFileSync(join(DIST, "assets", name))).digest("hex").slice(0, 10)}`;

const messages = Object.fromEntries(
  LOCALES.map((l) => [l, JSON.parse(readFileSync(join(ROOT, "locales", `${l}.json`), "utf8"))]),
);

function validateTranslations() {
  const base = Object.keys(messages.en);
  const errors = [];
  for (const l of LOCALES) {
    const keys = Object.keys(messages[l]);
    for (const k of base) if (!keys.includes(k) || !String(messages[l][k]).trim()) errors.push(`${l}: missing "${k}"`);
    for (const k of keys) if (!base.includes(k)) errors.push(`${l}: unknown key "${k}"`);
  }
  return errors;
}

const donate = JSON.parse(readFileSync(DONATE_JSON_PATH, "utf8"));

function validateDonate() {
  // On Vercel the README may be outside the deployed folder; then data/donate.json is the source.
  if (!existsSync(README_PATH)) return [];
  const fromReadme = parseDonateAddresses(readFileSync(README_PATH, "utf8"));
  return fromReadme
    .filter((c) => donate.coins.find((d) => d.id === c.id)?.address !== c.address)
    .map((c) => `donate.json ${c.id} address differs from README — run npm run sync:donate`);
}

// Hosted MCP server snapshot (npm run sync:mcp). Every tool needs its own copy in the locales.
const mcp = JSON.parse(readFileSync(MCP_JSON_PATH, "utf8"));
const example = JSON.parse(readFileSync(EXAMPLE_JSON_PATH, "utf8"));

function validateMcp() {
  return [...mcp.tools.map((x) => x.name), ...mcp.free_tools]
    .filter((name) => !messages.en[`mcp.tool.${name}`])
    .map((name) => `data/mcp.json lists "${name}" but locales have no "mcp.tool.${name}" key`);
}

const problems = [...validateTranslations(), ...validateDonate(), ...validateMcp()];
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (process.argv.includes("--check")) {
  console.log(`OK: ${Object.keys(messages.en).length} keys × ${LOCALES.length} locales, ${donate.coins.length} donate addresses`);
  process.exit(0);
}

// ---------- helpers ----------

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tr = (l) => Object.assign((key) => esc(messages[l][key]), { raw: (key) => messages[l][key] });
const base = (l) => (l === "en" ? "" : `/${l}`);
const pagePath = (l, page) => `${base(l)}/${page ? `${page}/` : ""}`;

const ICON = {
  download: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>',
  heart: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
  github: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5z"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-11"/></svg>',
};

const LOGO = `<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#0f172a"/><circle cx="16" cy="10.5" r="5" fill="#34d399"/><circle cx="10.5" cy="19" r="5" fill="#10b981"/><circle cx="21.5" cy="19" r="5" fill="#6ee7b7"/></svg>`;

function layout({ l, page, title, description, body, locales = LOCALES, extraHead = "", htmlLang = l, canonical, hreflangs, ogType = "website", ogImage = "/assets/dashboard.png" }) {
  const t = tr(l);
  const canon = canonical ?? pagePath(l, page);
  const altList = hreflangs ?? [...locales.map((x) => ({ lang: x, path: pagePath(x, page) })), { lang: "x-default", path: pagePath("en", page) }];
  const alternates = altList
    .map((x) => `<link rel="alternate" hreflang="${x.lang}" href="${SITE_URL}${x.path}">`)
    .join("\n");
  const langLinks = locales
    .map((x) => `<a href="${pagePath(x, page)}" lang="${x}"${x === l ? ' aria-current="true"' : ""}>${x.toUpperCase()}</a>`)
    .join("");
  const home = pagePath(l, "");
  return `<!doctype html>
<html lang="${htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${SITE_URL}${canon}">
${alternates}
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${SITE_URL}${canon}">
<meta property="og:image" content="${SITE_URL}${ogImage}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon.png" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="${asset("style.css")}">
${extraHead}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="nav wrap">
  <a class="brand" href="${home}">${LOGO}<span>trefolio</span></a>
  <nav class="nav-links" aria-label="Main">
    <a href="${home}#countries">${t("nav.taxes")}</a>
    <a href="${home}#connect">${t("nav.connect")}</a>
    <a href="${home}#pricing">${t("nav.pricing")}</a>
    <a href="${pagePath(l, "mcp")}">${t("nav.mcp")}</a>
    <a href="${pagePath(l, "open-source")}">${t("nav.openSource")}</a>
  </nav>
  <div class="langs" role="group" aria-label="${t("nav.language")}">${langLinks}</div>
</header>
<main id="main">
${body}
</main>
<footer class="footer wrap">
  <span>© 2027 ${t("footer.license")} · ${t("footer.made")}</span>
  <span class="footer-links"><a href="${aboutPath(ABOUT_LOCALES.includes(l) ? l : "en")}">${t("nav.about")}</a><a href="${pressPath(ABOUT_LOCALES.includes(l) ? l : "en")}">${t("nav.press")}</a><a href="${MAIN_REPO}">GitHub</a><a href="${blogIndexPath(BLOG_UI[l] && blog.some((p) => p.lang === l) ? l : "en")}">Blog</a><a href="${pagePath(GUIDE_LOCALES.includes(l) ? l : "en", "guide")}">${t("nav.guide")}</a><a href="${pagePath(GUIDE_LOCALES.includes(l) ? l : "en", "develop")}">${t("nav.develop")}</a><a href="${pagePath(l, "mcp")}">MCP</a><a href="${pagePath(l, "donate")}">${t("nav.donate")}</a></span>
</footer>
</body>
</html>
`;
}

// ---------- pages ----------

const clientSetup = (l) => {
  const url = `${mcp.base}/mcp`;
  return {
    claudeCode: codeRow(l, `claude mcp add --transport http trefolio ${url}`),
    cursor: codeRow(l, JSON.stringify({ mcpServers: { trefolio: { url } } }, null, 2)),
    vscode: codeRow(l, JSON.stringify({ servers: { trefolio: { type: "http", url } } }, null, 2)),
  };
};
const codeRow = (l, text) => `<div class="code-row"><pre><code>${esc(text)}</code></pre><button type="button" class="btn btn-outline btn-sm copy" data-copy="${esc(text)}" data-done="${tr(l)("mcp.copied")}">${tr(l)("mcp.copy")}</button></div>`;
const clientBlock = (l, k, open) => `<details class="client"${open ? " open" : ""}><summary>${tr(l)(`mcp.connect.${k}.t`)}</summary><p>${tr(l)(`mcp.connect.${k}.d`)}</p>${clientSetup(l)[k] ?? ""}</details>`;

const home = (l) => homePage({
  l, t: tr(l), esc, icon: ICON, mcp, example, asset,
  openSource: pagePath(l, "open-source"), mcpPath: pagePath(l, "mcp"), donatePath: pagePath(l, "donate"),
  clientBlock: (k, open) => clientBlock(l, k, open), codeBlock: (text) => codeRow(l, text),
});

// The self-hosted portfolio app: the home page until January 2027.
function openSourcePage(l) {
  const t = tr(l);
  const guide = pagePath(GUIDE_LOCALES.includes(l) ? l : "en", "guide");
  const features = [1, 2, 3, 4, 5, 6]
    .map((i) => `<div class="card"><h3>${t(`features.f${i}.title`)}</h3><p>${t(`features.f${i}.desc`)}</p></div>`)
    .join("");
  const eco = [
    ["warren", MAIN_REPO],
    ["clara", `${GH}/etracker`],
    ["will", `${GH}/notetaker`],
    ["accounts", `${GH}/trefolio-accounts`],
  ]
    .map(
      ([k, url]) => `<div class="card eco"><p class="eco-role">${t(`eco.${k}.role`)}</p><h3>${t(`eco.${k}.name`)}</h3><p>${t(`eco.${k}.desc`)}</p><a href="${url}">${t("eco.repo")} →</a></div>`,
    )
    .join("");
  const repos = REPOS.map((r) => {
    const name = r.url.replace("https://github.com/", "");
    const link = r.public === false
      ? `<span class="repo-name muted">${esc(name)}</span> <span class="tag">${t("repos.soon")}</span>`
      : `<a class="repo-name" href="${r.url}">${esc(name)}</a>`;
    return `<li>${link}<span class="repo-desc">${t(`repos.${r.key}`)}</span></li>`;
  }).join("");
  const steps = [1, 2, 3]
    .map((i) => `<div><div class="step-num">${i}</div><h3>${t(`install.s${i}.title`)}</h3><p>${t(`install.s${i}.desc`)}</p></div>`)
    .join("");
  const coins = donate.coins.map((c) => `<span class="coin-chip">${esc(c.label)}</span>`).join("");
  const bullets = (keys) => keys.map((k) => `<li>${ICON.check}<span>${t(k)}</span></li>`).join("");

  return `
<section class="hero wrap">
  <div class="hero-copy">
    <p class="kicker">${t("hero.kicker")}</p>
    <h1>${t("hero.title")}</h1>
    <p class="lead">${t("hero.subtitle")}</p>
    <div class="ctas">
      <a class="btn btn-primary" href="${MAIN_REPO}">${ICON.download}${t("hero.ctaDownload")}</a>
      <a class="btn btn-outline" href="${pagePath(l, "donate")}"><span class="heart">${ICON.heart}</span>${t("hero.ctaDonate")}</a>
    </div>
    <p class="small"><a href="${guide}">${t("hero.ctaGuide")} →</a></p>
  </div>
  <div class="terminal" aria-label="Quick start">
    <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
<pre><span class="c">${t("hero.terminal1")}</span>
<span class="p">$</span> git clone ${MAIN_REPO.replace("https://", "")}
<span class="c">${t("hero.terminal2")}</span>
<span class="p">$</span> cd stocktracker
<span class="c">${t("hero.terminal3")}</span>
<span class="p">$</span> ./setup.sh
<span class="ok">${t("hero.terminalReady")}</span></pre>
  </div>
</section>

<div class="wrap shot"><img src="/assets/dashboard.png" alt="${t("hero.screenshotAlt")}" width="1558" height="969" loading="lazy"></div>

<section id="features" class="band">
  <div class="wrap">
    <h2 class="center">${t("features.title")}</h2>
    <p class="sub center">${t("features.subtitle")}</p>
    <div class="grid3">${features}</div>
  </div>
</section>

<section id="mcp" class="wrap section mcp-teaser">
  <div>
    <p class="kicker">${t("home.mcp.kicker")}</p>
    <h2>${t("home.mcp.title")}</h2>
    <p class="sub">${t("home.mcp.desc")}</p>
    <ul class="checks">${bullets(["home.mcp.b1", "home.mcp.b2", "home.mcp.b3"])}</ul>
    <div class="ctas">
      <a class="btn btn-dark" href="${pagePath(l, "mcp")}">${t("home.mcp.cta")} →</a>
    </div>
  </div>
  <div class="terminal" aria-label="MCP">
    <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
<pre><span class="c"># ${t("mcp.endpointLabel")}</span>
${esc(`${mcp.base}/mcp`)}

<span class="c"># Claude Code</span>
<span class="p">$</span> claude mcp add --transport http trefolio ${esc(`${mcp.base}/mcp`)}</pre>
  </div>
</section>

<section id="ecosystem" class="wrap section">
  <h2>${t("eco.title")}</h2>
  <p class="sub">${t("eco.subtitle")}</p>
  <div class="grid4">${eco}</div>
</section>

<section id="devices" class="band">
  <div class="wrap">
    <p class="kicker amber">${t("devices.kicker")}</p>
    <h2>${t("devices.title")}</h2>
    <p class="sub">${t("devices.subtitle")}</p>
    <div class="devices">
      <article class="device">
        <div class="device-shots single"><img src="/assets/trefolio-leaf.png" alt="${t("devices.leaf.alt")}" width="420" height="520" loading="lazy"></div>
        <h3>${t("devices.leaf.name")}</h3>
        <p>${t("devices.leaf.desc")}</p>
        <ul class="checks">${bullets(["devices.leaf.b1", "devices.leaf.b2", "devices.leaf.b3"])}</ul>
        <div class="ctas">
          <a class="btn btn-dark" href="${MAIN_REPO}/tree/main/lilygo-t4s3">${ICON.download}${t("devices.ctaFirmware")}</a>
          <a class="link" href="${guide}#trefolio-leaf">${t("devices.ctaFlash")} →</a>
        </div>
      </article>
      <article class="device">
        <div class="device-shots"><img src="/assets/crypto-leaf-home.png" alt="${t("devices.crypto.alt")}" width="600" height="450" loading="lazy"><img src="/assets/crypto-leaf-btc.png" alt="${t("devices.crypto.alt2")}" width="600" height="450" loading="lazy"></div>
        <h3>${t("devices.crypto.name")}</h3>
        <p>${t("devices.crypto.desc")}</p>
        <ul class="checks">${bullets(["devices.crypto.b1", "devices.crypto.b2", "devices.crypto.b3", "devices.crypto.b4"])}</ul>
        <div class="ctas">
          <a class="btn btn-dark" href="${GH}/cryptotracker">${ICON.download}${t("devices.ctaFirmware")}</a>
          <a class="link" href="${guide}#crypto-wallet-leaf">${t("devices.ctaFlash")} →</a>
        </div>
        <p class="small"><a href="${GH}/scripteablecrypto">${t("devices.crypto.widget")}</a></p>
      </article>
    </div>
  </div>
</section>

<section id="install" class="wrap section">
  <h2>${t("install.title")}</h2>
  <div class="grid3 steps">${steps}</div>
  <div class="ctas">
    <a class="btn btn-dark" href="${MAIN_REPO}/archive/refs/heads/main.zip">${ICON.download}${t("install.ctaZip")}</a>
    <a class="link" href="${guide}">${t("install.ctaGuide")}</a>
  </div>
</section>

<section id="code" class="band">
  <div class="wrap">
    <h2>${t("repos.title")}</h2>
    <p class="sub">${t("repos.subtitle")}</p>
    <ul class="repos">${repos}</ul>
  </div>
</section>

<section id="donate" class="dark">
  <div class="wrap donate-teaser">
    <div>
      <h2>${t("donate.title")}</h2>
      <p class="sub">${t("donate.subtitle")}</p>
      <div class="coin-chips">${coins}</div>
    </div>
    <a class="btn btn-primary btn-lg" href="${pagePath(l, "donate")}">${ICON.heart}${t("donate.cta")}</a>
  </div>
</section>`;
}

function donatePage(l) {
  const t = tr(l);
  const strings = Object.fromEntries(
    Object.keys(messages.en).filter((k) => k.startsWith("donate.")).map((k) => [k.slice(7), messages[l][k]]),
  );
  const config = JSON.stringify({ coins: donate.coins, strings, presets: [5, 10, 25], locale: l }).replace(/</g, "\\u003c");
  const coinButtons = donate.coins
    .map((c, i) => `<button type="button" class="choice" data-coin="${c.id}" aria-pressed="${i === 0}">${esc(c.label)}</button>`)
    .join("");
  const amountButtons = [5, 10, 25]
    .map((a) => `<button type="button" class="choice" data-amount="${a}" aria-pressed="false">€${a}</button>`)
    .join("");
  const fallback = donate.coins
    .map((c) => `<li><strong>${esc(c.label)}</strong> <code>${esc(c.address)}</code></li>`)
    .join("");
  const first = donate.coins[0];
  return `
<section class="wrap donate-app">
  <h1>${t("donate.page.title")}</h1>
  <p class="lead">${t("donate.page.subtitle")}</p>
  <div class="donate-grid">
    <div class="donate-form">
      <fieldset>
        <legend>${t("donate.step1")}</legend>
        <div class="choices" id="coin-choices">${coinButtons}</div>
      </fieldset>
      <fieldset>
        <legend>${t("donate.step2")}</legend>
        <div class="choices" id="amount-choices">
          ${amountButtons}
          <button type="button" class="choice" data-amount="custom" aria-pressed="false">${t("donate.custom")}</button>
          <button type="button" class="choice" data-amount="open" aria-pressed="true">${t("donate.open")}</button>
        </div>
        <div class="custom-amount" id="custom-wrap" hidden>
          <label for="custom-amount">${t("donate.customLabel")}</label>
          <input id="custom-amount" type="number" min="1" step="1" inputmode="decimal" placeholder="50">
        </div>
      </fieldset>
      <p class="warning">${t("donate.warning")}</p>
    </div>
    <div class="donate-result" aria-live="polite">
      <p class="legend">${t("donate.step3")}</p>
      <div class="qr" id="qr" role="img" aria-label="${t("donate.qrAlt")}"></div>
      <p class="small center">${t("donate.scan")}</p>
      <p class="amount-line" id="amount-line">${t("donate.sendAny")}</p>
      <label class="addr-label" for="address">${t("donate.address")}</label>
      <div class="addr-row">
        <input id="address" readonly value="${esc(first.address)}">
        <button type="button" class="btn btn-outline btn-sm" id="copy">${t("donate.copy")}</button>
      </div>
      <div class="ctas">
        <a class="btn btn-primary" id="open-wallet" href="bitcoin:${esc(first.address)}">${t("donate.openWallet")}</a>
        <button type="button" class="btn btn-dark" id="pay-browser" hidden>${t("donate.payBrowser")}</button>
      </div>
      <p class="small" id="pay-hint" hidden>${t("donate.payBrowserHint")}</p>
      <p class="status" id="status" role="status"></p>
      <noscript><p>${t("donate.noscript")}</p><ul class="fallback">${fallback}</ul></noscript>
    </div>
  </div>
</section>
<script type="application/json" id="donate-config">${config}</script>
<script src="${asset("qrcode.js")}" defer></script>
<script src="${asset("donate.js")}" defer></script>`;
}

function mcpPage(l) {
  const t = tr(l);
  const url = `${mcp.base}/mcp`;
  const minPrice = Math.min(...mcp.tools.map((x) => x.price_sats));
  const sats = (n) => `${n.toLocaleString(l)} sats`;
  // assets/mcp.js replaces every price below with the live one; this snapshot is what no-JS readers see.
  const trialTag = (n) => (n > 0 ? `<span class="tag">${n === 1 ? t("mcp.tools.trial") : t("mcp.tools.trialN").replace("{n}", n)}</span>` : "");
  const priceLabel = (x) => `${sats(x.price_sats)}${x.price_usdc ? ` · ${esc(x.price_usdc)} USDC` : ""}`;
  const packs = [Math.max(mcp.credits.min_sats, minPrice), ...mcp.credits_bonus.map((b) => b.from_sats)]
    .map((pay) => {
      const pct = Math.max(0, ...mcp.credits_bonus.filter((b) => pay >= b.from_sats).map((b) => b.bonus_pct));
      const get = pay + Math.floor((pay * pct) / 100);
      return `<tr><td>${sats(pay)}</td><td>${sats(get)}${pct ? ` <span class="tag">+${pct}%</span>` : ""}</td><td>${Math.floor(get / minPrice).toLocaleString(l)}</td></tr>`;
    })
    .join("");
  const packExample = sats(mcp.credits_bonus[0]?.from_sats ?? mcp.credits.min_sats);
  const steps = (keys) => `<ol class="pay-steps">${keys.map((k) => `<li>${t(k).replace("{amount}", packExample)}</li>`).join("")}</ol>`;
  const lightning = [1, 2, 3, 4, 5].map((n) => `<li><strong>${t(`mcp.steps.l${n}.t`)}</strong><p>${t(`mcp.steps.l${n}.d`)}</p></li>`).join("");
  const js = {
    // Text the script needs, in this page's language.
    locale: l, free: messages[l]["mcp.tools.freeTag"], trial: messages[l]["mcp.tools.trial"], trialN: messages[l]["mcp.tools.trialN"],
    live: messages[l]["mcp.price.live"], from: messages[l]["mcp.price.from"], creditsSub: messages[l]["mcp.credits.sub"],
  };
  const code = (text) => codeRow(l, text);
  const can = [1, 2, 3, 4].map((i) => `<li>${ICON.check}<span><strong>${t(`mcp.can.b${i}.t`)}</strong> ${t(`mcp.can.b${i}.d`)}</span></li>`).join("");
  const paid = mcp.tools
    .map((x) => `<li data-tool="${esc(x.name)}"><code class="tool-name">${esc(x.name)}</code><span class="tool-price">${priceLabel(x)}</span>${trialTag(x.free_trial_per_day)}<span class="repo-desc">${t(`mcp.tool.${x.name}`)}</span></li>`)
    .join("");
  const free = mcp.free_tools
    .map((name) => `<li><code class="tool-name">${esc(name)}</code><span class="tool-price">${t("mcp.tools.freeTag")}</span><span class="repo-desc">${t(`mcp.tool.${name}`)}</span></li>`)
    .join("");
  const flow = [1, 2, 3, 4].map((i) => `<div><div class="step-num">${i}</div><p>${t(`mcp.flow.s${i}`)}</p></div>`).join("");
  const clients = ["claude", "claudeCode", "cursor", "vscode", "chatgpt"].map((k, i) => clientBlock(l, k, i === 0)).join("");
  const endpoints = mcp.servers
    .filter((x) => x.id !== "all")
    .map((x) => `<li><code>${esc(x.url)}</code> <span class="muted">${x.tools.map(esc).join(", ")}</span></li>`)
    .join("");
  const faq = [1, 2, 3, 4, 5, 6].map((i) => `<details class="faq"><summary>${t(`mcp.faq.q${i}`)}</summary><p>${t(`mcp.faq.a${i}`)}</p></details>`).join("");
  const devLinks = [
    ["llms.txt", "/llms.txt"],
    ["mcp.json", "/.well-known/mcp.json"],
    ["server.json", "/server.json"],
    ["OpenAPI", "/openapi.json"],
    ["pricing.json", "/pricing.json"],
    ["Privacy", "/privacy"],
  ]
    .map(([label, path]) => `<a class="btn btn-outline btn-sm" href="${mcp.base}${path}">${label}</a>`)
    .join("");
  const develop = pagePath(GUIDE_LOCALES.includes(l) ? l : "en", "develop");

  return `
<section class="hero wrap">
  <div class="hero-copy">
    <p class="kicker">${t("mcp.kicker")}</p>
    <h1>${t("mcp.title")}</h1>
    <p class="lead">${t("mcp.lead")}</p>
    <p class="price-from" id="price-from">${t("mcp.price.from").replace("{price}", sats(minPrice))}</p>
    <p class="legend">${t("mcp.endpointLabel")}</p>
    ${code(url)}
    <div class="ctas">
      <a class="btn btn-primary" href="#connect">${t("mcp.ctaConnect")}</a>
      <a class="btn btn-outline" href="#tools">${t("mcp.ctaPrices")}</a>
      <a class="btn btn-outline" href="#pay" id="cta-pay">${t("mcp.ctaPay")}</a>
    </div>
    <p class="notice">${t("mcp.hosted")} <a href="${develop}">${t("nav.develop")} →</a></p>
  </div>
</section>

<section class="band">
  <div class="wrap">
    <h2>${t("mcp.can.title")}</h2>
    <ul class="checks checks-lg">${can}</ul>
  </div>
</section>

<section id="tools" class="wrap section">
  <h2>${t("mcp.tools.title")}</h2>
  <p class="sub">${t("mcp.tools.sub")}</p>
  <p class="small" id="price-status" role="status">${t("mcp.price.snapshot").replace("{date}", new Date(`${mcp.synced}T12:00:00Z`).toLocaleDateString(l, { dateStyle: "long", timeZone: "UTC" }))} <a href="${mcp.base}/pricing.json">pricing.json</a></p>
  <h3>${t("mcp.tools.paid")}</h3>
  <ul class="repos tools" id="paid-tools">${paid}</ul>
  <div id="credits">
  <h3>${t("mcp.credits.title")}</h3>
  <p class="small" id="credits-sub">${t("mcp.credits.sub").replace("{min}", sats(mcp.credits.min_sats))}</p>
  <div class="table-wrap"><table class="price-table"><thead><tr><th>${t("mcp.credits.pay")}</th><th>${t("mcp.credits.get")}</th><th>${t("mcp.credits.calls")}</th></tr></thead><tbody id="credit-packs">${packs}</tbody></table></div>
  </div>
  <h3>${t("mcp.tools.free")}</h3>
  <ul class="repos tools">${free}</ul>
</section>

<section class="band">
  <div class="wrap">
    <h2>${t("mcp.flow.title")}</h2>
    <div class="grid4 steps">${flow}</div>
  </div>
</section>

<section id="connect" class="wrap section">
  <h2>${t("mcp.connect.title")}</h2>
  <p class="sub">${t("mcp.connect.sub")}</p>
  <div class="clients">${clients}
    <details class="client"><summary>${t("mcp.connect.other.t")}</summary><p>${t("mcp.connect.other.d")}</p><ul class="endpoints">${endpoints}</ul></details>
  </div>
</section>

<section id="pay" class="band">
  <div class="wrap">
    <h2>${t("mcp.steps.title")}</h2>
    <p class="sub">${t("mcp.steps.sub")}</p>
    <ol class="pay-steps pay-main">${lightning}</ol>
    <p class="notice">${t("mcp.steps.note")} ${t("mcp.pay.refund")}</p>
    <div class="pay-other">
      <div class="card"><h3>${t("mcp.steps.credits.t")}</h3>${steps(["mcp.steps.c1", "mcp.steps.c2", "mcp.steps.c3", "mcp.steps.c4"])}</div>
      <div class="card" id="pay-usdc"><h3>${t("mcp.steps.usdc.t")}</h3>${steps(["mcp.steps.u1", "mcp.steps.u2", "mcp.steps.u3"])}</div>
    </div>
  </div>
</section>

<section class="wrap section">
  <h2>${t("mcp.faq.title")}</h2>
  <div class="faqs">${faq}</div>
</section>

<section class="dark">
  <div class="wrap">
    <h2>${t("mcp.dev.title")}</h2>
    <p class="sub">${t("mcp.dev.sub")}</p>
    <div class="ctas dev-links">${devLinks}</div>
  </div>
</section>
<script type="application/json" id="mcp-i18n">${JSON.stringify(js).replace(/</g, "\\u003c")}</script>
<script src="${asset("copy.js")}" defer></script>
<script src="${asset("mcp.js")}" defer></script>`;
}

function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#?\w+;/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function guidePage(l, folder = "guide") {
  const t = tr(l);
  const md = readFileSync(join(ROOT, folder, `${l}.md`), "utf8");
  const toc = [];
  let html = marked.parse(md, { gfm: true });
  html = html.replace(/<h([23])>(.*?)<\/h\1>/g, (_, level, inner) => {
    const explicit = inner.match(/\s*\{#([a-z0-9-]+)\}\s*$/);
    const label = explicit ? inner.replace(explicit[0], "") : inner;
    const id = explicit ? explicit[1] : slugify(label);
    if (level === "2") toc.push({ id, label });
    return `<h${level} id="${id}">${label}</h${level}>`;
  });
  // Tables scroll on phones instead of overflowing the page.
  html = html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");
  const tocHtml = toc.map((h) => `<li><a href="#${h.id}">${h.label}</a></li>`).join("");
  return `
<div class="wrap guide-layout">
  <aside class="toc" aria-label="${t("guide.toc")}">
    <p class="toc-title">${t("guide.toc")}</p>
    <ol>${tocHtml}</ol>
    <p class="small">${t(folder === "guide" ? "guide.onlyIn" : "develop.onlyIn")}</p>
  </aside>
  <article class="guide prose">
    <p class="small"><a href="${pagePath(l, "")}">${t("guide.back")}</a></p>
    ${html}
  </article>
</div>`;
}

// /about: the founder's story (EN, ES). Same URL as the old app page, no trailing slash.
const ABOUT_LOCALES = ["en", "es"];
const aboutPath = (l) => (l === "en" ? "/about" : `/${l}/about`);
// /press: launch announcements (EN, ES), same layout as /about.
const pressPath = (l) => (l === "en" ? "/press" : `/${l}/press`);
const PRESS_DATE = "2026-12-20";
function aboutPage(l, folder = "about") {
  const html = marked.parse(readFileSync(join(ROOT, folder, `${l}.md`), "utf8"), { gfm: true });
  return `
<div class="wrap about">
  <article class="guide prose">
    ${html}
  </article>
</div>`;
}

function notFound() {
  const t = tr("en");
  return `
<section class="wrap section center notfound">
  <h1>${t("notFound.title")}</h1>
  <p class="lead">${t("notFound.desc")}</p>
  <div class="ctas center-row">
    <a class="btn btn-primary" href="/">${t("notFound.cta")}</a>
    <a class="btn btn-outline" href="${MAIN_REPO}">${ICON.github}GitHub</a>
  </div>
</section>`;
}


// ---------- blog (articles from the hosted-service era, kept at their original URLs) ----------

const blog = JSON.parse(readFileSync(join(ROOT, "data", "blog.json"), "utf8")).posts;
const BLOG_LANGS = ["en", "es", "fr", "de", "it", "pt", "nl", "pl", "sv", "da", "fi"];
const BLOG_UI = {
  en: { title: "Blog", sub: "Guides and articles for European investors.", all: "All articles", note: "Written when trefolio was a hosted service. trefolio is now free, open-source software you run yourself: prices, plans and sign-up links in this article no longer apply.", cta: "Install trefolio" },
  es: { title: "Blog", sub: "Guías y artículos para inversores europeos.", all: "Todos los artículos", note: "Escrito cuando trefolio era un servicio alojado. Ahora trefolio es software libre y gratuito que instalas tú: los precios, planes y enlaces de registro de este artículo ya no aplican.", cta: "Instalar trefolio" },
  fr: { title: "Blog", sub: "Guides et articles pour les investisseurs européens.", all: "Tous les articles", note: "Rédigé lorsque trefolio était un service hébergé. trefolio est désormais un logiciel libre et gratuit que vous installez vous-même : les prix, offres et liens d'inscription de cet article ne s'appliquent plus.", cta: "Installer trefolio" },
  de: { title: "Blog", sub: "Anleitungen und Artikel für europäische Anleger.", all: "Alle Artikel", note: "Geschrieben, als trefolio ein gehosteter Dienst war. trefolio ist jetzt kostenlose Open-Source-Software, die Sie selbst betreiben: Preise, Tarife und Registrierungslinks in diesem Artikel gelten nicht mehr.", cta: "trefolio installieren" },
  it: { title: "Blog", sub: "Guide e articoli per investitori europei.", all: "Tutti gli articoli", note: "Scritto quando trefolio era un servizio in hosting. Ora trefolio è software libero e gratuito che installi tu: prezzi, piani e link di registrazione in questo articolo non sono più validi.", cta: "Installa trefolio" },
  pt: { title: "Blog", sub: "Guias e artigos para investidores europeus.", all: "Todos os artigos", note: "Escrito quando o trefolio era um serviço alojado. Agora o trefolio é software livre e gratuito que instala você mesmo: preços, planos e ligações de registo deste artigo já não se aplicam.", cta: "Instalar o trefolio" },
  nl: { title: "Blog", sub: "Gidsen en artikelen voor Europese beleggers.", all: "Alle artikelen", note: "Geschreven toen trefolio een gehoste dienst was. trefolio is nu gratis opensourcesoftware die u zelf draait: prijzen, abonnementen en aanmeldlinks in dit artikel gelden niet meer.", cta: "trefolio installeren" },
  pl: { title: "Blog", sub: "Poradniki i artykuły dla europejskich inwestorów.", all: "Wszystkie artykuły", note: "Napisane, gdy trefolio było usługą hostowaną. Teraz trefolio to darmowe oprogramowanie open source, które uruchamiasz sam: ceny, plany i linki rejestracji w tym artykule już nie obowiązują.", cta: "Zainstaluj trefolio" },
  sv: { title: "Blogg", sub: "Guider och artiklar för europeiska investerare.", all: "Alla artiklar", note: "Skriven när trefolio var en värdtjänst. trefolio är nu fri programvara med öppen källkod som du kör själv: priser, abonnemang och registreringslänkar i artikeln gäller inte längre.", cta: "Installera trefolio" },
  da: { title: "Blog", sub: "Guides og artikler for europæiske investorer.", all: "Alle artikler", note: "Skrevet da trefolio var en hostet tjeneste. trefolio er nu gratis open source-software, du selv kører: priser, abonnementer og tilmeldingslinks i artiklen gælder ikke længere.", cta: "Installér trefolio" },
  fi: { title: "Blogi", sub: "Oppaita ja artikkeleita eurooppalaisille sijoittajille.", all: "Kaikki artikkelit", note: "Kirjoitettu, kun trefolio oli hostattu palvelu. trefolio on nyt ilmainen avoimen lähdekoodin ohjelmisto, jota ajat itse: artikkelin hinnat, tilaukset ja rekisteröitymislinkit eivät ole enää voimassa.", cta: "Asenna trefolio" },
};
// Same URLs as the old Next.js blog (no trailing slash), so search engines keep them.
// Written as <path>.html; Vercel cleanUrls serves them without the extension.
const blogIndexPath = (lang) => (lang === "en" ? "/blog" : `/blog/${lang}`);
const blogPostPath = (p) => (p.lang === "en" ? `/blog/${p.slug}` : `/blog/${p.lang}/${p.slug}`);
// Site chrome (nav, footer) exists only in LOCALES; other blog languages use English chrome.
const chromeLang = (lang) => (LOCALES.includes(lang) ? lang : "en");

// Translations of one article, from any post's `alternates` map (lang → slug).
function blogTranslations(post) {
  const group = new Map([[post.lang, post.slug]]);
  for (const p of blog) {
    const alt = p.alternates;
    if (!alt) continue;
    if (alt[post.lang] === post.slug || (p.lang === post.lang && p.slug === post.slug)) {
      for (const [lang, slug] of Object.entries(alt)) if (blog.some((q) => q.lang === lang && q.slug === slug)) group.set(lang, slug);
    }
  }
  return [...group].map(([lang, slug]) => ({ lang, path: blogPostPath({ lang, slug }) }));
}

const fmtDate = (lang, d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, { year: "numeric", month: "long", day: "numeric" });

function blogIndex(lang) {
  const ui = BLOG_UI[lang];
  const items = blog
    .filter((p) => p.lang === lang)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((p) => `<li class="card"><a href="${blogPostPath(p)}"><h2>${esc(p.title)}</h2></a><p>${esc(p.description)}</p><p class="small"><time datetime="${p.date}">${fmtDate(lang, p.date)}</time> · ${esc(p.readingTime)}</p></li>`)
    .join("");
  const other = BLOG_LANGS.filter((x) => x !== lang && blog.some((p) => p.lang === x))
    .map((x) => `<a href="${blogIndexPath(x)}" lang="${x}">${x.toUpperCase()}</a>`)
    .join(" · ");
  return `
<section class="wrap section">
  <h1>${ui.title}</h1>
  <p class="lead">${ui.sub}</p>
  <p class="notice">${ui.note}</p>
  <ul class="blog-list">${items}</ul>
  <p class="small">${other}</p>
</section>`;
}

function blogPostBody(p) {
  const ui = BLOG_UI[p.lang];
  return `
<div class="wrap guide-layout">
  <article class="guide prose" lang="${p.lang}">
    <p class="small"><a href="${blogIndexPath(p.lang)}">← ${ui.all}</a></p>
    <h1>${esc(p.title)}</h1>
    <p class="small"><time datetime="${p.date}">${fmtDate(p.lang, p.date)}</time> · ${esc(p.readingTime)}</p>
    <p class="notice">${ui.note} <a href="${pagePath(GUIDE_LOCALES.includes(p.lang) ? p.lang : "en", "guide")}">${ui.cta} →</a></p>
    ${p.content}
  </article>
</div>`;
}

function blogJsonLd(p) {
  const data = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: p.title,
    description: p.description,
    datePublished: p.date,
    inLanguage: p.lang,
    keywords: p.keywords.join(", "),
    image: `${SITE_URL}${p.image ?? "/assets/dashboard.png"}`,
    mainEntityOfPage: `${SITE_URL}${blogPostPath(p)}`,
    publisher: { "@type": "Organization", name: "trefolio", url: SITE_URL },
  };
  return `<meta name="keywords" content="${esc(p.keywords.join(", "))}">
<meta property="article:published_time" content="${p.date}">
<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

// ---------- write ----------

function write(relPath, content) {
  const file = join(DIST, relPath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, "assets"), join(DIST, "assets"), { recursive: true });
cpSync(join(ROOT, "node_modules", "qrcode-generator", "dist", "qrcode.js"), join(DIST, "assets", "qrcode.js"));

const urls = [];
for (const l of LOCALES) {
  const t = tr(l);
  const ldTag = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
  const homeLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "trefolio",
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any",
    description: messages[l]["meta.description"],
    url: `${SITE_URL}${pagePath(l, "")}`,
    inLanguage: l,
    areaServed: ["ES", "PT", "NL", "DE"],
  };
  const appLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "trefolio",
    applicationCategory: "FinanceApplication",
    operatingSystem: "Web, iOS, Android",
    description: messages[l]["os.meta.description"],
    url: `${SITE_URL}${pagePath(l, "open-source")}`,
    inLanguage: l,
    license: "https://opensource.org/licenses/MIT",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    codeRepository: MAIN_REPO,
  };
  write(join(base(l), "index.html"), layout({ l, page: "", title: t("meta.title"), description: t("meta.description"), body: home(l), extraHead: ldTag(homeLd) }));
  write(
    join(base(l), "open-source", "index.html"),
    layout({ l, page: "open-source", title: t("os.meta.title"), description: t("os.meta.description"), body: openSourcePage(l), extraHead: ldTag(appLd) }),
  );
  write(
    join(base(l), "donate", "index.html"),
    layout({ l, page: "donate", title: t("donate.meta.title"), description: t("donate.meta.description"), body: donatePage(l) }),
  );
  const mcpLd = {
    "@context": "https://schema.org",
    "@type": "WebAPI",
    name: "trefolio MCP server",
    description: messages[l]["mcp.meta.description"],
    url: `${SITE_URL}${pagePath(l, "mcp")}`,
    inLanguage: l,
    documentation: `${mcp.base}/llms.txt`,
    provider: { "@type": "Organization", name: "trefolio", url: SITE_URL },
  };
  write(
    join(base(l), "mcp", "index.html"),
    layout({ l, page: "mcp", title: t("mcp.meta.title"), description: t("mcp.meta.description"), body: mcpPage(l), extraHead: `<script type="application/ld+json">${JSON.stringify(mcpLd).replace(/</g, "\\u003c")}</script>` }),
  );
  urls.push(pagePath(l, ""), pagePath(l, "open-source"), pagePath(l, "donate"), pagePath(l, "mcp"));
}
for (const l of GUIDE_LOCALES) {
  const t = tr(l);
  write(
    join(base(l), "guide", "index.html"),
    layout({ l, page: "guide", title: `${t("guide.title")} — trefolio`, description: t("meta.description"), body: guidePage(l), locales: GUIDE_LOCALES }),
  );
  urls.push(pagePath(l, "guide"));
  write(
    join(base(l), "develop", "index.html"),
    layout({ l, page: "develop", title: `${t("develop.title")} — trefolio`, description: t("develop.description"), body: guidePage(l, "develop"), locales: GUIDE_LOCALES }),
  );
  urls.push(pagePath(l, "develop"));
}
const blogIndexLangs = BLOG_LANGS.filter((x) => blog.some((p) => p.lang === x));
const blogIndexAlternates = [
  ...blogIndexLangs.map((x) => ({ lang: x, path: blogIndexPath(x) })),
  { lang: "x-default", path: blogIndexPath("en") },
];
for (const lang of blogIndexLangs) {
  const ui = BLOG_UI[lang];
  write(
    `${blogIndexPath(lang)}.html`,
    layout({ l: chromeLang(lang), htmlLang: lang, page: "", title: `${ui.title} — trefolio`, description: ui.sub, body: blogIndex(lang), canonical: blogIndexPath(lang), hreflangs: blogIndexAlternates }),
  );
  urls.push(blogIndexPath(lang));
}
for (const p of blog) {
  const alts = blogTranslations(p);
  const en = alts.find((a) => a.lang === "en");
  write(
    `${blogPostPath(p)}.html`,
    layout({
      l: chromeLang(p.lang),
      htmlLang: p.lang,
      page: "",
      title: `${esc(p.title)} — trefolio`,
      description: esc(p.description),
      body: blogPostBody(p),
      canonical: blogPostPath(p),
      hreflangs: alts.length > 1 ? [...alts, ...(en ? [{ lang: "x-default", path: en.path }] : [])] : [],
      ogType: "article",
      ogImage: p.image ?? "/assets/dashboard.png",
      extraHead: blogJsonLd(p),
    }),
  );
  urls.push(blogPostPath(p));
}
for (const l of ABOUT_LOCALES) {
  const t = tr(l);
  const ld = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: t("about.title"),
    url: `${SITE_URL}${aboutPath(l)}`,
    inLanguage: l,
    mainEntity: { "@type": "Person", name: "Marcos C. Suarez", jobTitle: "Founder", worksFor: { "@type": "Organization", name: "trefolio", url: SITE_URL } },
  };
  write(
    `${aboutPath(l)}.html`,
    layout({
      l,
      page: "",
      title: `${t("about.title")} — trefolio`,
      description: t("about.description"),
      body: aboutPage(l),
      canonical: aboutPath(l),
      hreflangs: [...ABOUT_LOCALES.map((x) => ({ lang: x, path: aboutPath(x) })), { lang: "x-default", path: aboutPath("en") }],
      extraHead: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
    }),
  );
  urls.push(aboutPath(l));
}
for (const l of ABOUT_LOCALES) {
  const t = tr(l);
  const ld = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: messages[l]["press.title"],
    description: messages[l]["press.description"],
    datePublished: PRESS_DATE,
    inLanguage: l,
    mainEntityOfPage: `${SITE_URL}${pressPath(l)}`,
    publisher: { "@type": "Organization", name: "trefolio", url: SITE_URL },
  };
  write(
    `${pressPath(l)}.html`,
    layout({
      l,
      page: "",
      title: `${t("press.title")} — trefolio`,
      description: t("press.description"),
      body: aboutPage(l, "press"),
      canonical: pressPath(l),
      hreflangs: [...ABOUT_LOCALES.map((x) => ({ lang: x, path: pressPath(x) })), { lang: "x-default", path: pressPath("en") }],
      ogType: "article",
      extraHead: `<meta property="article:published_time" content="${PRESS_DATE}">\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
    }),
  );
  urls.push(pressPath(l));
}
write("404.html", layout({ l: "en", page: "", title: "trefolio", description: messages.en["meta.description"], body: notFound() }));
write(
  "llms.txt",
  `# trefolio

> ${messages.en["meta.description"]}

Two separate products share the name:
1. Hosted tax tools for AI assistants (this site's home page): pay per call, no account, trades are never stored.
2. An open-source portfolio app that each user hosts. It has no hosted version.

## Hosted tax tools
- [Agent instructions, tools and prices](https://mcp.trefolio.com/llms.txt): MCP and REST for Portugal, Spain, the Netherlands and Germany
- [How to connect and pay](${SITE_URL}/mcp/)

## Open-source portfolio app
- [Overview](${SITE_URL}/open-source/)
- [Setup guide](${SITE_URL}/guide/): install, market data, imports, AI features
- [Portfolio MCP server](${SITE_URL}/guide/#mcp): connect an assistant to your own installation
- [Developer guide](${SITE_URL}/develop/)
- [Source code](${MAIN_REPO})

## News
- [Launch announcement](${SITE_URL}/press)
`,
);
write(`${INDEXNOW_KEY}.txt`, INDEXNOW_KEY);
write("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`)
    .join("\n")}\n</urlset>\n`,
);
console.log(`Built ${urls.length} pages + 404 into site/dist`);
