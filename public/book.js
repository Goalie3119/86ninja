// Booking page: a five-step request (What, Car, When, You, Send) that emails Dojoglow a summary.
(() => {
  const { esc } = window.DOJO;
  const form = document.getElementById("book-form");
  const status = document.getElementById("form-status");
  const btnBack = document.getElementById("btn-back");
  const btnNext = document.getElementById("btn-next");
  const btnSend = document.getElementById("btn-send");
  const steps = [...form.querySelectorAll(".step")];
  const progressItems = [...document.querySelectorAll("#progress li")];
  const LAST = steps.length;

  // ---------- Year / make / model pickers ----------
  // Models come from the free NHTSA vehicle database (vpic.nhtsa.dot.gov), filtered by year and make.
  const MAKES = [
    "Acura", "Alfa Romeo", "Aston Martin", "Audi", "Bentley", "BMW", "Buick", "Cadillac", "Chevrolet",
    "Chrysler", "Dodge", "Ferrari", "Fiat", "Ford", "Genesis", "GMC", "Honda", "Hummer", "Hyundai",
    "Infiniti", "Jaguar", "Jeep", "Kia", "Lamborghini", "Land Rover", "Lexus", "Lincoln", "Lotus",
    "Lucid", "Maserati", "Mazda", "McLaren", "Mercedes-Benz", "Mercury", "Mini", "Mitsubishi", "Nissan",
    "Oldsmobile", "Plymouth", "Polestar", "Pontiac", "Porsche", "Ram", "Rivian", "Rolls-Royce", "Saab",
    "Saturn", "Scion", "Subaru", "Suzuki", "Tesla", "Toyota", "Volkswagen", "Volvo",
  ];
  const VEHICLE_TYPES = ["passenger car", "multipurpose passenger vehicle (mpv)", "truck"];
  const OTHER = "__other";

  const yearSel = document.getElementById("car-year");
  const makeSel = document.getElementById("car-make");
  const modelSel = document.getElementById("car-model");
  const makeOther = document.getElementById("car-make-other");
  const modelOther = document.getElementById("car-model-other");
  const modelCache = new Map();
  let modelRequest = 0;

  function fillSelect(sel, placeholder, values, withOther) {
    sel.innerHTML = "";
    sel.add(new Option(placeholder, ""));
    values.forEach((v) => sel.add(new Option(v, v)));
    if (withOther) sel.add(new Option("Other / Not Listed", OTHER));
  }

  function showOther(input, show) {
    input.parentElement.hidden = !show;
    input.required = show;
    if (!show) { input.value = ""; input.removeAttribute("aria-invalid"); }
  }

  async function fetchModels(year, make) {
    const key = `${year}|${make}`;
    if (!modelCache.has(key)) {
      const base = `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}/vehicletype/`;
      const lists = await Promise.all(VEHICLE_TYPES.map((t) =>
        fetch(base + encodeURIComponent(t) + "?format=json").then((r) => {
          if (!r.ok) throw new Error(r.status);
          return r.json();
        })));
      const names = new Set(lists.flatMap((d) => d.Results.map((r) => r.Model_Name.trim())));
      modelCache.set(key, [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    }
    return modelCache.get(key);
  }

  function resetVehicle() {
    fillSelect(makeSel, "Select Year First", []);
    fillSelect(modelSel, "Select Make First", []);
    makeSel.disabled = modelSel.disabled = true;
    showOther(makeOther, false);
    showOther(modelOther, false);
  }

  const thisYear = new Date().getFullYear();
  fillSelect(yearSel, "Select Year", Array.from({ length: thisYear + 2 - 1980 }, (_, i) => String(thisYear + 1 - i)));
  resetVehicle();

  function onYear() {
    const keepMake = makeSel.value;
    resetVehicle();
    if (!yearSel.value) return Promise.resolve();
    fillSelect(makeSel, "Select Make", MAKES, true);
    makeSel.disabled = false;
    // Changing only the year keeps the chosen make and reloads its models
    if (keepMake && keepMake !== OTHER) { makeSel.value = keepMake; return onMake(); }
    return Promise.resolve();
  }

  async function onMake() {
    showOther(modelOther, false);
    const make = makeSel.value;
    showOther(makeOther, make === OTHER);
    if (!make) { fillSelect(modelSel, "Select Make First", []); modelSel.disabled = true; return; }
    if (make === OTHER) {
      // Unknown make: there's no list to load, so ask for the model as text
      fillSelect(modelSel, "Type It Below", []);
      modelSel.disabled = true;
      showOther(modelOther, true);
      return;
    }
    const request = ++modelRequest;
    fillSelect(modelSel, "Loading Models…", []);
    modelSel.disabled = true;
    try {
      const models = await fetchModels(yearSel.value, make);
      if (request !== modelRequest) return;
      fillSelect(modelSel, models.length ? "Select Model" : `No ${yearSel.value} ${make} Models Listed`, models, true);
      modelSel.disabled = false;
      if (!models.length) { modelSel.value = OTHER; showOther(modelOther, true); }
    } catch {
      if (request !== modelRequest) return;
      fillSelect(modelSel, "Couldn't Load Models — Type It Below", []);
      showOther(modelOther, true);
    }
  }

  yearSel.addEventListener("change", onYear);
  makeSel.addEventListener("change", onMake);
  modelSel.addEventListener("change", () => showOther(modelOther, modelSel.value === OTHER));

  function carValue() {
    const make = makeSel.value === OTHER ? makeOther.value.trim() : makeSel.value;
    const model = modelSel.value === OTHER || modelSel.disabled ? modelOther.value.trim() : modelSel.value;
    return { year: yearSel.value, make, model, text: [yearSel.value, make, model].filter(Boolean).join(" ") };
  }

  // ---------- Fields ----------
  const serviceBoxes = [...form.querySelectorAll('input[name="service"]')];
  const starBox = document.getElementById("svc-starlight");
  const packages = document.getElementById("star-packages");
  const packageRadios = [...form.querySelectorAll('input[name="package"]')];
  const dateInput = document.getElementById("f-date");
  const addressInput = document.getElementById("f-address");
  const nameInput = document.getElementById("f-name");
  const phoneInput = document.getElementById("f-phone");
  const estimateEl = document.getElementById("estimate");

  // No booking dates in the past
  const now = new Date();
  dateInput.min = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const picked = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value || "";
  const digits = (v) => v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const isPhone = (v) => /^[\d\s().+-]+$/.test(v) && digits(v).length === 10;
  const prettyPhone = (v) => { const d = digits(v); return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; };
  const prettyDate = (v) => v
    ? new Date(v + "T12:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })
    : "Flexible";

  // "750 stars, $500", read from the card so prices edited in Sanity carry through
  function packageText() {
    const radio = packageRadios.find((r) => r.checked);
    if (!radio) return "";
    const card = radio.closest(".pkg");
    return `${card.querySelector("strong").textContent}, ${card.querySelector(".pkg-price").textContent}`;
  }

  function estimateText() {
    const parts = [];
    if (starBox.checked && packageText()) parts.push(`Starlight Headliner (${packageText()})`);
    // Prices come from the service cards, so edits in Sanity carry through
    serviceBoxes.filter((b) => b.checked && b !== starBox).forEach((b) => {
      parts.push(`${b.value} (${b.closest(".svc-card").querySelector(".svc-price").textContent})`);
    });
    return parts.join(". ");
  }

  function updatePackages() {
    packages.hidden = !starBox.checked;
  }
  serviceBoxes.forEach((b) => b.addEventListener("change", updatePackages));
  document.addEventListener("dojo:text", () => { if (current === LAST) buildSummary(); });

  // ---------- Checks, one set per step ----------
  function setError(id, el, message) {
    document.getElementById(id).textContent = message;
    if (el) el.setAttribute("aria-invalid", String(Boolean(message)));
    return !message;
  }

  // Each returns the field to focus when something's missing, or null when the step is complete
  const stepChecks = {
    1: () => {
      const any = serviceBoxes.some((b) => b.checked);
      setError("err-services", null, any ? "" : "Pick at least one to continue.");
      if (!any) return serviceBoxes[0];
      const pkgOk = !starBox.checked || packageRadios.some((r) => r.checked);
      setError("err-package", null, pkgOk ? "" : "Pick how many stars you want.");
      return pkgOk ? null : packageRadios[0];
    },
    2: () => {
      const car = carValue();
      const missing = !car.year ? yearSel
        : !car.make ? (makeSel.value === OTHER ? makeOther : makeSel)
        : !car.model ? (modelSel.disabled || modelSel.value === OTHER ? modelOther : modelSel)
        : null;
      [yearSel, makeSel, modelSel, makeOther, modelOther].forEach((el) => el.removeAttribute("aria-invalid"));
      if (missing) missing.setAttribute("aria-invalid", "true");
      document.getElementById("err-car").textContent = missing ? "Choose the year, make and model of your car." : "";
      return missing;
    },
    3: () => {
      const ok = !openTimes.length || picked("slot");
      setError("err-slot", null, ok ? "" : "Pick a time, or None of These Work.");
      return ok ? null : openList.querySelector("input");
    },
    4: () => {
      const nameOk = setError("err-name", nameInput, nameInput.value.trim().length >= 2 ? "" : "Enter your name.");
      const v = phoneInput.value.trim();
      const phoneOk = setError("err-phone", phoneInput, !v ? "Enter your phone number so I can send your quote."
        : isPhone(v) ? "" : "Enter a 10-digit phone number, like (813) 555-0123.");
      return !nameOk ? nameInput : !phoneOk ? phoneInput : null;
    },
    5: () => null,
  };

  // Clear errors as soon as they're fixed
  serviceBoxes.concat(packageRadios).forEach((el) => el.addEventListener("change", () => {
    if (document.getElementById("err-services").textContent || document.getElementById("err-package").textContent) stepChecks[1]();
  }));
  [yearSel, makeSel, modelSel, makeOther, modelOther].forEach((el) =>
    el.addEventListener("change", () => document.getElementById("err-car").textContent && stepChecks[2]()));
  [nameInput, phoneInput].forEach((el) =>
    el.addEventListener("input", () => el.getAttribute("aria-invalid") === "true" && stepChecks[4]()));

  // ---------- Open times he listed in Sanity Studio (from /api/slots) ----------
  // When there are some, they pick one or "None of These Work"; that (or no open times at all)
  // shows the usual date and time-of-day choices.
  const openBox = document.getElementById("open-times");
  const openList = document.getElementById("open-time-list");
  const ownTime = document.getElementById("own-time");
  let openTimes = [];

  const pickedSlot = () => openTimes.find((t) => t.key === picked("slot"));
  function updateOwnTime() {
    ownTime.hidden = openTimes.length > 0 && picked("slot") !== "none";
  }
  function loadSlots() {
    return fetch("/api/slots", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => data.times || [])
      .catch(() => []) // no open times shown; the usual date and time choices still work
      .then((times) => {
        const was = picked("slot");
        openTimes = times;
        openList.innerHTML = times.map((t) => `<label class="chip"><input type="radio" name="slot" value="${esc(t.key)}"><span>${esc(t.label)}</span></label>`).join("")
          + `<label class="chip"><input type="radio" name="slot" value="none"><span>None of These Work</span></label>`;
        form.querySelectorAll('input[name="slot"]').forEach((r) => { r.checked = r.value === was; });
        openBox.hidden = !times.length;
        updateOwnTime();
      });
  }
  const slotsReady = loadSlots();
  openBox.addEventListener("change", () => {
    updateOwnTime();
    setError("err-slot", null, "");
  });

  // ---------- Address suggestions as they type ----------
  // From Photon (https://photon.komoot.io), a free OpenStreetMap address search with no key. The
  // browser asks it directly (it refuses requests from Cloudflare's servers).
  const PHOTON = "https://photon.komoot.io/api/";
  const FLORIDA_BOX = "-87.7,24.4,-79.9,31.1";          // results limited to (roughly) Florida
  const TAMPA = { lat: "27.95", lon: "-82.46" };         // and ranked by distance from Tampa
  const STATE_ABBR = { Florida: "FL", Georgia: "GA", Alabama: "AL" };
  const addressCache = new Map();

  // "4202 West Kennedy Boulevard, Tampa, FL 33606", up to 5 of them
  async function findAddresses(q, signal) {
    if (addressCache.has(q)) return addressCache.get(q);
    const params = new URLSearchParams({ q, limit: "8", lang: "en", bbox: FLORIDA_BOX, ...TAMPA });
    const data = await fetch(`${PHOTON}?${params}`, { signal }).then((res) => res.json());
    // When only the street is known, keep the house number they typed
    const typedNumber = q.match(/^\d+[a-z]?(?=\s)/i)?.[0];
    const seen = new Set();
    const results = [];
    for (const { properties: p = {} } of data.features || []) {
      const street = p.street || p.name;
      if (!["house", "street"].includes(p.type) || !street || !(p.city || p.district)) continue;
      const number = p.housenumber || (p.type === "street" ? typedNumber : "");
      const place = [p.city || p.district, [STATE_ABBR[p.state] || p.state, p.postcode].filter(Boolean).join(" ")].join(", ");
      const key = `${number} ${street} ${p.city}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(`${number ? `${number} ` : ""}${street}, ${place}`);
      if (results.length === 5) break;
    }
    addressCache.set(q, results);
    return results;
  }

  const addressList = document.getElementById("address-list");
  let addressOptions = [];
  let activeOption = -1;
  let addressTimer;
  let addressSearch;

  function showAddresses(results) {
    addressOptions = results;
    activeOption = -1;
    addressList.innerHTML = results.map((r, i) => `<span class="address-option" role="option" id="addr-${i}" aria-selected="false">${esc(r)}</span>`).join("")
      + `<span class="address-credit">Addresses &copy; OpenStreetMap</span>`;
    addressList.hidden = !results.length;
    addressInput.setAttribute("aria-expanded", String(Boolean(results.length)));
    addressInput.removeAttribute("aria-activedescendant");
  }
  function highlightAddress(i) {
    activeOption = i;
    addressList.querySelectorAll(".address-option").forEach((el, n) => el.setAttribute("aria-selected", String(n === i)));
    if (i >= 0) addressInput.setAttribute("aria-activedescendant", `addr-${i}`);
  }
  function pickAddress(i) {
    addressInput.value = addressOptions[i];
    showAddresses([]);
    saveDraft();
  }

  addressInput.addEventListener("input", () => {
    clearTimeout(addressTimer);
    addressSearch?.abort();
    const q = addressInput.value.trim();
    if (q.length < 3) return showAddresses([]);
    addressTimer = setTimeout(async () => {
      addressSearch = new AbortController();
      try {
        const results = await findAddresses(q, addressSearch.signal);
        if (addressInput.value.trim() === q) showAddresses(results);
      } catch {} // no suggestions; they can still type the whole address
    }, 250);
  });
  addressInput.addEventListener("keydown", (e) => {
    if (addressList.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = addressOptions.length;
      highlightAddress(e.key === "ArrowDown" ? (activeOption + 1) % n : (activeOption - 1 + n) % n);
    } else if (e.key === "Enter" && activeOption >= 0) {
      e.preventDefault();
      pickAddress(activeOption);
    } else if (e.key === "Escape") {
      showAddresses([]);
    }
  });
  // mousedown, not click, so the field doesn't lose focus (and close the list) first
  addressList.addEventListener("mousedown", (e) => {
    const option = e.target.closest(".address-option");
    e.preventDefault();
    if (option) pickAddress(Number(option.id.slice(5)));
  });
  addressInput.addEventListener("blur", () => showAddresses([]));

  // ---------- Review screen ----------
  function buildSummary() {
    const services = serviceBoxes.filter((b) => b.checked).map((b) => b.value);
    const rows = [
      ["What", services.join(", "), 1],
      ...(starBox.checked && packageText() ? [["Stars", packageText(), 1]] : []),
      ["Car", carValue().text, 2],
      ["When", pickedSlot()?.label || `${prettyDate(dateInput.value)}, ${picked("time") || "Any Time"}`, 3],
      ...(addressInput.value.trim() ? [["Where", addressInput.value.trim(), 3]] : []),
      ["You", `${nameInput.value.trim()}, ${isPhone(phoneInput.value) ? prettyPhone(phoneInput.value) : phoneInput.value} (${picked("reach") === "Call" ? "call" : "text"})`, 4],
    ];
    const notes = form.elements.notes.value.trim();
    if (notes) rows.push(["Notes", notes, 4]);
    document.getElementById("summary").innerHTML = rows.map(([label, value, step]) => `
      <div class="summary-row">
        <dt>${label}</dt>
        <dd>${esc(value)}</dd>
        <button type="button" class="edit-link" data-goto="${step}" aria-label="Edit ${label}">Edit</button>
      </div>`).join("");
    const est = estimateText();
    estimateEl.hidden = !est;
    estimateEl.textContent = est ? `Estimate: ${est}.` : "";
  }
  document.getElementById("summary").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-goto]");
    if (btn) go(Number(btn.dataset.goto));
  });

  // ---------- Moving between steps ----------
  // Each step gets its own history entry, so the phone's back button goes to the previous step.
  let current = 1;
  let furthest = 1;

  function show(n, { focus = true } = {}) {
    current = n;
    steps.forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
    progressItems.forEach((li) => {
      const s = Number(li.dataset.step);
      li.classList.toggle("is-done", s < n);
      li.classList.toggle("is-current", s === n);
      if (s === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
    btnBack.hidden = n === 1;
    btnNext.hidden = n === LAST;
    btnSend.hidden = n !== LAST;
    status.textContent = "";
    status.className = "form-status";
    if (n === LAST) buildSummary();
    if (focus) {
      document.getElementById("wizard-head").scrollIntoView({ block: "start" });
      steps[n - 1].querySelector("h2").focus({ preventScroll: true });
    }
  }

  function go(n) {
    if (n === current) return;
    history.pushState({ step: n }, "", `#step-${n}`);
    show(n);
  }

  btnNext.addEventListener("click", () => {
    const bad = stepChecks[current]();
    if (bad) { bad.focus(); return; }
    furthest = Math.max(furthest, current + 1);
    saveDraft();
    go(current + 1);
  });
  btnBack.addEventListener("click", () => history.back());

  // Back/forward buttons: never skip ahead past a step that hasn't been filled in
  addEventListener("popstate", (e) => {
    const n = Math.min(e.state?.step || 1, furthest);
    show(n);
  });

  // Enter in a text field moves on instead of submitting early
  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT" && current < LAST) { e.preventDefault(); btnNext.click(); }
  });

  // ---------- Draft: an unfinished request survives leaving the page ----------
  const DRAFT_KEY = "dojoglow-booking-draft";
  function saveDraft() {
    const data = {
      services: serviceBoxes.filter((b) => b.checked).map((b) => b.id),
      package: picked("package"),
      year: yearSel.value, make: makeSel.value, model: modelSel.value,
      makeOther: makeOther.value, modelOther: modelOther.value,
      date: dateInput.value, time: picked("time"), slot: picked("slot"), address: addressInput.value,
      name: nameInput.value, phone: phoneInput.value, reach: picked("reach"),
      notes: form.elements.notes.value, furthest,
    };
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch {}
  }
  form.addEventListener("change", saveDraft);
  form.addEventListener("input", saveDraft);

  async function restoreDraft() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch {}
    if (!d) return false;
    serviceBoxes.forEach((b) => { b.checked = d.services?.includes(b.id) || false; });
    packageRadios.forEach((r) => { r.checked = r.value === d.package; });
    updatePackages();
    const setRadio = (name, value) => form.querySelectorAll(`input[name="${name}"]`).forEach((r) => { if (value) r.checked = r.value === value; });
    setRadio("time", d.time);
    slotsReady.then(() => { setRadio("slot", d.slot); updateOwnTime(); });
    setRadio("reach", d.reach);
    if (d.date && d.date >= dateInput.min) dateInput.value = d.date;
    addressInput.value = d.address || "";
    nameInput.value = d.name || "";
    phoneInput.value = d.phone || "";
    form.elements.notes.value = d.notes || "";
    if (d.year) {
      yearSel.value = d.year;
      await onYear();
      if (d.make) {
        makeSel.value = d.make;
        await onMake();
        makeOther.value = d.makeOther || "";
        if (d.model) { modelSel.value = d.model; showOther(modelOther, d.model === OTHER); }
        if (modelOther.parentElement.hidden === false) modelOther.value = d.modelOther || "";
      }
    }
    furthest = Math.min(d.furthest || 1, LAST);
    return true;
  }
  const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch {} };

  // ---------- Sending ----------
  // The site's Cloudflare Worker (/api/book, see worker/index.js) emails the request and sends a
  // phone alert at the same time; it reports success if either gets through.
  const BOOK_ENDPOINT = "/api/book";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    // Re-check everything in case something was cleared after it was filled in
    for (let n = 1; n < LAST; n++) {
      const bad = stepChecks[n]();
      if (bad) { go(n); bad.focus(); return; }
    }

    const car = carValue();
    const services = serviceBoxes.filter((b) => b.checked).map((b) => b.value);
    // Random reference (about a billion possibilities), no look-alike characters
    const REF_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const ref = `DG-${[...crypto.getRandomValues(new Uint8Array(6))].map((n) => REF_CHARS[n % REF_CHARS.length]).join("")}`;
    const name = nameInput.value.trim();
    const phone = prettyPhone(phoneInput.value);
    const reach = picked("reach") || "Text";
    const slot = pickedSlot();
    const short = services.map((s) => (s === "Starlight Headliner" && packageText() ? `Starlight (${packageText().split(",")[0]})` : s)).join(" + ");

    const booking = {
      name,
      phone,
      reach,
      car: car.text,
      wants: short,
      services: services.join(", "),
      starPackage: starBox.checked ? packageText() : "",
      estimate: estimateText(),
      date: slot ? "" : dateInput.value ? prettyDate(dateInput.value) : "",
      time: slot ? "" : picked("time") || "Any Time",
      slotKey: slot?.key || "",
      slotLabel: slot?.label || "",
      address: addressInput.value.trim(),
      notes: form.elements.notes.value.trim(),
      ref,
      honey: form.elements._honey.value,
    };

    btnSend.disabled = true;
    btnSend.textContent = "Sending…";
    status.textContent = "";
    status.className = "form-status";
    try {
      const res = await fetch(BOOK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(booking),
      });
      const data = await res.json().catch(() => ({}));
      if (data.taken) {
        // Someone else just requested that time: show what's still open
        await loadSlots();
        go(3);
        setError("err-slot", null, "Sorry, that time was just taken. Pick another one.");
        openList.querySelector("input")?.focus();
        return;
      }
      if (!res.ok || !data.ok) throw new Error(`${data.email || ""} / ${data.alert || ""}`.trim() || res.status);
      if (data.email !== "sent" || data.alert !== "sent") console.warn("Booking partly delivered:", data);

      clearDraft();
      form.hidden = true;
      document.getElementById("progress").hidden = true;
      document.querySelector(".wizard-sub").hidden = true;
      const done = document.getElementById("done");
      document.getElementById("done-text").textContent =
        `Thanks, ${name.split(" ")[0]}. I'll ${reach === "Call" ? "call" : "text"} you at ${phone} within a day with a quote and ${slot ? `to confirm ${slot.label}` : "open dates"}.`;
      document.getElementById("done-ref").textContent = `Your reference: ${ref}`;
      done.hidden = false;
      history.replaceState({ step: LAST }, "", "#sent");
      document.getElementById("done-title").focus();
    } catch (err) {
      console.error("Booking request failed:", err);
      status.textContent = "Your request didn't go through. Check your connection and try again, or message me on TikTok or Instagram @dojo.glow.";
      status.className = "form-status error";
    } finally {
      btnSend.disabled = false;
      btnSend.textContent = "Send Request";
    }
  });

  // ---------- Start ----------
  (async () => {
    await restoreDraft();
    // Links like book.html?service=underglow pre-select that service
    const want = new URLSearchParams(location.search).get("service");
    const box = want && document.getElementById(`svc-${want}`);
    if (box) { box.checked = true; updatePackages(); }
    history.replaceState({ step: 1 }, "", location.pathname + location.search);
    show(1, { focus: false });
  })();
})();
