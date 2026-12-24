// Dojoglow's Cloudflare Worker.
//
// Website files come from public/. The Worker also handles:
//   POST /api/book          booking requests (below)
//   GET  /api/review/check  whether a customer's private review link is valid and unused
//   POST /api/review        a review sent through that link, saved to Sanity as an unpublished draft
//   GET  /api/slots         open times he listed in Sanity that no one has requested yet
//
// Each booking request is delivered two ways at once:
//   - an email through Resend (https://resend.com), usually within seconds
//   - a phone alert through ntfy (https://ntfy.sh), with Text and Call buttons
// The customer sees success if either one gets through.
//
// Settings live in the Cloudflare dashboard (dojoglow > Settings > Variables and Secrets), never in
// this public repo:
//   RESEND_API_KEY  Resend API key (sending access)
//   BOOKING_EMAIL   where booking emails go. Until a domain is verified in Resend, this must be the
//                   email the Resend account was created with.
//   NTFY_TOPIC      the private ntfy topic his phone app subscribes to (works like a password)
//   NTFY_TOKEN      ntfy.sh account access token. Without one, ntfy limits messages by sending
//                   address, and Cloudflare's addresses are shared with countless other sites.
//   REVIEW_SECRET   signs review links so only real customers (with a booking reference) can review
//   SANITY_WRITE_TOKEN  Sanity API token (Contributor) used to save submitted reviews and requested
//                       times as drafts, and to read those drafts

const MAX_BODY = 6000;   // bytes; a booking is well under this
const MAX_FIELD = 300;   // characters per field (notes get more)
const FROM = "Dojoglow Bookings <onboarding@resend.dev>"; // switch to a verified domain address later

const SITE_HOST = "dojoglow.com";
const SHOP_ORIGIN = "https://shop.dojoglow.com";
// Paths that belonged to the Shopify store when it lived on dojoglow.com. Old links (TikTok bio,
// posts, emails, order pages) go to the same page on the store's new address.
const STORE_PATHS = /^\/(products|collections|cart|checkout|checkouts|pages|policies|account|orders|blogs|search|apps|discount|gift_cards|tools|services)(\/|$)/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // One address for the site: www.dojoglow.com and the old workers.dev address -> dojoglow.com
    if (url.hostname === `www.${SITE_HOST}` || url.hostname.endsWith(".workers.dev")) {
      url.hostname = SITE_HOST;
      return Response.redirect(url.toString(), 301);
    }
    if (STORE_PATHS.test(url.pathname)) {
      return Response.redirect(SHOP_ORIGIN + url.pathname + url.search, 301);
    }
    if (url.pathname === "/api/book") return book(request, env, url);
    if (url.pathname === "/api/review/check") return reviewCheck(request, env, url);
    if (url.pathname === "/api/review") return reviewSubmit(request, env, url);
    if (url.pathname === "/api/slots") return slotsList(env);
    return env.ASSETS.fetch(request);
  },
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const clean = (value) => String(value || "").trim().replace(/^["']|["']$/g, "");
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function book(request, env, url) {
  if (request.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  // Only the site's own pages may send bookings
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== url.host) return json({ ok: false, error: "Wrong origin" }, 403);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: "Too large" }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ ok: false, error: "Bad JSON" }, 400); }

  const field = (k, max = MAX_FIELD) => String(b?.[k] ?? "").replace(/[ \t]+/g, " ").trim().slice(0, max);
  // Spam trap filled in: pretend it worked, send nothing
  if (field("honey")) return json({ ok: true });

  const digits = field("phone").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const booking = {
    name: field("name"),
    phone: `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`,
    digits,
    reach: field("reach") === "Call" ? "Call" : "Text",
    car: field("car"),
    wants: field("wants"),
    services: field("services"),
    starPackage: field("starPackage"),
    estimate: field("estimate"),
    date: field("date"),
    time: field("time"),
    address: field("address"),
    notes: field("notes", 1500),
    ref: field("ref").slice(0, 20),
  };
  if (!booking.name || digits.length !== 10) return json({ ok: false, error: "Missing name or phone" }, 400);

  // One of his open times: hold it for them first, so no one else can request it
  const slotKey = field("slotKey", 40);
  let held = false;
  if (slotKey) {
    try {
      held = await holdSlot(env, slotKey, booking);
      if (!held) return json({ ok: false, taken: true }, 409);
      booking.slot = held.label;
    } catch (err) {
      // Sanity unreachable: still send the request, and say the time couldn't be held
      console.error("Couldn't hold open time", err);
      booking.slot = `${field("slotLabel", 60)} (couldn't hold it on the site; check no one else has it)`;
    }
  }

  booking.reviewLink = await reviewLink(env, booking).catch(() => "");
  const [email, alert] = await Promise.allSettled([sendEmail(booking, env), sendAlert(booking, env)]);
  const result = {
    ok: email.status === "fulfilled" || alert.status === "fulfilled",
    email: email.status === "fulfilled" ? "sent" : String(email.reason?.message || email.reason),
    alert: alert.status === "fulfilled" ? "sent" : String(alert.reason?.message || alert.reason),
  };
  if (!result.ok) {
    console.error("Booking not delivered", result);
    // He never heard about it, so offer the time again
    if (held) await releaseSlot(env, slotKey).catch((err) => console.error("Couldn't release open time", err));
  }
  return json(result, result.ok ? 200 : 502);
}

