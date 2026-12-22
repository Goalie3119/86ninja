// DIY kits from the Shopify store. Products, options and prices are read live from the store in
// each visitor's browser, so price changes and sales in Shopify show up here by themselves.
// Checkout always happens on Shopify: Buy Now opens the store's checkout with that kit in the cart.
//
// Fills #kit-cards (home page: compact cards) and #kits (shop page: full listings) when present.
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

  const products = fetch(`${SHOP_URL}/products.json?limit=50`)
    .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
    .then((data) => (data.products || []).filter((p) => p.variants.some((v) => v.available)))
    .catch((err) => { console.warn("Couldn't load the shop:", err); return []; });

  const cheapest = (p) => p.variants.filter((v) => v.available).sort((a, b) => a.price - b.price)[0];
  const productUrl = (p) => `${SHOP_URL}/products/${p.handle}`;
  const buyUrl = (variant) => `${SHOP_URL}/cart/${variant.id}:1`;

  function priceHtml(price, compare, prefix = "") {
    const off = savings(price, compare);
    return `<span class="kit-price">${prefix}${money(price)}</span>` +
      (off ? ` <s class="kit-was">${money(compare)}</s> <span class="kit-save">Save ${off}%</span>` : "");
  }

  function showUnavailable(container) {
    container.innerHTML = `<p class="shop-empty">The kits couldn't load right now. <a href="${SHOP_URL}">Shop on dojoglow.com</a></p>`;
  }

  // ---------- Home page: compact cards ----------
  const cards = document.getElementById("kit-cards");
  if (cards) {
    products.then((list) => {
      if (!list.length) return showUnavailable(cards);
      cards.innerHTML = list.map((p) => {
        const v = cheapest(p);
        const many = p.variants.length > 1;
        return `<a class="kit-card" href="shop.html#${esc(p.handle)}">
          <span class="kit-card-img">${p.images[0] ? `<img src="${esc(sized(p.images[0].src, 640))}" alt="" loading="lazy">` : ""}</span>
          <span class="kit-card-body">
            <strong>${esc(p.title)}</strong>
            <span class="kit-card-price">${priceHtml(v.price, v.compare_at_price, many ? "From " : "")}</span>
          </span>
        </a>`;
      }).join("");
    });
  }

  // ---------- Shop page: full listings ----------
  const kits = document.getElementById("kits");
  if (kits) {
    products.then((list) => {
      if (!list.length) return showUnavailable(kits);
      kits.innerHTML = list.map((p) => {
        const v = cheapest(p);
        const option = p.options[0];
        const choices = p.variants.length > 1;
        const service = SERVICE_FOR[p.handle];
        return `<article class="kit" id="${esc(p.handle)}" data-handle="${esc(p.handle)}">
          <div class="kit-media">
            <img class="kit-main" src="${esc(sized(p.images[0]?.src || "", 900))}" alt="${esc(p.images[0]?.alt || p.title)}" loading="lazy">
            ${p.images.length > 1 ? `<div class="kit-thumbs">${p.images.map((im, i) => `
              <button type="button" class="kit-thumb" data-src="${esc(sized(im.src, 900))}" aria-label="Show photo ${i + 1} of ${p.images.length}" aria-pressed="${i === 0}">
                <img src="${esc(sized(im.src, 160))}" alt="">
              </button>`).join("")}</div>` : ""}
          </div>
          <div class="kit-info">
            <h2>${esc(p.title)}</h2>
            <p class="kit-price-line">${priceHtml(v.price, v.compare_at_price)}</p>
            <p class="kit-summary">${esc(summary(p.body_html))}</p>
            ${choices ? `<fieldset class="chips kit-options">
              <legend>${esc(option.name)}</legend>
              ${p.variants.map((x) => `<label class="chip"><input type="radio" name="v-${esc(p.handle)}" value="${x.id}"
                  data-price="${x.price}" data-compare="${x.compare_at_price || ""}"${x.id === v.id ? " checked" : ""}${x.available ? "" : " disabled"}>
                <span>${esc(x.title)}</span></label>`).join("")}
            </fieldset>` : ""}
            <div class="kit-actions">
              <a class="btn kit-buy" href="${esc(buyUrl(v))}">Buy Now</a>
              <a class="kit-details" href="${esc(productUrl(p))}">Details &amp; Reviews</a>
            </div>
            ${service ? `<p class="kit-install">Rather have it installed? <a href="book.html?service=${service}">Book an install</a></p>` : ""}
          </div>
        </article>`;
      }).join("");

      // Picking an option updates the price and what Buy Now puts in the cart
      kits.addEventListener("change", (e) => {
        const radio = e.target.closest('.kit-options input[type="radio"]');
        if (!radio) return;
        const kit = radio.closest(".kit");
        kit.querySelector(".kit-price-line").innerHTML = priceHtml(radio.dataset.price, radio.dataset.compare);
        kit.querySelector(".kit-buy").href = `${SHOP_URL}/cart/${radio.value}:1`;
      });
      // Photo thumbnails swap the main photo
      kits.addEventListener("click", (e) => {
        const thumb = e.target.closest(".kit-thumb");
        if (!thumb) return;
        const kit = thumb.closest(".kit");
        kit.querySelector(".kit-main").src = thumb.dataset.src;
        kit.querySelectorAll(".kit-thumb").forEach((t) => t.setAttribute("aria-pressed", String(t === thumb)));
      });

      // Arriving from a home-page card (shop.html#starlight-kit): bring that kit into view
      const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }
})();
