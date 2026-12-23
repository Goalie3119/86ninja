// Review page: customers arrive from their private link (dojoglow.com/review?ref=…&key=…).
// The link is checked first; a valid, unused link shows the form. Sent reviews wait for approval
// in Sanity Studio before they appear on the site (see worker/index.js).
(() => {
  const params = new URLSearchParams(location.search);
  const ref = params.get("ref") || "";
  const key = params.get("key") || "";

  const checking = document.getElementById("review-checking");
  const problem = document.getElementById("review-problem");
  const problemText = document.getElementById("review-problem-text");
  const form = document.getElementById("review-form");
  const status = document.getElementById("review-status");
  const sendBtn = document.getElementById("r-send");

  const PROBLEMS = {
    missing: "This page needs your personal review link. Check the text I sent you after your install.",
    invalid: "This review link doesn't look right. Make sure you opened the whole link from my text, or ask me to send it again.",
    used: "A review was already sent with this link. Thank you!",
    unavailable: "Reviews can't be sent right now. Please try again in a little while.",
  };
  function showProblem(reason) {
    checking.hidden = true;
    form.hidden = true;
    problemText.textContent = PROBLEMS[reason] || PROBLEMS.unavailable;
    problem.hidden = false;
  }

  // Pre-fill what the link already knows; the customer can change it
  document.getElementById("r-name").value = params.get("name") || "";
  document.getElementById("r-car").value = params.get("car") || "";
  document.getElementById("r-work").value = params.get("work") || "";

  if (!ref || !key) {
    showProblem("missing");
  } else {
    fetch(`/api/review/check?${new URLSearchParams({ ref, key })}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok) return showProblem(data.reason);
        checking.hidden = true;
        form.hidden = false;
      })
      .catch(() => showProblem("unavailable"));
  }

  function setError(id, el, message) {
    document.getElementById(id).textContent = message;
    if (el) el.setAttribute("aria-invalid", String(Boolean(message)));
    return !message;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const stars = form.querySelector('input[name="stars"]:checked')?.value;
    const text = document.getElementById("r-text");
    const name = document.getElementById("r-name");
    const ok = [
      setError("err-stars", null, stars ? "" : "Tap the stars to rate."),
      setError("err-text", text, text.value.trim().length >= 3 ? "" : "Write a few words about your install."),
      setError("err-name", name, name.value.trim() ? "" : "Add the name to show with your review."),
    ];
    if (ok.includes(false)) {
      (stars ? (text.value.trim().length >= 3 ? name : text) : form.querySelector('input[name="stars"]')).focus();
      return;
    }

    sendBtn.disabled = true;
    sendBtn.textContent = "Sending…";
    status.textContent = "";
    status.className = "form-status";
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ref, key, stars: Number(stars),
          text: text.value.trim(),
          name: name.value.trim(),
          car: document.getElementById("r-car").value.trim(),
          work: document.getElementById("r-work").value.trim(),
          honey: form.elements._honey.value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Your review couldn't be sent. Please try again.");
      form.hidden = true;
      document.getElementById("review-done").hidden = false;
      document.getElementById("review-done-title").focus();
    } catch (err) {
      status.textContent = err.message;
      status.className = "form-status error";
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = "Send Review";
    }
  });
})();
