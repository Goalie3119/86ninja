// Dojoglow's Cloudflare Worker.
//
// Website files are served straight from public/. This only handles POST /api/book, sent by the
// booking page. It delivers each request two ways at once:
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
    notes: field("notes", 1500),
    ref: field("ref").slice(0, 20),
  };
  if (!booking.name || digits.length !== 10) return json({ ok: false, error: "Missing name or phone" }, 400);

  const [email, alert] = await Promise.allSettled([sendEmail(booking, env), sendAlert(booking, env)]);
  const result = {
    ok: email.status === "fulfilled" || alert.status === "fulfilled",
    email: email.status === "fulfilled" ? "sent" : String(email.reason?.message || email.reason),
    alert: alert.status === "fulfilled" ? "sent" : String(alert.reason?.message || alert.reason),
  };
  if (!result.ok) console.error("Booking not delivered", result);
  return json(result, result.ok ? 200 : 502);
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
    ["Preferred date", bk.date || "Flexible"],
    ["Time of day", bk.time || "Any Time"],
    ["Notes", bk.notes || "(none)"],
    ["Reference", bk.ref],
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
    `When: ${bk.date || "Flexible"}, ${bk.time || "Any Time"}`,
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
