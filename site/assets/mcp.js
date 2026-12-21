// Copy buttons on /mcp. Kept in assets/ because the CSP blocks inline scripts.
document.querySelectorAll("button.copy[data-copy]").forEach((btn) => {
  const label = btn.textContent;
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      btn.textContent = btn.dataset.done || label;
      setTimeout(() => { btn.textContent = label; }, 1600);
    } catch {
      // Clipboard blocked: the text stays selectable in the code block next to the button.
    }
  });
});

// Prices are set in the server's backend, so read the current ones on every visit.
// If the request fails, the page keeps the snapshot it was built with, and says its date.
(async () => {
  const PRICING_URL = "https://mcp.trefolio.com/pricing.json";
  const text = JSON.parse(document.getElementById("mcp-i18n").textContent);
  const list = document.getElementById("paid-tools");
  const status = document.getElementById("price-status");
  const sats = (n) => `${n.toLocaleString(text.locale)} sats`;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = content;
    return node;
  };

  let pricing;
  try {
    const res = await fetch(PRICING_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return;
    pricing = await res.json();
  } catch {
    return;
  }
  const tools = pricing.tools;
  if (!Array.isArray(tools) || !tools.length || !tools.every((x) => typeof x.name === "string" && Number.isFinite(x.price_sats))) return;

  // Same order as the server. A tool turned off there disappears; a new one shows the server's own summary.
  const known = new Map([...list.children].map((li) => [li.dataset.tool, li.querySelector(".repo-desc").textContent]));
  list.replaceChildren(...tools.map((x) => {
    const li = document.createElement("li");
    li.dataset.tool = x.name;
    const price = x.price_sats === 0 ? text.free : `${sats(x.price_sats)}${x.price_usdc ? ` · ${x.price_usdc} USDC` : ""}`;
    li.append(el("code", "tool-name", x.name), el("span", "tool-price", price));
    const trials = x.price_sats > 0 ? x.free_trial_per_day || 0 : 0;
    if (trials > 0) li.append(el("span", "tag", trials === 1 ? text.trial : text.trialN.replace("{n}", trials)));
    li.append(el("span", "repo-desc", known.get(x.name) ?? x.summary ?? ""));
    return li;
  }));

  const paid = tools.map((x) => x.price_sats).filter((n) => n > 0);
  const from = document.getElementById("price-from");
  if (paid.length) from.textContent = text.from.replace("{price}", sats(Math.min(...paid)));
  // Payments turned off in the backend: every tool is free, so there is nothing to explain about paying.
  else for (const id of ["price-from", "credits", "pay", "cta-pay"]) document.getElementById(id).hidden = true;
  document.getElementById("pay-usdc").hidden = !pricing.payment_methods?.x402;

  const min = Number(/buy_credits \((\d+)-/.exec(pricing.payment_methods?.credits ?? "")?.[1]);
  const bonuses = Array.isArray(pricing.credits_bonus) ? pricing.credits_bonus : [];
  if (min && paid.length) {
    document.getElementById("credits-sub").textContent = text.creditsSub.replace("{min}", sats(min));
    const first = Math.max(min, Math.min(...paid));
    const amounts = [first, ...bonuses.map((b) => b.from_sats).filter((n) => n > first)];
    document.getElementById("credit-packs").replaceChildren(...amounts.map((pay) => {
      const pct = Math.max(0, ...bonuses.filter((b) => pay >= b.from_sats).map((b) => b.bonus_pct));
      const get = pay + Math.floor((pay * pct) / 100);
      const row = document.createElement("tr");
      const got = el("td", "", sats(get));
      if (pct) got.append(" ", el("span", "tag", `+${pct}%`));
      row.append(el("td", "", sats(pay)), got, el("td", "", Math.floor(get / Math.min(...paid)).toLocaleString(text.locale)));
      return row;
    }));
  }
  status.firstChild.textContent = `${text.live} `;
})();