// ---------- Open times ----------
// He lists times he can start an install in Sanity Studio (Availability). The booking form offers
// the ones still free. Requesting one saves a private hold (drafts.slothold-<time's key>) and the
// time stops showing; deleting the hold in the Studio (Requested Times) offers it again.
const SLOT_LEAD_MS = 2 * 60 * 60 * 1000; // times starting in less than 2 hours aren't offered
const slotLabel = (iso) => new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
}).format(new Date(iso));

async function openTimes(env) {
  const q = new URLSearchParams({
    query: `{ "times": *[_id == "availability"][0].times[defined(start)]{ _key, start }, "held": *[_type == "slotHold"].slotKey }`,
    perspective: "raw", // the holds are drafts; "availability" itself is only the published version
  });
  const { result } = await sanity(env, `query/${SANITY.dataset}?${q}`);
  const held = new Set(result?.held || []);
  const soonest = Date.now() + SLOT_LEAD_MS;
  return (result?.times || [])
    .filter((t) => !held.has(t._key) && Date.parse(t.start) > soonest)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((t) => ({ key: t._key, start: t.start, label: slotLabel(t.start) }));
}

async function slotsList(env) {
  try {
    return json({ ok: true, times: (await openTimes(env)).slice(0, 40) });
  } catch (err) {
    console.error("Open times failed", err);
    return json({ ok: false, times: [] }, 503);
  }
}

// The open time if it's now held for them, or false if it's gone (taken, removed or too soon)
async function holdSlot(env, key, bk) {
  const slot = (await openTimes(env)).find((t) => t.key === key);
  if (!slot) return false;
  try {
    await sanity(env, `mutate/${SANITY.dataset}`, {
      method: "POST",
      // "create" fails if the hold already exists, so two people can't both get the same time
      body: JSON.stringify({ mutations: [{ create: {
        _id: `drafts.slothold-${key}`,
        _type: "slotHold",
        slotKey: key,
        start: slot.start,
        customer: bk.name,
        phone: bk.phone,
        bookingRef: bk.ref,
        requestedAt: new Date().toISOString(),
      } }] }),
    });
  } catch (err) {
    if (String(err.message).startsWith("Sanity 409")) return false;
    throw err;
  }
  return slot;
}

async function releaseSlot(env, key) {
  await sanity(env, `mutate/${SANITY.dataset}`, {
    method: "POST",
    body: JSON.stringify({ mutations: [{ delete: { id: `drafts.slothold-${key}` } }] }),
  });
}

