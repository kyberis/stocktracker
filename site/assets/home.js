// Price per calculation: set in the server's backend, so read the current one on every visit.
// If the request fails, the page keeps the price it was built with, and its date.
(async () => {
  let tools;
  try {
    const res = await fetch("https://mcp.trefolio.com/pricing.json", { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return;
    ({ tools } = await res.json());
  } catch {
    return;
  }
  if (!Array.isArray(tools) || !tools.length || !tools.every((x) => Number.isFinite(x.price_sats))) return;
  const locale = document.documentElement.lang;
  const price = document.getElementById("call-price");
  const note = document.getElementById("call-note");
  const cheapest = tools.filter((x) => x.price_sats > 0).sort((a, b) => a.price_sats - b.price_sats)[0];
  if (!cheapest) {
    price.textContent = price.dataset.free;
    note.parentElement.hidden = true;
    return;
  }
  const usdc = Number(cheapest.price_usdc);
  const amount = `${cheapest.price_sats.toLocaleString(locale)} sats${usdc ? ` (${usdc.toLocaleString(locale, { maximumFractionDigits: 6 })} USDC)` : ""}`;
  price.textContent = price.dataset.text.replace("{price}", amount);
  note.textContent = note.dataset.text.replace("{date}", new Date().toLocaleDateString(locale, { dateStyle: "medium" }));
})();
