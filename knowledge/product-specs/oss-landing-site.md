# Open-source landing site (trefolio.com)

> Static site that sells the open-source ecosystem: download CTA, crypto donate app, and a beginner setup guide.

## 1. Summary

Since 2026-12-13 trefolio.com no longer runs the hosted app. It serves a static
site from `site/`: a landing page that links every repo, a `/donate` app for
BTC / ETH / SOL donations of a fixed or open amount, and a step-by-step setup
guide so anyone can download, deploy, and use trefolio (Warren), the unified
accounts IdP, Clara, Will, trefolio Leaf, and Crypto Wallet Leaf.

## 2. Status

- **Tier:** Public (no login)
- **Feature flag:** _none_
- **Health:** green
- **Owning skill:** _none_ (plain HTML/CSS/JS)

## 3. Entry points

| Type | Path | Notes |
|------|------|-------|
| Page | `site/build.mjs` → `/`, `/es/`, `/pt/`, `/fr/` | Landing, one per locale |
| Page | `site/build.mjs` → `/donate/` (+ `/es/`, `/pt/`, `/fr/`) | Donate app; logic in `site/assets/donate.js` |
| Page | `site/guide/{en,es}.md` → `/guide/`, `/es/guide/` | Setup guide |
| Page | `site/develop/{en,es}.md` → `/develop/`, `/es/develop/` | Developer guide: architecture, `./setup.sh`, own AI models, providers, MCP across apps, flags/experiments/analytics, C++ firmware |
| Page | `site/data/blog.json` → `/blog`, `/blog/<slug>`, `/blog/<lang>`, `/blog/<lang>/<slug>` | The SEO articles of the hosted era, same URLs (no trailing slash) as the old Next.js blog, with hreflang between translations, `BlogPosting` JSON-LD and a "written when trefolio was hosted" notice |
| Script | `scripts/export-blog-for-site.ts` | Regenerates `site/data/blog.json` from `src/lib/blog-posts*.ts` (`npx tsx scripts/export-blog-for-site.ts`); rewrites sign-up links to `/guide/` and screenshots to `site/assets/blog/` |
| Config | `site/vercel.json` | Static hosting, redirects of old app routes to `/`, CSP |
| Script | `site/scripts/sync-donate.mjs` | Copies addresses from README `## Donate` to `site/data/donate.json` |
| Script | `scripts/vercel-hobby-crons.mjs` | For self-hosters on Vercel Hobby: makes app crons daily |

## 4. Data model

No database. `site/data/donate.json` holds the donation addresses (source of
truth: root `README.md` `## Donate`; the build fails if they differ).
UI copy lives in `site/locales/{en,es,pt,fr}.json`; the build fails if any key
is missing or extra in a locale.

## 5. API surface

None of its own. The donate app calls public price APIs from the browser:
CoinGecko `simple/price` (EUR), falling back to Binance `ticker/price`. If both
fail, fixed amounts show an error and "Any amount" still works.

## 6. Behaviour

- Donate: coin (BTC / ETH / SOL) × amount (€5, €10, €25, custom €, any amount).
  Fixed amounts are converted at the live price and rounded **up**. Output: QR,
  copyable address, wallet deep link (BIP21 `bitcoin:`, EIP-681 `ethereum:…@1?value=wei`,
  Solana Pay `solana:`), and for ETH a "Pay with browser wallet" button
  (EIP-1193 `eth_sendTransaction`, switches to mainnet first).
- GitHub's Sponsor button (`.github/FUNDING.yml`) and the README link to `/donate/`.
- Old app routes (`/login`, `/demo`, `/portfolio`, …) redirect permanently (308) to `/`; `/docs` → `/guide/`;
  `/leaf` → `/#devices`. `/blog/*` is served, not redirected. Anything else, `/api/*` included, gets the static 404 page.
- SEO: every page has canonical + hreflang (+ `x-default`); the landing carries `SoftwareApplication`
  JSON-LD; `sitemap.xml` lists landings, donate, guide, developer guide and every blog URL.

## 7. Deployment

Vercel project `trefolio`: Root Directory `site`, framework none, install
`npm ci`, build `npm run build`, output `dist`. The root `vercel.json` (app crons)
is ignored for this project. Self-hosters deploy the repo root, unchanged.

## 8. Known gaps

- `kyberis/warrent-investment-agent` is private; the landing lists it as
  "coming soon" (`public: false` in `REPOS` in `site/build.mjs`).
- Guide exists in English and Spanish only; PT/FR landings link to the English guide.
