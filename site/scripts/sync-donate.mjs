// Copies the donation addresses from the repo README (`## Donate` table) into
// site/data/donate.json, so the landing never carries a hand-typed address.
// Run from site/: `npm run sync:donate`. build.mjs re-checks they still match.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
export const README_PATH = join(here, "..", "..", "README.md");
export const DONATE_JSON_PATH = join(here, "..", "data", "donate.json");

const NETWORKS = [
  { id: "btc", label: "Bitcoin (BTC)", priceId: "bitcoin", decimals: 8 },
  { id: "eth", label: "Ethereum (ETH)", priceId: "ethereum", decimals: 6 },
  { id: "sol", label: "Solana (SOL)", priceId: "solana", decimals: 4 },
];

export function parseDonateAddresses(readme) {
  const start = readme.indexOf("## Donate");
  if (start === -1) throw new Error("README has no '## Donate' section");
  const section = readme.slice(start, readme.indexOf("\n## ", start + 5));
  return NETWORKS.map((n) => {
    const row = section.split("\n").find((l) => l.startsWith(`| ${n.label} |`));
    const m = row && row.match(/`([^`]+)`/);
    if (!m) throw new Error(`README '## Donate' has no address for ${n.label}`);
    return { ...n, address: m[1] };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const coins = parseDonateAddresses(readFileSync(README_PATH, "utf8"));
  writeFileSync(DONATE_JSON_PATH, JSON.stringify({ coins }, null, 2) + "\n");
  console.log(`Wrote ${coins.length} addresses to data/donate.json`);
}
