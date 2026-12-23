/* validate.js, pure rules for the onboarding answers. No DOM, no network.
   The browser uses these for quick feedback. The server must run the same rules
   again on every save and submit, and never trust what the browser says. */

import { DAYS, DAY_STATES, FEATURES, FILE_EXT, FILE_MAX_BYTES, MAX, STEPS } from "./schema.js";

const has = (v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== "" && v !== false);
export const isUnknown = (v) => !!v && typeof v === "object" && v.unknown === true;
const toArray = (v) => (Array.isArray(v) ? v : has(v) ? [v] : []);

/* ── Showing and hiding ── */
export function visible(cond, answers, ctx = {}) {
  if (!cond) return true;
  if (cond.any) return cond.any.some((c) => visible(c, answers, ctx));
  if (cond.scope) return toArray(ctx.scope).includes(cond.scope);
  if (cond.ctx) return !!ctx[cond.ctx];
  return toArray(answers[cond.field]).some((v) => cond.in.includes(v));
}

export const stepById = (id) => STEPS.find((s) => s.id === id);

/** Every field that applies right now, in order. A field hidden by its parent hides its dependents too. */
export function activeFields(answers, ctx, stepId) {
  const kept = {};
  const out = [];
  for (const step of STEPS) for (const group of step.groups) {
    const open = visible(group.when, kept, ctx);
    for (const field of group.fields) {
      if (!open || !visible(field.when, kept, ctx)) continue;
      if (field.type !== "files") kept[field.id] = answers[field.id];
      if (!stepId || step.id === stepId) out.push({ step, group, field });
    }
  }
  return out;
}

/* ── Formats ── */
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>".]+(\.[^\s@,;<>".]+)+$/;
const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Accepts "shop.com" or a full http(s) address. Returns a safe address, or null. */
export function safeUrl(raw) {
  const s = String(raw ?? "").trim();
  if (!s || /\s/.test(s)) return null;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z0-9.-]+\.[a-z]{2,}:\d/i.test(s) ? s : "https://" + s;
  try {
    const u = new URL(full);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || !HOST.test(u.hostname)) return null;
    return u.href;
  } catch { return null; }
}

