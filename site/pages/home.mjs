// Home page: the hosted tax tools for people who already use an AI assistant.
// Only promises what works today. Before adding an assistant or a claim, test it (see the product spec).
export const COUNTRIES = ["es", "pt", "nl", "de"];
// Assistants whose setup is documented on /mcp/. Muse is not here until someone has connected it for real.
const CLIENTS = ["claude", "chatgpt", "claudeCode", "cursor", "vscode"];
// Sections of the old home page. Their ids stay here so that old links (/#devices, /leaf…) still land somewhere useful.
const OLD_ANCHORS = ["features", "ecosystem", "devices", "install", "code", "donate"];

export function homePage({ l, t, esc, icon, mcp, example, openSource, mcpPath, donatePath, clientBlock, codeBlock, asset }) {
  const eur = (n) => esc(n.toLocaleString(l, { style: "currency", currency: "EUR" }));
  const date = (d) => esc(new Date(`${d}T12:00:00Z`).toLocaleDateString(l, { dateStyle: "medium", timeZone: "UTC" }));
  const [buy, sell] = example.trades;
  const row = (label, detail, amount, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">${label}${detail ? `<span>${detail}</span>` : ""}</th><td>${amount}</td></tr>`;
  const steps = [1, 2, 3].map((i) => `<li><h3>${t(`ai.how.s${i}.t`)}</h3><p>${t(`ai.how.s${i}.d`)}</p></li>`).join("");
  const countries = COUNTRIES
    .map((c) => `<tr><th scope="row">${t(`ai.c.${c}.name`)}</th><td data-label="${t("ai.c.h.yes")}">${t(`ai.c.${c}.yes`)}</td><td data-label="${t("ai.c.h.no")}">${t(`ai.c.${c}.no`)}</td></tr>`)
    .join("");
  const faq = [1, 2, 3, 4, 5].map((i) => `<details class="faq"><summary>${t(`ai.faq.q${i}`)}</summary><p>${t(`ai.faq.a${i}`)}</p></details>`).join("");
  const perCall = Math.min(...mcp.tools.map((x) => x.price_sats).filter((n) => n > 0));
  const usdc = mcp.tools.find((x) => x.price_sats === perCall)?.price_usdc;
  const price = `${perCall.toLocaleString(l)} sats${usdc ? ` (${Number(usdc).toLocaleString(l, { maximumFractionDigits: 6 })} USDC)` : ""}`;
  const old = OLD_ANCHORS.map((id) => `<li id="${id}"><a href="${id === "donate" ? donatePath : `${openSource}#${id}`}">${t(`ai.os.${id}`)}</a></li>`).join("");

  return `
<section class="hero wrap">
  <div class="hero-copy">
    <h1>${t("ai.title")}</h1>
    <p class="lead">${t("ai.lead")}</p>
    <div class="ctas">
      <a class="btn btn-primary" href="#connect">${t("ai.ctaConnect")}</a>
      <a class="btn btn-outline" href="#countries">${t("ai.ctaCountries")}</a>
    </div>
  </div>
  <figure class="ledger">
    <p class="ledger-q">${t("ai.ex.q")}</p>
    <table>
      <tbody>
        ${row(t("ai.ex.buy"), `${date(buy.date)} · ${buy.quantity} × ${eur(buy.price)}`, eur(example.cost_eur))}
        ${row(t("ai.ex.sell"), `${date(sell.date)} · ${sell.quantity} × ${eur(sell.price)}`, eur(example.proceeds_eur))}
        ${row(t("ai.ex.gain"), "", eur(example.gain_eur), "sum")}
        ${row(t("ai.ex.tax"), t("ai.ex.rate"), eur(example.tax_estimate_eur), "total")}
      </tbody>
    </table>
    <figcaption>${t("ai.ex.note").replace("{date}", date(example.synced))} <a href="${esc(example.source.url)}">${t("ai.ex.source")}</a></figcaption>
  </figure>
</section>

<section id="connect" class="band">
  <div class="wrap">
    <span id="mcp"></span>
    <h2>${t("ai.connect.title")}</h2>
    <p class="sub">${t("ai.connect.sub")}</p>
    ${codeBlock(`${mcp.base}/mcp`)}
    <div class="clients">${CLIENTS.map((k, i) => clientBlock(k, i === 0)).join("")}</div>
    <p class="first-q">${t("ai.connect.first")}</p>
    ${codeBlock(t.raw("ai.connect.prompt"))}
  </div>
</section>

<section class="wrap section">
  <h2>${t("ai.how.title")}</h2>
  <ol class="how">${steps}</ol>
</section>

<section id="countries" class="band">
  <div class="wrap">
    <h2>${t("ai.c.title")}</h2>
    <p class="sub">${t("ai.c.sub")}</p>
    <div class="table-wrap wide" tabindex="0" role="region" aria-label="${t("ai.c.title")}"><table class="cover">
      <thead><tr><th scope="col">${t("ai.c.h.country")}</th><th scope="col">${t("ai.c.h.yes")}</th><th scope="col">${t("ai.c.h.no")}</th></tr></thead>
      <tbody>${countries}</tbody>
    </table></div>
  </div>
</section>

<section id="pricing" class="wrap section">
  <h2>${t("ai.p.title")}</h2>
  <div class="grid3 plans">
    <div class="card"><h3>${t("ai.p.free.t")}</h3><p class="plan-price">${t("ai.p.free.p")}</p><p>${t("ai.p.free.d")}</p></div>
    <div class="card"><h3>${t("ai.p.call.t")}</h3><p class="plan-price" id="call-price" data-text="${t("ai.p.call.p")}" data-free="${t("ai.p.free.p")}">${t("ai.p.call.p").replace("{price}", esc(price))}</p><p><span id="call-note" data-text="${t("ai.p.call.d")}">${t("ai.p.call.d").replace("{date}", date(mcp.synced))}</span> <a href="${mcpPath}#pay">${t("ai.p.call.link")}</a></p></div>
    <div class="card"><h3>${t("ai.p.year.t")} <span class="tag">${t("ai.p.soon")}</span></h3><p class="plan-price">${t("ai.p.year.p")}</p><p>${t("ai.p.year.d")}</p></div>
  </div>
</section>

<section class="band">
  <div class="wrap">
    <h2>${t("ai.priv.title")}</h2>
    <div class="grid2">
      <div><h3>${t("ai.priv.us.t")}</h3><p>${t("ai.priv.us.d")}</p></div>
      <div><h3>${t("ai.priv.ai.t")}</h3><p>${t("ai.priv.ai.d")}</p></div>
    </div>
  </div>
</section>

<section class="wrap section">
  <h2>${t("ai.faq.title")}</h2>
  <div class="faqs">${faq}</div>
</section>

<section id="open-source" class="dark">
  <div class="wrap">
    <h2>${t("ai.os.title")}</h2>
    <p class="sub">${t("ai.os.desc")}</p>
    <ul class="os-links">${old}</ul>
    <div class="ctas"><a class="btn btn-primary" href="${openSource}">${icon.github}${t("ai.os.cta")}</a></div>
  </div>
</section>
<script src="${asset("copy.js")}" defer></script>
<script src="${asset("home.js")}" defer></script>`;
}
