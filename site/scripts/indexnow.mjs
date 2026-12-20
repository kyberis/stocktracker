// Tells Bing and other IndexNow search engines which pages changed (Google does not use IndexNow).
//   node scripts/indexnow.mjs <old dist> <new dist>   → pages added, changed or removed
//   node scripts/indexnow.mjs --all <dist>            → every page in the sitemap
// Add --dry-run to print the pages without sending them.
// Run by .github/workflows/indexnow.yml after each production deployment.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Public by design: search engines read it at https://trefolio.com/<key>.txt to check we own the site.
export const INDEXNOW_KEY = "5cb7d18879138457c8b81faac90123bc";
const HOST = "trefolio.com";
const ENDPOINT = "https://api.indexnow.org/indexnow";

export function pageFile(dist, url) {
  const path = new URL(url).pathname;
  return join(dist, path.endsWith("/") ? `${path}index.html` : `${path}.html`);
}

export function sitemapUrls(dist) {
  const xml = readFileSync(join(dist, "sitemap.xml"), "utf8");
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
}

// The header and footer are shared by every page: a new footer link is not a content change.
function content(dist, url) {
  const file = pageFile(dist, url);
  if (!existsSync(file)) return null;
  return readFileSync(file, "utf8")
    .replace(/<header class="nav[\s\S]*?<\/header>/, "")
    .replace(/<footer class="footer[\s\S]*?<\/footer>/, "");
}

export function diffPages(oldDist, newDist) {
  const before = sitemapUrls(oldDist);
  const after = sitemapUrls(newDist);
  return {
    live: after.filter((u) => !before.includes(u) || content(oldDist, u) !== content(newDist, u)),
    removed: before.filter((u) => !after.includes(u)),
  };
}

// A deployment can take a few seconds to reach every edge location.
async function waitUntilLive(urls, attempts = 12, delayMs = 5000) {
  let pending = urls;
  for (let i = 0; i < attempts && pending.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, delayMs));
    const ok = await Promise.all(
      pending.map((u) => fetch(u, { redirect: "manual", signal: AbortSignal.timeout(10_000) }).then((r) => r.status === 200, () => false)),
    );
    pending = pending.filter((_, j) => !ok[j]);
  }
  if (pending.length) throw new Error(`Not live yet, nothing sent:\n${pending.join("\n")}`);
}

async function main(args) {
  const dryRun = args.includes("--dry-run");
  const all = args.includes("--all");
  const dirs = args.filter((a) => !a.startsWith("--"));
  if (dirs.length !== (all ? 1 : 2)) throw new Error("Usage: indexnow.mjs <old dist> <new dist> | --all <dist>");
  const { live, removed } = all ? { live: sitemapUrls(dirs[0]), removed: [] } : diffPages(dirs[0], dirs[1]);
  const urlList = [...live, ...removed];
  console.log(urlList.length ? urlList.join("\n") : "No page changed.");
  if (dryRun || !urlList.length) return;

  const keyLocation = `https://${HOST}/${INDEXNOW_KEY}.txt`;
  await waitUntilLive([keyLocation, ...live]);
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: INDEXNOW_KEY, keyLocation, urlList }),
    signal: AbortSignal.timeout(30_000),
  });
  // 200 = accepted, 202 = accepted, key check pending.
  if (!res.ok) throw new Error(`IndexNow answered ${res.status}: ${await res.text()}`);
  console.log(`Sent ${urlList.length} pages to IndexNow (${res.status}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
