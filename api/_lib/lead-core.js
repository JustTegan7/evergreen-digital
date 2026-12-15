/* =============================================================================
   lead-core.js, pure helpers for POST /api/lead (no network, unit tested).
   Turns any of the site's lead forms into the Grove inbound payload, signs it,
   and builds the auto-reply and team emails.
   ============================================================================= */

import { createHmac, randomUUID } from "node:crypto";

export const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "gbraid", "wbraid", "landing_page", "form_placement"];

// form_placement value -> what the visitor asked for
export const FORM_TYPES = {
  demo_modal: { kind: "demo", label: "Free demo request" },
  contact_section: { kind: "call", label: "Discovery call request" },
  community_application: { kind: "community", label: "Community Initiative application" },
  booking_modal: { kind: "booking", label: "Discovery call booking (Calendly popup)" },
  website_check: { kind: "check", label: "Free website check" },
};

// Fields that map onto Grove's own fields, or are form plumbing. Everything else goes in the message.
const CORE = new Set(["name", "first_name", "last_name", "contact_name", "email", "phone", "business", "organization", "website", "current_site_or_page", "message", "attribution", "_gotcha", "_subject", "_next", "_idem", "form_type", "campaign", ...ATTRIBUTION_KEYS]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clip = (v, max) => {
  const s = String(v ?? "").replace(/[ \t]+\n/g, "\n").trim();
  return s ? s.slice(0, max) : undefined;
};
const words = (k) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Body from JSON or a plain form post (no JavaScript). Repeated keys become arrays. */
export function parseBody(contentType, raw) {
  if (/application\/x-www-form-urlencoded/i.test(contentType || "")) {
    const out = {};
    for (const [k, v] of new URLSearchParams(raw)) out[k] = k in out ? [].concat(out[k], v) : v;
    return out;
  }
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** True when the hidden honeypot field was filled (a bot). */
export const isBot = (f) => Boolean(String(f._gotcha ?? "").trim());

/**
 * Form fields -> { lead, type } where lead is the Grove /api/inbound/leads payload.
 * Returns { error } when there is no valid email.
 */
export function toGroveLead(f) {
  const email = clip(f.email, 200)?.toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return { error: "Enter a valid email address." };

  const attrSrc = { ...(f.attribution && typeof f.attribution === "object" ? f.attribution : {}) };
  for (const k of ATTRIBUTION_KEYS) if (f[k] && !attrSrc[k]) attrSrc[k] = f[k];
  const attribution = {};
  for (const k of ATTRIBUTION_KEYS) {
    const v = clip(attrSrc[k], k === "landing_page" ? 2000 : 500);
    if (v) attribution[k] = v;
  }
  const type = FORM_TYPES[attribution.form_placement] || { kind: "other", label: "Website lead" };

  const name = clip(f.name, 120) || clip([f.first_name, f.last_name].filter(Boolean).join(" "), 120) || clip(f.contact_name, 120);
  const extras = Object.keys(f)
    .filter((k) => !CORE.has(k) && !k.startsWith("_"))
    .map((k) => [words(k), [].concat(f[k]).map((v) => String(v).trim()).filter(Boolean).join(", ")])
    .filter(([, v]) => v);
  const message = clip(
    [`${type.label}.`, ...extras.map(([k, v]) => `${k}: ${v}`), f.message ? `\n${String(f.message).trim()}` : ""].filter(Boolean).join("\n"),
    5000,
  );

  const lead = {
    businessName: clip(f.business, 200) || clip(f.organization, 200),
    name,
    email,
    phone: clip(f.phone, 40),
    website: clip(f.website, 300) || clip(f.current_site_or_page, 300),
    niche: type.kind === "community" ? "Nonprofit" : undefined,
    message,
    attribution,
  };
  for (const k of Object.keys(lead)) if (lead[k] === undefined) delete lead[k];
  return { lead, type };
}

/** Idempotency key from the browser, or a new one for a plain form post. */
export function idemKey(header, field) {
  const k = String(header || field || "").trim();
  return /^[A-Za-z0-9_-]{8,200}$/.test(k) ? k : randomUUID();
}

/** Headers Grove checks: hex HMAC-SHA256 of `${timestamp}.${body}`. */
export function groveHeaders(secret, body, key, nowMs = Date.now()) {
  const ts = String(Math.floor(nowMs / 1000));
  const sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return { "content-type": "application/json", "x-grove-timestamp": ts, "x-grove-signature": `sha256=${sig}`, "idempotency-key": key };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const wrap = (inner) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#1e2d24;font-size:15px;line-height:1.6">${inner}</div>`;

/** The thank-you email the visitor gets right away. Signed by the team, not a person. */
export function autoReply(lead, type) {
  // Calendly confirms bookings and the website check shows the report, so no extra email.
  if (type.kind === "booking" || type.kind === "check") return null;
  const first = (lead.name || "").split(" ")[0] || "there";
  if (type.kind === "community") {
    return {
      subject: "We got your application",
      html: wrap(`<p>Hi ${esc(first)},</p>
        <p>Thank you for applying to the Evergreen Community Initiative. We received your application and will review it carefully.</p>
        <p>A member of our team will be in touch by email. If anything changes in the meantime, just reply to this email.</p>
        <p>The Evergreen Digital Team<br><a href="https://www.evergreendigitalco.com" style="color:#24563E">evergreendigitalco.com</a></p>`),
    };
  }
  const what = type.kind === "call" ? "set up your free discovery call" : "set up your free demo";
  return {
    subject: type.kind === "call" ? "We got your message" : "We got your demo request",
    html: wrap(`<p>Hi ${esc(first)},</p>
      <p>Thanks for reaching out to Evergreen Digital. A member of our team will email you within one business day to ${what}.</p>
      <p><strong>Tell us about your business</strong><br>To help us prepare, just reply with:</p>
      <ol>
        <li>Your business name and what you do</li>
        <li>Your website, if you have one. If you don't, where can customers find you online now? (Google, Facebook, Instagram, Yelp, or anywhere else)</li>
        <li>The main thing you want your site to do (more calls, bookings, online sales)</li>
        <li>The best time to reach you</li>
      </ol>
      <p>We look forward to working with you.</p>
      <p>The Evergreen Digital Team<br><a href="https://www.evergreendigitalco.com" style="color:#24563E">evergreendigitalco.com</a></p>`),
  };
}

/** Heads-up to the team inbox. `inGrove` false means Grove did not take it and it must be added by hand. */
export function teamAlert(lead, type, inGrove, repeat = false) {
  const rows = [
    ["Name", lead.name],
    ["Business", lead.businessName],
    ["Email", lead.email],
    ["Phone", lead.phone],
    ["Website or page", lead.website],
    ...Object.entries(lead.attribution || {}),
  ].filter(([, v]) => v);
  return {
    subject: `${!inGrove ? "ACTION: lead not in Grove" : repeat ? "Repeat request in Grove" : "New lead to claim in Grove"}: ${lead.businessName || lead.name || lead.email}`,
    html: wrap(`<p>${esc(type.label)} from the website. ${inGrove ? (repeat ? "They asked again; it is logged on their business in Grove." : "It is waiting in Unclaimed leads on Today in Grove.") : "<strong>Grove did not accept it. Add it to Grove by hand.</strong>"}</p>
      <p>${rows.map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join("<br>")}</p>
      ${lead.message ? `<p style="white-space:pre-wrap">${esc(lead.message)}</p>` : ""}`),
  };
}
