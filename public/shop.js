// DIY kits from the Shopify store. Products, options and prices are read live from the store in
// each visitor's browser, so price changes and sales in Shopify show up here by themselves.
// Checkout always happens on Shopify: Buy Now opens the store's checkout with that kit in the cart.
//
// Fills #kit-cards (home page: compact cards) and #kits (shop page: tiles that open the full kit
// in #kit-dialog) when present.
(() => {
  // The Shopify store. When the new site takes over dojoglow.com, the store moves to
  // shop.dojoglow.com and only this line changes.
  const SHOP_URL = "https://dojoglow.com";
  // Which booking-page service matches each kit, for "rather have it installed?" links
  const SERVICE_FOR = {
    "starlight-kit": "starlight",
    "underglow-lighting-kit-6-in-1": "underglow",
    "ambient-interior-lighting-6-in-1": "ambient",
  };

  const { esc } = window.DOJO;
  const money = (n) => `$${Number(n).toFixed(2)}`;
  const sized = (src, width) => `${src}${src.includes("?") ? "&" : "?"}width=${width}`;
  const savings = (price, compare) =>
    compare && Number(compare) > Number(price) ? Math.round((1 - price / compare) * 100) : 0;

  // First couple of sentences of the product description, as plain text
  function summary(bodyHtml, max = 220) {
    const text = new DOMParser().parseFromString(bodyHtml || "", "text/html").body.textContent.replace(/\s+/g, " ").trim();
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    // End on a full sentence when there is one; otherwise cut at a word
    const end = cut.lastIndexOf(". ");
    return end > 30 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
  }

  // The full product description, rebuilt from text so only paragraphs, lists and bold/italic come
  // through: no links, styles, scripts or embeds from the store's page code.
  function descriptionHtml(bodyHtml) {
    const doc = new DOMParser().parseFromString(bodyHtml || "", "text/html");
    const INLINE = { STRONG: "strong", B: "strong", EM: "em", I: "em" };
    const inline = (node) => [...node.childNodes].map((n) => {
      if (n.nodeType === Node.TEXT_NODE) return esc(n.textContent);
      if (n.nodeName === "BR") return "<br>";
      const tag = INLINE[n.nodeName];
      const inner = inline(n);
      return tag && inner.trim() ? `<${tag}>${inner}</${tag}>` : inner;
    }).join("");
    const blocks = [];
    const walk = (node) => {
      for (const n of node.children) {
        if (/^(P|H[1-6])$/.test(n.nodeName)) {
          const html = inline(n).trim();
          if (html) blocks.push(n.nodeName === "P" ? `<p>${html}</p>` : `<h3>${html}</h3>`);
        } else if (n.nodeName === "UL" || n.nodeName === "OL") {
          const items = [...n.querySelectorAll(":scope > li")].map((li) => inline(li).trim()).filter(Boolean);
          if (items.length) blocks.push(`<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`);
        } else {
          walk(n);
        }
      }
    };
    walk(doc.body);
    // Text sitting outside any paragraph
    if (!blocks.length && doc.body.textContent.trim()) blocks.push(`<p>${esc(doc.body.textContent.trim())}</p>`);
    return blocks.join("");
  }

  const products = fetch(`${SHOP_URL}/products.json?limit=50`)
    .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
    .then((data) => (data.products || []).filter((p) => p.variants.some((v) => v.available)))
    .catch((err) => { console.warn("Couldn't load the shop:", err); return []; });

  const cheapest = (p) => p.variants.filter((v) => v.available).sort((a, b) => a.price - b.price)[0];
  const buyUrl = (variant) => `${SHOP_URL}/cart/${variant.id}:1`;

  function priceHtml(price, compare, prefix = "") {
    const off = savings(price, compare);
    return `<span class="kit-price">${prefix}${money(price)}</span>` +
      (off ? ` <s class="kit-was">${money(compare)}</s> <span class="kit-save">Save ${off}%</span>` : "");
  }

  function showUnavailable(container) {
    container.innerHTML = `<p class="shop-empty">The kits couldn't load right now. <a href="${SHOP_URL}">Shop on dojoglow.com</a></p>`;
  }

  // A compact kit tile: photo, name, starting price. A link on the home page, a button on the shop page.
  function tileHtml(p, { href } = {}) {
    const v = cheapest(p);
    const inner = `
      <span class="kit-card-img">${p.images[0] ? `<img src="${esc(sized(p.images[0].src, 640))}" alt="" loading="lazy">` : ""}</span>
      <span class="kit-card-body">
        <strong>${esc(p.title)}</strong>
        <span class="kit-card-price">${priceHtml(v.price, v.compare_at_price, p.variants.length > 1 ? "From " : "")}</span>
      </span>`;
    return href
      ? `<a class="kit-card" href="${esc(href)}">${inner}</a>`
      : `<button type="button" class="kit-card" data-open="${esc(p.handle)}" aria-haspopup="dialog">${inner}</button>`;
  }

  // The full kit: photos, price, description, options, Buy Now and the install link
  function kitHtml(p) {
    const v = cheapest(p);
    const option = p.options[0];
    const choices = p.variants.length > 1;
    const service = SERVICE_FOR[p.handle];
    return `<article class="kit" data-handle="${esc(p.handle)}" aria-labelledby="kit-title">
      <div class="kit-media">
        <img class="kit-main" src="${esc(sized(p.images[0]?.src || "", 900))}" alt="${esc(p.images[0]?.alt || p.title)}">
        ${p.images.length > 1 ? `<div class="kit-thumbs">${p.images.map((im, i) => `
          <button type="button" class="kit-thumb" data-src="${esc(sized(im.src, 900))}" aria-label="Show photo ${i + 1} of ${p.images.length}" aria-pressed="${i === 0}">
            <img src="${esc(sized(im.src, 160))}" alt="">
          </button>`).join("")}</div>` : ""}
      </div>
      <div class="kit-info">
        <h2 id="kit-title">${esc(p.title)}</h2>
        <p class="kit-price-line">${priceHtml(v.price, v.compare_at_price)}</p>
        <p class="kit-summary">${esc(summary(p.body_html))}</p>
        ${choices ? `<fieldset class="chips kit-options">
          <legend>${esc(option.name)}</legend>
          ${p.variants.map((x) => `<label class="chip"><input type="radio" name="variant" value="${x.id}"
              data-price="${x.price}" data-compare="${x.compare_at_price || ""}"${x.id === v.id ? " checked" : ""}${x.available ? "" : " disabled"}>
            <span>${esc(x.title)}</span></label>`).join("")}
        </fieldset>` : ""}
        <div class="kit-actions">
          <a class="btn kit-buy" href="${esc(buyUrl(v))}">Buy Now</a>
          <button type="button" class="kit-details" aria-expanded="false" aria-controls="kit-more">Details</button>
        </div>
        ${service ? `<p class="kit-install">Rather have it installed? <a href="book.html?service=${service}">Book an install</a></p>` : ""}
      </div>
      <section class="kit-more" id="kit-more" aria-label="${esc(p.title)} details" hidden>
        <div class="kit-description">${descriptionHtml(p.body_html)}</div>
        ${p.images.length ? `<div class="kit-photos">${p.images.map((im) => `
          <img src="${esc(sized(im.src, 1200))}" alt="${esc(im.alt || p.title)}" loading="lazy">`).join("")}</div>` : ""}
      </section>
    </article>`;
  }

  // ---------- Home page: compact cards that open the kit on the shop page ----------
  const cards = document.getElementById("kit-cards");
  if (cards) {
    products.then((list) => {
      if (!list.length) return showUnavailable(cards);
      cards.innerHTML = list.map((p) => tileHtml(p, { href: `shop.html#${p.handle}` })).join("");
    });
  }

  // ---------- Shop page: tiles, and the full kit in a pop-up ----------
  const kits = document.getElementById("kits");
  const dialog = document.getElementById("kit-dialog");
  if (kits && dialog) {
    const body = dialog.querySelector(".kit-dialog-body");
    let byHandle = new Map();
    let opener = null;

    function openKit(handle, { fromTile = null } = {}) {
      const p = byHandle.get(handle);
      if (!p) return;
      opener = fromTile;
      body.innerHTML = kitHtml(p);
      dialog.showModal();
      dialog.querySelector(".kit-dialog-close").focus();
      // Shareable: shop.html#starlight-kit opens this kit
      history.replaceState(null, "", `#${handle}`);
    }

    // Tidy up after closing: clear the #kit from the address and return focus to its tile.
    // Called directly by our own close controls; the "close" event covers the Esc key.
    function afterClose() {
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
      if (opener) { opener.focus(); opener = null; }
    }
    function closeKit() {
      if (dialog.open) dialog.close();
      afterClose();
    }
    dialog.addEventListener("close", afterClose);
    dialog.querySelector(".kit-dialog-close").addEventListener("click", closeKit);
    // Clicking the dark backdrop (outside the panel) closes it
    dialog.addEventListener("click", (e) => { if (e.target === dialog) closeKit(); });

    // Picking an option updates the price and what Buy Now puts in the cart
    dialog.addEventListener("change", (e) => {
      const radio = e.target.closest('.kit-options input[type="radio"]');
      if (!radio) return;
      dialog.querySelector(".kit-price-line").innerHTML = priceHtml(radio.dataset.price, radio.dataset.compare);
      dialog.querySelector(".kit-buy").href = `${SHOP_URL}/cart/${radio.value}:1`;
    });
    // Details opens the full description and every photo below, inside the pop-up
    dialog.addEventListener("click", (e) => {
      const btn = e.target.closest(".kit-details");
      if (!btn) return;
      const more = dialog.querySelector(".kit-more");
      const open = more.hidden;
      more.hidden = !open;
      // The full description repeats the short summary, so show one or the other
      dialog.querySelector(".kit-summary").hidden = open;
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Hide Details" : "Details";
      if (open) more.scrollIntoView({ block: "start", behavior: "instant" });
    });
    // Photo thumbnails swap the main photo
    dialog.addEventListener("click", (e) => {
      const thumb = e.target.closest(".kit-thumb");
      if (!thumb) return;
      dialog.querySelector(".kit-main").src = thumb.dataset.src;
      dialog.querySelectorAll(".kit-thumb").forEach((t) => t.setAttribute("aria-pressed", String(t === thumb)));
    });

    products.then((list) => {
      if (!list.length) return showUnavailable(kits);
      byHandle = new Map(list.map((p) => [p.handle, p]));
      kits.innerHTML = list.map((p) => tileHtml(p)).join("");
      kits.addEventListener("click", (e) => {
        const tile = e.target.closest("[data-open]");
        if (tile) openKit(tile.dataset.open, { fromTile: tile });
      });
      // Arriving from a home-page card (shop.html#starlight-kit): open that kit
      const handle = decodeURIComponent(location.hash.slice(1));
      if (handle) openKit(handle, { fromTile: kits.querySelector(`[data-open="${CSS.escape(handle)}"]`) });
    });
  }
})();