// ---------- Email (Resend) ----------
async function sendEmail(bk, env) {
  const key = clean(env.RESEND_API_KEY);
  const to = clean(env.BOOKING_EMAIL);
  if (!key || !to) throw new Error("Email isn't set up yet");

  // [label, plain text, html] for each line of the email
  const rows = [
    ["Customer", bk.name],
    ["Phone", bk.phone, `<a href="tel:+1${bk.digits}">${bk.phone}</a> &nbsp;&middot;&nbsp; <a href="sms:+1${bk.digits}">Text</a>`],
    ["Reach them by", bk.reach],
    ["Car", bk.car],
    ["Wants", bk.services],
    ["Star package", bk.starPackage || "(no headliner)"],
    ["Estimate", bk.estimate || "(quote needed)"],
    ...(bk.slot ? [["Open time picked", `${bk.slot}\nHeld for them on the site. Delete it under Requested Times in Sanity Studio to offer it again.`]]
      : [["Preferred date", bk.date || "Flexible"], ["Time of day", bk.time || "Any Time"]]),
    ["Address", bk.address || "(none given)", bk.address &&
      `${escHtml(bk.address)}<br><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(bk.address)}">Open in Maps</a>`],
    ["Notes", bk.notes || "(none)"],
    ["Reference", bk.ref],
    ...(bk.reviewLink ? [["Review link", bk.reviewLink,
      `<a href="${escHtml(bk.reviewLink)}">Their private review link</a><br><span style="color:#5b6478;font-size:13px">After the install, text this link to ${escHtml(bk.name.split(" ")[0])}. It works once.</span>`]] : []),
  ].map(([label, text, html]) => [label, text, html || escHtml(text).replace(/\n/g, "<br>")]);
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#0b1020">
  <table role="presentation" style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;border:1px solid #dde3ee;border-collapse:separate;overflow:hidden">
    <tr><td style="background:#000;padding:18px 22px;color:#fff;font-size:18px;font-weight:bold">
      New booking: ${escHtml(bk.name)}
      <div style="font-size:14px;font-weight:normal;color:#9ccaff;margin-top:4px">${escHtml(bk.car)} &middot; ${escHtml(bk.wants)}</div>
    </td></tr>
    <tr><td style="padding:8px 22px 4px">
      <table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px">
        ${rows.map(([k, , v]) => `<tr><td style="padding:9px 12px 9px 0;color:#5b6478;white-space:nowrap;vertical-align:top;border-bottom:1px solid #eef1f6">${k}</td><td style="padding:9px 0;border-bottom:1px solid #eef1f6">${v}</td></tr>`).join("")}
      </table>
    </td></tr>
    <tr><td style="padding:16px 22px 22px">
      <a href="${bk.reach === "Call" ? "tel" : "sms"}:+1${bk.digits}" style="display:inline-block;background:#2f86ff;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${bk.reach === "Call" ? "Call" : "Text"} ${escHtml(bk.name.split(" ")[0])}</a>
    </td></tr>
  </table></body></html>`;
  const text = rows.map(([label, value]) => `${label}: ${value}`).join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      // The same booking isn't emailed twice if a request is retried
      "idempotency-key": `booking-${bk.ref}`,
    },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      subject: `New booking: ${bk.name}, ${bk.car}, ${bk.wants}`,
      html,
      text,
    }),
  });
  if (!res.ok) {
    const reason = await res.json().then((d) => d.message).catch(() => "");
    throw new Error(`Resend refused the email (${res.status})${reason ? `: ${reason}` : ""}`);
  }
}

// ---------- Phone alert (ntfy) ----------
async function sendAlert(bk, env) {
  const topic = clean(env.NTFY_TOPIC);
  if (!topic) throw new Error("Alerts aren't set up yet");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) throw new Error("NTFY_TOPIC has characters ntfy doesn't allow");

  const lines = [
    bk.car,
    bk.wants,
    bk.estimate && `Estimate: ${bk.estimate}`,
    bk.slot ? `Open time: ${bk.slot}` : `When: ${bk.date || "Flexible"}, ${bk.time || "Any Time"}`,
    bk.address && `Where: ${bk.address}`,
    `${bk.phone}, prefers ${bk.reach.toLowerCase()}`,
    bk.notes && `Notes: ${bk.notes.slice(0, MAX_FIELD)}`,
    bk.ref && `Ref ${bk.ref}`,
  ].filter(Boolean);

  const headers = { "content-type": "application/json" };
  const token = clean(env.NTFY_TOKEN);
  if (token) headers.authorization = `Bearer ${token}`;
  // Tapping the alert opens a text (or call) to the customer; buttons offer both
  const res = await fetch("https://ntfy.sh/", {
    method: "POST",
    headers,
    body: JSON.stringify({
      topic,
      title: `New booking: ${bk.name}`,
      message: lines.join("\n"),
      tags: ["car", "sparkles"],
      priority: 4,
      click: `${bk.reach === "Call" ? "tel" : "sms"}:+1${bk.digits}`,
      actions: [
        { action: "view", label: "Text", url: `sms:+1${bk.digits}`, clear: true },
        { action: "view", label: "Call", url: `tel:+1${bk.digits}`, clear: true },
      ],
    }),
  });
  if (!res.ok) {
    const reason = await res.json().then((d) => d.error).catch(() => "");
    // Says whether an account token was sent (never the token itself), to tell quota problems apart
    throw new Error(`ntfy refused the alert (${res.status}, ${token ? "with" : "without"} account token)${reason ? `: ${reason}` : ""}`);
  }
}

// ---------- Reviews from real customers ----------
// A review link carries the booking reference and a key made from it with REVIEW_SECRET, so links
// can't be made up. Each reference can be used for one review, ever: sending a review also saves a
// private "link used" record (drafts.reviewlink-<ref>) that stays even if the review is deleted, so
// a rejected review can't simply be sent again. Reviews are saved as unpublished drafts: the public
// site can't see them until he clicks Publish in Sanity Studio.
const SANITY = { project: "07jssx53", dataset: "production", api: "v2025-02-19" };
const REF_RE = /^DG-[A-Z0-9]{4,10}$/;

async function reviewKey(env, ref) {
  const secret = clean(env.REVIEW_SECRET);
  if (!secret) throw new Error("Reviews aren't set up yet");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`review:${ref}`)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 22);
}

async function reviewLink(env, bk) {
  if (!REF_RE.test(bk.ref)) return "";
  const params = new URLSearchParams({ ref: bk.ref, key: await reviewKey(env, bk.ref), name: bk.name.split(" ")[0], car: bk.car, work: bk.services });
  return `https://${SITE_HOST}/review?${params}`;
}

