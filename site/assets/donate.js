// Donate app for trefolio.com/donate. No dependencies besides qrcode-generator
// (global `qrcode`). Config comes from <script id="donate-config">.
(function () {
  "use strict";
  var cfg = JSON.parse(document.getElementById("donate-config").textContent);
  var s = cfg.strings;
  var coins = {};
  cfg.coins.forEach(function (c) { coins[c.id] = c; });

  var state = { coin: cfg.coins[0].id, amount: "open", custom: null, prices: null, priceError: false };
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    qr: $("qr"), line: $("amount-line"), address: $("address"), copy: $("copy"),
    open: $("open-wallet"), pay: $("pay-browser"), hint: $("pay-hint"), status: $("status"),
    customWrap: $("custom-wrap"), customInput: $("custom-amount"),
  };
  var eur = new Intl.NumberFormat(cfg.locale, { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

  // ---------- prices ----------
  function loadPrices() {
    var ids = cfg.coins.map(function (c) { return c.priceId; }).join(",");
    return fetch("https://api.coingecko.com/api/v3/simple/price?vs_currencies=eur&ids=" + ids)
      .then(function (r) { if (!r.ok) throw new Error("coingecko " + r.status); return r.json(); })
      .then(function (j) {
        var out = {};
        cfg.coins.forEach(function (c) { out[c.id] = j[c.priceId] && j[c.priceId].eur; });
        return out;
      })
      .catch(function () {
        var syms = cfg.coins.map(function (c) { return '"' + c.id.toUpperCase() + 'EUR"'; }).join(",");
        return fetch("https://api.binance.com/api/v3/ticker/price?symbols=" + encodeURIComponent("[" + syms + "]"))
          .then(function (r) { if (!r.ok) throw new Error("binance " + r.status); return r.json(); })
          .then(function (arr) {
            var out = {};
            arr.forEach(function (p) { out[p.symbol.replace("EUR", "").toLowerCase()] = Number(p.price); });
            return out;
          });
      })
      .then(function (prices) { state.prices = prices; state.priceError = false; render(); })
      .catch(function () { state.priceError = true; render(); });
  }

  // ---------- amounts + URIs ----------
  function eurAmount() {
    if (state.amount === "open") return null;
    if (state.amount === "custom") return state.custom > 0 ? state.custom : null;
    return Number(state.amount);
  }

  function coinAmount() {
    var e = eurAmount();
    var price = state.prices && state.prices[state.coin];
    if (!e || !price) return null;
    var c = coins[state.coin];
    var factor = Math.pow(10, c.decimals);
    return Math.ceil((e / price) * factor) / factor; // round up so the donation is never short
  }

  function weiFromEth(eth) {
    // eth has at most 6 decimals (see decimals in donate.json)
    return BigInt(Math.round(eth * 1e6)) * 1000000000000n;
  }

  function paymentUri(amt) {
    var c = coins[state.coin];
    var a = c.address;
    if (c.id === "btc") return "bitcoin:" + a + (amt ? "?amount=" + amt.toFixed(c.decimals) : "");
    if (c.id === "eth") return "ethereum:" + a + "@1" + (amt ? "?value=" + weiFromEth(amt).toString() : "");
    if (c.id === "sol") return "solana:" + a + "?" + (amt ? "amount=" + amt.toFixed(c.decimals) + "&" : "") + "label=trefolio&message=Donation";
    return a;
  }

  // ---------- render ----------
  function setPressed(container, attr, value) {
    container.querySelectorAll("[" + attr + "]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value));
    });
  }

  function render() {
    var c = coins[state.coin];
    var e = eurAmount();
    var amt = coinAmount();
    var uri = paymentUri(amt);
    els.address.value = c.address;
    els.open.href = uri;
    els.customWrap.hidden = state.amount !== "custom";

    if (e === null) {
      els.line.textContent = s.sendAny;
    } else if (state.priceError) {
      els.line.textContent = s.priceError;
    } else if (amt === null) {
      els.line.textContent = s.loading;
    } else {
      els.line.textContent = s.sendExactly + " " + amt.toFixed(c.decimals) + " " + c.id.toUpperCase() +
        " (" + eur.format(e) + " " + s.atPrice + " " + eur.format(state.prices[c.id]) + ")";
    }

    if (window.qrcode) {
      var qr = window.qrcode(0, "M");
      qr.addData(uri);
      qr.make();
      els.qr.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    }

    var isEth = c.id === "eth";
    els.pay.hidden = !isEth;
    els.hint.hidden = !isEth;
    els.pay.disabled = isEth && amt === null;
    if (isEth && amt === null && e === null) els.hint.textContent = s.needAmount;
    else els.hint.textContent = s.payBrowserHint;
  }

  // ---------- events ----------
  $("coin-choices").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-coin]");
    if (!b) return;
    state.coin = b.getAttribute("data-coin");
    setPressed(this, "data-coin", state.coin);
    els.status.textContent = "";
    render();
  });

  $("amount-choices").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-amount]");
    if (!b) return;
    state.amount = b.getAttribute("data-amount");
    setPressed(this, "data-amount", state.amount);
    render();
    if (state.amount === "custom") els.customInput.focus();
  });

  els.customInput.addEventListener("input", function () {
    var v = parseFloat(els.customInput.value.replace(",", "."));
    state.custom = isFinite(v) && v > 0 ? v : null;
    render();
  });

  els.copy.addEventListener("click", function () {
    var done = function () {
      els.copy.textContent = s.copied;
      setTimeout(function () { els.copy.textContent = s.copy; }, 1500);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(els.address.value).then(done, function () { els.address.select(); });
    else { els.address.select(); document.execCommand("copy"); done(); }
  });

  els.pay.addEventListener("click", function () {
    var eth = window.ethereum;
    var amt = coinAmount();
    if (!eth) { els.status.textContent = s.noWallet; return; }
    if (amt === null) { els.status.textContent = s.needAmount; return; }
    var from;
    els.status.textContent = "";
    eth.request({ method: "eth_requestAccounts" })
      .then(function (accounts) { from = accounts[0]; return eth.request({ method: "eth_chainId" }); })
      .then(function (chainId) {
        if (chainId === "0x1") return null;
        return eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x1" }] })
          .catch(function () { throw { code: "wrong-network" }; });
      })
      .then(function () {
        return eth.request({
          method: "eth_sendTransaction",
          params: [{ from: from, to: coins.eth.address, value: "0x" + weiFromEth(amt).toString(16) }],
        });
      })
      .then(function (hash) {
        els.status.innerHTML = "";
        var p = document.createTextNode(s.thanks + " ");
        var a = document.createElement("a");
        a.href = "https://etherscan.io/tx/" + hash;
        a.textContent = s.viewTx;
        a.rel = "noopener";
        els.status.appendChild(p);
        els.status.appendChild(a);
      })
      .catch(function (err) {
        if (err && err.code === "wrong-network") els.status.textContent = s.wrongNetwork;
        else if (err && err.code === 4001) els.status.textContent = s.rejected;
        else els.status.textContent = s.rejected;
      });
  });

  render();
  loadPrices();
  setInterval(loadPrices, 60000);
})();