export function safeDomain(raw) {
  const s = String(raw ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
  return HOST.test(s) ? s : null;
}

const luhn = (digits) => [...digits].reverse().reduce((sum, d, i) => {
  const n = i % 2 ? d * 2 : +d;
  return sum + (n > 9 ? n - 9 : n);
}, 0) % 10 === 0;

/** Spots passwords, keys and card numbers so they are never saved. */
export function looksSecret(value) {
  const s = String(value ?? "");
  if (/\b(password|passcode|passwd|pwd|api[ _-]?key|secret[ _-]?key|(mfa|2fa|auth|verification|recovery)[ _-]?codes?)\b\s*(is\b|[:=])\s*\S/i.test(s)) return true;
  if (/\b(sk|rk)_(live|test)_\w{8,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(s)) return true;
  return (s.match(/(?<![\d-])[3-6]\d{3}(?:[ -]?\d){11,12}(?![\d-])/g) ?? []).some((m) => luhn(m.replace(/\D/g, "")));
}
const SECRET = "Please remove the password, code or card number. We'll set up access with you separately.";

const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);

/** Problems in a weekly schedule, keyed by day. Blank days are fine. */
export function hoursErrors(hours) {
  const errors = {};
  for (const [day, name] of DAYS) {
    const d = hours?.[day];
    if (d?.state !== "open") continue;
    const ranges = Array.isArray(d.ranges) ? d.ranges : [];
    if (!ranges.length || ranges.some((r) => !TIME.test(r?.open ?? "") || !TIME.test(r?.close ?? ""))) { errors[day] = `Add opening and closing times for ${name}.`; continue; }
    if (ranges.some((r) => !r.overnight && mins(r.close) <= mins(r.open))) { errors[day] = `${name} closes before it opens. If you close after midnight, turn on "Closes the next day".`; continue; }
    if (ranges.some((r) => r.overnight && mins(r.close) >= mins(r.open))) { errors[day] = `${name} would be open more than 24 hours. Check the times, or choose "Open 24 hours".`; continue; }
    const spans = ranges.map((r) => [mins(r.open), mins(r.close) + (r.overnight ? 1440 : 0)]).sort((a, b) => a[0] - b[0]);
    if (spans.some((s, i) => i && s[0] < spans[i - 1][1])) errors[day] = `${name} has times that overlap.`;
  }
  return errors;
}

/** One field's format problem, or "". Does not check whether it is required. */
export function formatError(field, value) {
  if (!has(value) || isUnknown(value)) return "";
  switch (field.type) {
    case "check": return "";
    case "single": return field.options.some((x) => x.value === value) ? "" : "Choose one of the options.";
    case "multi": return toArray(value).every((v) => field.options.some((x) => x.value === v)) ? "" : "Choose from the options.";
    case "hours": return Object.values(hoursErrors(value))[0] ?? "";
    case "list": return Array.isArray(value) && value.length <= MAX.list ? "" : `Add up to ${MAX.list}.`;
  }
  const s = String(value).trim();
  const max = field.max ?? (field.type === "textarea" ? MAX.textarea : field.type === "url" ? 2000 : MAX.text);
  if (s.length > max) return `Please keep this under ${max.toLocaleString("en-US")} characters.`;
  if (looksSecret(s)) return SECRET;
  if (field.type === "email" && !EMAIL.test(s)) return "Enter an email like name@business.com.";
  if (field.type === "emails" && !s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).every((x) => EMAIL.test(x))) return "Check these emails. Separate them with commas.";
  if (field.type === "tel" && (!/^[\d\s().+\-x#ext]+$/i.test(s) || s.replace(/\D/g, "").length < 7)) return "Enter a phone number with area code.";
  if (field.type === "url" && !safeUrl(s)) return "Enter a web address like yourbusiness.com.";
  if (field.type === "domain" && !safeDomain(s)) return "Enter a domain like yourbusiness.com.";
  if (field.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s)) return "Enter a valid date.";
  return "";
}

const REQUIRED = { single: "Choose one.", multi: "Choose at least one.", check: "Please confirm this to continue.", list: "Add at least one." };

export function fieldError(field, value) {
  const blank = isUnknown(value) ? !field.unsure : typeof value === "string" ? !value.trim() : !has(value);
  if (blank) return field.req ? REQUIRED[field.type] ?? "Please fill this in." : "";
  return formatError(field, value);
}

const HAS_CONTACT = ["publicPhone", "publicEmail", "publicContactPage"];

/** All problems, in form order: [{ step, path, label, message }]. Paths look like "locations.0.city". */
export function validate(answers, ctx = {}, stepId) {
  const errors = [];
  for (const { step, field } of activeFields(answers, ctx, stepId)) {
    if (field.type === "files") continue;
    const add = (path, label, message) => errors.push({ step: step.id, path, label, message });
    const value = answers[field.id];
    const message = fieldError(field, value);
    if (message) add(field.id, field.label, message);
    if (field.type === "list" && Array.isArray(value)) value.forEach((row, i) => {
      for (const sub of field.fields) {
        if (!visible(sub.when, row ?? {}, ctx)) continue;
        const m = fieldError(sub, row?.[sub.id]);
        if (m) add(`${field.id}.${i}.${sub.id}`, `${field.itemName[0].toUpperCase() + field.itemName.slice(1)} ${i + 1}: ${sub.label}`, m);
      }
    });
    if (field.id === "noPublicContact" && !value && !HAS_CONTACT.some((id) => has(answers[id]))) {
      add("publicPhone", "Public contact", "Add a public phone, email or contact page, or tick the box to ask for help.");
    }
  }
  return errors;
}

/* ── Cleaning: known fields only, visible fields only, right shapes, nothing secret ── */
function cleanValue(field, v, ctx, drop) {
  if (!has(v)) return undefined;
  if (isUnknown(v)) return field.unsure ? { unknown: true } : undefined;
  if (field.type === "check") return v === true ? true : undefined;
  if (field.type === "list") {
    if (!Array.isArray(v)) return undefined;
    const rows = v.slice(0, MAX.list).map((row) => {
      const clean = {};
      const src = row && typeof row === "object" ? row : {};
      for (const sub of field.fields) {
        if (!visible(sub.when, clean, ctx)) continue;
        const c = cleanValue(sub, src[sub.id], ctx, drop);
        if (c !== undefined) clean[sub.id] = c;
      }
      return clean;
    });
    return rows.length ? rows : undefined;
  }
  if (field.type === "hours") {
    const out = {};
    if (typeof v !== "object") return undefined;
    for (const [day] of DAYS) {
      const d = v[day];
      if (!d?.state || !DAY_STATES.some((s) => s.value === d.state)) continue;
      out[day] = { state: d.state };
      if (d.state === "open") out[day].ranges = toArray(d.ranges).slice(0, 4).map((r) => ({
        open: TIME.test(r?.open ?? "") ? r.open : "", close: TIME.test(r?.close ?? "") ? r.close : "", ...(r?.overnight === true && { overnight: true }),
      }));
    }
    return Object.keys(out).length ? out : undefined;
  }
  if (field.type === "multi") {
    const picked = field.options.filter((x) => toArray(v).includes(x.value));
    const alone = picked.find((x) => x.alone);
    return picked.length ? (alone ? [alone.value] : picked.map((x) => x.value)) : undefined;
  }
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s) return undefined;
  if (formatError(field, s)) { if (drop) return undefined; return s; }
  if (field.type === "url") return safeUrl(s);
  if (field.type === "domain") return safeDomain(s);
  return s;
}

/** What may be saved. A draft leaves out anything badly formatted. Final answers have already passed validate(). */
export function cleanAnswers(answers, ctx = {}) {
  const out = {};
  for (const step of STEPS) for (const group of step.groups) {
    if (!visible(group.when, out, ctx)) continue;
    for (const field of group.fields) {
      if (field.type === "files" || !visible(field.when, out, ctx)) continue;
      const c = cleanValue(field, answers?.[field.id], ctx, true);
      if (c !== undefined) out[field.id] = c;
    }
  }
  return out;
}

/** True when a typed answer is badly formatted, so a draft save leaves it out. */
export function hasUnsavable(answers, ctx = {}) {
  const bad = (field, v) => typeof v === "string" && !!v.trim() && !!formatError(field, v);
  return activeFields(answers, ctx).some(({ field }) => (field.type === "list" && Array.isArray(answers[field.id])
    ? answers[field.id].some((row) => field.fields.some((sub) => visible(sub.when, row ?? {}, ctx) && bad(sub, row?.[sub.id])))
    : bad(field, answers[field.id])));
}

/* ── Follow-ups for the Evergreen team ── */
/** Things a person should look at: unknowns, help requests, extras outside the plan and missing files. */
export function reviewFlags(answers, fileList = [], ctx = {}) {
  const flags = [];
  const add = (kind, id, note) => flags.push({ kind, field: id, note });
  const count = (category) => fileList.filter((x) => x.category === category).length;
  for (const { field } of activeFields(answers, ctx)) {
    const v = answers[field.id];
    if (isUnknown(v)) add("unknown", field.id, field.label);
    else if (field.type === "check" && v && field.flag) add("help", field.id, field.label);
    else if (field.options) for (const x of field.options) if (x.flag && toArray(v).includes(x.value)) add("help", field.id, `${field.short ?? field.label} ${x.label}`);
    if (field.type === "list" && Array.isArray(v)) v.forEach((row, i) => {
      if (Object.values(row?.hours ?? {}).some((d) => d.state === "unknown")) add("unknown", `${field.id}.${i}.hours`, `${row.name || "Location " + (i + 1)}: hours not confirmed`);
      if (field.id === "locations" && !Object.keys(row?.hours ?? {}).length) add("missing", `${field.id}.${i}.hours`, `${row.name || "Location " + (i + 1)}: no hours given`);
      if (field.id === "testimonials" && !row?.permission) add("permission", `${field.id}.${i}`, `Testimonial ${i + 1}: permission to publish not confirmed`);
    });
  }
  for (const v of toArray(answers.features)) {
    if (Array.isArray(ctx.scope) && !ctx.scope.includes(v)) add("scope", "features", `${FEATURES.find((x) => x.value === v)?.label}: check against the agreed plan`);
  }
  if (!count("logo") && answers.logoPlan !== "none" && !answers.originalsLink) add("missing", "files_logo", "No logo file yet");
  if (!count("photos") && !answers.originalsLink && !answers.sharedFolder) add("missing", "files_photos", "No photos yet");
  return flags;
}

/* ── Files ── */
const extOf = (name) => (String(name).includes(".") ? String(name).toLowerCase().split(".").pop() : "");
const VECTOR = ["ai", "eps", "svg", "psd", "indd", "tif", "tiff"];

/** "" when a file is fine, otherwise a message that says what to do instead. */
export function fileError(field, { name, size, type }) {
  const ext = extOf(name);
  const allowed = FILE_EXT[field.accept ?? "all"];
  if (VECTOR.includes(ext)) return "We'd love this original. Please share it with a private folder link instead, so nothing is lost.";
  if (!Object.hasOwn(allowed, ext) || (type && type !== allowed[ext] && !(ext === "csv" && /^(application\/vnd\.ms-excel|text\/plain)$/.test(type)) && !(ext === "heic" && type === "image/heif"))) {
    return `This file type isn't supported here. Use ${field.accept === "images" ? "JPG, PNG, WebP, GIF, HEIC or PDF" : "an image, PDF, Word, Excel, PowerPoint, CSV or text file"}.`;
  }
  if (!size) return "This file is empty.";
  if (size > FILE_MAX_BYTES) return "This file is over 4 MB. Please share the original with a private folder link instead.";
  return "";
}
