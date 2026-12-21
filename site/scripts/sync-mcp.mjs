// Snapshot of the hosted MCP server's tools, endpoints and prices for the /mcp page.
// The site's CSP blocks fetching mcp.trefolio.com from the browser, and the build must not
// depend on the network, so the page reads data/mcp.json. Refresh it with:
//   npm run sync:mcp
// Prices are runtime settings on the server: the page always links to the live pricing.json.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const MCP_JSON_PATH = join(ROOT, "data", "mcp.json");
const BASE = "https://mcp.trefolio.com";

// The server states the limits inside a sentence: "buy_credits (300-1000000 sats), then …".
function creditLimits(pricing) {
  const m = /buy_credits \((\d+)-(\d+) sats\)/.exec(pricing.payment_methods?.credits ?? "");
  if (!m) throw new Error("pricing.json no longer states the credit limits: update creditLimits()");
  return { min_sats: Number(m[1]), max_sats: Number(m[2]) };
}

async function getJson(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [pricing, wellKnown] = await Promise.all([getJson("/pricing.json"), getJson("/.well-known/mcp.json")]);
  const data = {
    synced: new Date().toISOString().slice(0, 10),
    base: BASE,
    servers: wellKnown.servers.map((s) => ({ id: s.id, url: s.url, tools: s.tools })),
    tools: pricing.tools.map((t) => ({
      name: t.name,
      price_sats: t.price_sats,
      price_usdc: t.price_usdc,
      free_trial_per_day: t.free_trial_per_day ?? 0,
      mcp_endpoint: t.mcp_endpoint,
    })),
    free_tools: pricing.free_tools,
    credits: creditLimits(pricing),
    credits_bonus: pricing.credits_bonus ?? [],
  };
  writeFileSync(MCP_JSON_PATH, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`data/mcp.json: ${data.tools.length} paid tools, ${data.free_tools.length} free tools, ${data.servers.length} endpoints`);
}
