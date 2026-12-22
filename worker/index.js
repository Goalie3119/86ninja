// Dojoglow's Cloudflare Worker.
//
// Website files are served straight from public/. This only handles POST /api/notify, sent by the
// booking page after a request goes out: it pushes a phone alert to the owner through ntfy
// (https://ntfy.sh). The ntfy topic works like a password, so it lives in the NTFY_TOPIC secret
// (Cloudflare dashboard > dojoglow > Settings > Variables and Secrets), never in this public repo.
//
// NTFY_TOKEN (optional secret): an ntfy.sh account access token. Without one, ntfy limits messages
// by sending address, and Cloudflare's addresses are shared with countless other sites, so the free
// daily quota can already be used up. With a token, the limit is this account's own.

const MAX_BODY = 4000;   // bytes; a booking summary is well under this
const MAX_FIELD = 300;   // characters per field

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/notify") return notify(request, env, url);
    return env.ASSETS.fetch(request);
  },
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function notify(request, env, url) {
  if (request.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  // Only the site's own pages may ask for an alert
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== url.host) return json({ ok: false, error: "Wrong origin" }, 403);

  // Tolerate stray spaces or quotes pasted into the dashboard along with the topic
  const topic = String(env.NTFY_TOPIC || "").trim().replace(/^["']|["']$/g, "");
  if (!topic) return json({ ok: false, error: "Alerts aren't set up yet" }, 503);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
    return json({ ok: false, error: "NTFY_TOPIC has characters ntfy doesn't allow (letters, numbers, - and _ only)" }, 500);
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: "Too large" }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ ok: false, error: "Bad JSON" }, 400); }

  const field = (k) => String(b?.[k] ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_FIELD);
  // Spam trap filled in: pretend it worked, send nothing
  if (field("honey")) return json({ ok: true });

  const name = field("name");
  const digits = field("phone").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (!name || digits.length !== 10) return json({ ok: false, error: "Missing name or phone" }, 400);

  const phone = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  const reach = field("reach") === "Call" ? "Call" : "Text";
  const lines = [
    field("car"),
    field("wants"),
    field("estimate") && `Estimate: ${field("estimate")}`,
    field("when") && `When: ${field("when")}`,
    `${phone}, prefers ${reach.toLowerCase()}`,
    field("notes") && `Notes: ${field("notes")}`,
    field("ref") && `Ref ${field("ref")}`,
  ].filter(Boolean);

  // Tapping the alert opens a text (or call) to the customer; buttons offer both
  const headers = { "content-type": "application/json" };
  const token = String(env.NTFY_TOKEN || "").trim();
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch("https://ntfy.sh/", {
    method: "POST",
    headers,
    body: JSON.stringify({
      topic,
      title: `New booking: ${name}`,
      message: lines.join("\n"),
      tags: ["car", "sparkles"],
      priority: 4,
      click: `${reach === "Call" ? "tel" : "sms"}:+1${digits}`,
      actions: [
        { action: "view", label: "Text", url: `sms:+1${digits}`, clear: true },
        { action: "view", label: "Call", url: `tel:+1${digits}`, clear: true },
      ],
    }),
  });
  if (res.ok) return json({ ok: true });
  // Pass ntfy's reason along (it never includes the topic) so problems are easy to diagnose
  const reason = await res.json().then((d) => d.error).catch(() => "");
  return json({ ok: false, error: `ntfy refused the alert (${res.status})${reason ? `: ${reason}` : ""}` }, 502);
}
