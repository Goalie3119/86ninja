// Shared by every page: loads the site's content from Sanity and fills in the editable text.
//
// Text, gallery and reviews are edited in Sanity Studio (https://dojoglow.sanity.studio) and read
// here from Sanity's public CDN on each visit. If Sanity can't be reached, pages keep their
// built-in text. Page scripts use window.DOJO.content for the gallery and reviews. Customer reviews
// only appear once approved (published) in Sanity; drafts aren't visible here.
(() => {
  const SANITY = { projectId: "07jssx53", dataset: "production", apiVersion: "2025-02-19" };
  const CONTENT_QUERY = `{
    "text": *[_id == "siteText"][0],
    "gallery": *[_id == "gallery"][0].items[]{ _type, caption, alt, "url": asset->url },
    "reviews": *[_id == "reviews"][0].items[]{ name, car, work, stars, featured, text },
    "customerReviews": *[_type == "customerReview"] | order(submittedAt desc){ name, car, work, stars, featured, text }
  }`;

  const content = fetch(
    `https://${SANITY.projectId}.apicdn.sanity.io/v${SANITY.apiVersion}/data/query/${SANITY.dataset}` +
      `?query=${encodeURIComponent(CONTENT_QUERY)}`,
    // Check with the CDN each visit instead of reusing the browser's copy, so edits show right away
    { cache: "no-cache" },
  )
    .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
    .then((data) => data.result || {})
    .catch((err) => { console.warn("Couldn't load content from Sanity:", err); return {}; });

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // data-text="hero-tagline" on a page = the heroTagline field in Site Text
  const camel = (key) => key.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
  content.then(({ text }) => {
    if (text) {
      document.querySelectorAll("[data-text]").forEach((el) => {
        const value = text[camel(el.dataset.text)];
        if (typeof value === "string" && value.trim()) el.textContent = value.trim();
      });
    }
    // Lets page scripts refresh anything built from that text (e.g. booking prices)
    document.dispatchEvent(new Event("dojo:text"));
  });

  window.DOJO = { content, esc };
})();