// Checks the link's key without leaking timing differences
async function validKey(env, ref, key) {
  if (!REF_RE.test(ref) || typeof key !== "string") return false;
  const expected = await reviewKey(env, ref);
  if (key.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function sanity(env, path, init = {}) {
  const token = clean(env.SANITY_WRITE_TOKEN);
  if (!token) throw new Error("Sanity isn't set up yet");
  const res = await fetch(`https://${SANITY.project}.api.sanity.io/${SANITY.api}/data/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Sanity ${res.status}: ${data?.error?.description || data?.message || ""}`);
  return data;
}

// Has this booking reference already been used (review waiting, approved, or deleted after use)?
async function reviewUsed(env, ref) {
  const ids = JSON.stringify([`review-${ref}`, `drafts.review-${ref}`, `drafts.reviewlink-${ref}`]);
  const q = new URLSearchParams({ query: "count(*[_id in $ids])", $ids: ids, perspective: "raw" });
  const data = await sanity(env, `query/${SANITY.dataset}?${q}`);
  return data.result > 0;
}

async function reviewCheck(request, env, url) {
  const ref = url.searchParams.get("ref") || "";
  const key = url.searchParams.get("key") || "";
  try {
    if (!(await validKey(env, ref, key))) return json({ ok: false, reason: "invalid" });
    if (await reviewUsed(env, ref)) return json({ ok: false, reason: "used" });
    return json({ ok: true });
  } catch (err) {
    console.error("Review check failed", err);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}

async function reviewSubmit(request, env, url) {
  if (request.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== url.host) return json({ ok: false, error: "Wrong origin" }, 403);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: "Too large" }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ ok: false, error: "Bad JSON" }, 400); }
  const field = (k, max = 120) => String(b?.[k] ?? "").replace(/[ \t]+/g, " ").trim().slice(0, max);
  if (field("honey")) return json({ ok: true });

  const ref = field("ref", 20);
  const review = {
    name: field("name", 60),
    car: field("car"),
    work: field("work"),
    stars: Math.min(5, Math.max(1, Math.round(Number(b?.stars) || 0))),
    text: field("text", 2000),
  };
  if (!review.name || !review.text || !b?.stars) return json({ ok: false, error: "Add your name, stars and a review." }, 400);

  try {
    if (!(await validKey(env, ref, field("key", 40)))) return json({ ok: false, error: "This review link isn't valid." }, 403);
    if (await reviewUsed(env, ref)) return json({ ok: false, error: "A review was already sent with this link. Thank you!" }, 409);
    await sanity(env, `mutate/${SANITY.dataset}`, {
      method: "POST",
      body: JSON.stringify({ mutations: [
        { create: {
          _id: `drafts.review-${ref}`,
          _type: "customerReview",
          ...review,
          featured: false,
          bookingRef: ref,
          submittedAt: new Date().toISOString(),
        } },
        // The "link used" record: private (a draft), not shown in the Studio, kept for good
        { createIfNotExists: { _id: `drafts.reviewlink-${ref}`, _type: "reviewLinkUsed", ref, usedAt: new Date().toISOString() } },
      ] }),
    });
  } catch (err) {
    console.error("Review save failed", err);
    return json({ ok: false, error: "Your review couldn't be saved right now. Please try again in a bit." }, 503);
  }

  // Let him know there's a review to approve (best effort)
  await pushAlert(env, {
    title: `New review from ${review.name}: ${"★".repeat(review.stars)}`,
    message: `${review.text.slice(0, 240)}\n\nOpen Sanity Studio > Customer Reviews and click Publish to show it on the site.`,
    click: `https://dojoglow.sanity.studio/intent/edit/id=review-${ref};type=customerReview`,
    tags: ["star"],
  }).catch((err) => console.warn("Review alert failed", err));

  return json({ ok: true });
}

async function pushAlert(env, { title, message, click, tags = [], actions }) {
  const topic = clean(env.NTFY_TOPIC);
  if (!topic) throw new Error("Alerts aren't set up yet");
  const headers = { "content-type": "application/json" };
  const token = clean(env.NTFY_TOKEN);
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch("https://ntfy.sh/", {
    method: "POST",
    headers,
    body: JSON.stringify({ topic, title, message, click, tags, priority: 3, ...(actions ? { actions } : {}) }),
  });
  if (!res.ok) throw new Error(`ntfy ${res.status}`);
}
