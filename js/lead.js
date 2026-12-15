/**
 * lead.js, sends every [data-lead-form] to /api/lead (Grove + auto-reply).
 * Evergreen Digital · evergreendigitalco.com
 *
 * Attribution: the first page of a visit saves utm_*, gclid, gbraid, wbraid and
 * the landing page in sessionStorage, so a lead from any later page keeps them.
 * Each form sets its own form_placement (hidden input).
 * Without JavaScript the form still posts to /api/lead and lands on /thank-you.html.
 */

const KEY = "evg_attr";
const PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "gbraid", "wbraid"];

function store() {
  try {
    const q = new URLSearchParams(location.search);
    const fromUrl = Object.fromEntries(PARAMS.filter((k) => q.get(k)).map((k) => [k, q.get(k).slice(0, 500)]));
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    // A new ad click replaces the old one; otherwise keep the first landing page.
    if (!saved || Object.keys(fromUrl).length) {
      sessionStorage.setItem(KEY, JSON.stringify({ ...fromUrl, landing_page: location.href.slice(0, 2000) }));
    }
  } catch {
    /* storage blocked: attribution is best effort */
  }
}

/** Ad and landing-page details saved at the start of the visit. */
export function leadAttribution() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function fields(form) {
  const out = {};
  for (const [k, v] of new FormData(form)) {
    if (typeof v !== "string") continue;
    out[k] = k in out ? [].concat(out[k], v) : v;
  }
  return out;
}

function showError(form, msg) {
  let el = form.querySelector("[data-lead-error]");
  if (!el) {
    el = document.createElement("p");
    el.dataset.leadError = "";
    el.setAttribute("role", "alert");
    el.style.cssText = "color:#b3261e;font-size:14px;margin:10px 0 0";
    form.querySelector('[type="submit"]')?.after(el);
  }
  el.textContent = msg;
}

export function initLeadForms() {
  store();
  document.querySelectorAll("form[data-lead-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      if (e.defaultPrevented) return; // another handler (e.g. closed campaign) stopped it
      e.preventDefault();
      if (!form.checkValidity()) return form.reportValidity();
      const btn = form.querySelector('[type="submit"]');
      // Same key on a retry of the same submission, so Grove never makes a duplicate.
      form.dataset.idem ||= crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(36).slice(2);
      const f = fields(form);
      const body = { ...f, attribution: { ...leadAttribution(), form_placement: f.form_placement } };
      const label = btn?.textContent;
      if (btn) { btn.disabled = true; btn.textContent = "Sending..."; }
      try {
        const res = await fetch("/api/lead", {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": form.dataset.idem },
          body: JSON.stringify(body),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || "Something went wrong.");
        location.href = "/thank-you.html?f=" + encodeURIComponent(f.form_placement || "");
      } catch (err) {
        showError(form, err.message || "Something went wrong. Please email hello@evergreendigitalco.com.");
        if (btn) { btn.disabled = false; btn.textContent = label; }
      }
    });
  });
}

/**
 * Sends a lead to /api/lead without waiting or leaving the page (used by the
 * Calendly booking popup). keepalive lets it finish even if the page changes.
 */
export function sendLeadInBackground(fields, placement) {
  try {
    fetch("/api/lead", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(36).slice(2) },
      body: JSON.stringify({ ...fields, form_placement: placement, attribution: { ...leadAttribution(), form_placement: placement } }),
    }).catch(() => {});
  } catch {
    /* never block the visitor */
  }
}

