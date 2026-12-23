/* core.js, small server pieces shared by the client and staff onboarding endpoints. */

import { createHash, randomBytes, randomInt } from "node:crypto";
import { esc } from "../support.js";
import { FILE_EXT, STEPS } from "../../../js/onboarding/schema.js";
import { envName } from "./backend.js";

export const DAY = 86_400_000;
export const INVITE_DAYS = 30;
export const MAX_CLIENT_BYTES = 150 * 1024 * 1024;

export const newToken = () => randomBytes(32).toString("base64url");
export const hash = (token) => createHash("sha256").update(String(token)).digest("hex");
export const looksLikeToken = (t) => typeof t === "string" && /^[\w-]{43}$/.test(t);
export const reference = () => "EG-" + Array.from({ length: 8 }, () => "23456789ABCDEFGHJKMNPQRSTVWXYZ"[randomInt(30)]).join("");
export const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(String(v));

export class Refused extends Error {
  constructor(status, code, message = "", extra = {}) { super(message || code); Object.assign(this, { status, code, extra }); }
}

/* ── Requests ── */
const deployed = () => envName() !== "local";

/** Links always point at the live site in production, and at the same preview or local address otherwise. */
export const origin = (req) => (envName() === "production" ? "https://www.evergreendigitalco.com" : `${deployed() ? "https" : "http"}://${req.headers.host}`);

/** Changes must come from our own page: same host, plus a header other sites cannot send without permission. */
export function requireOwnPage(req) {
  let host = "";
  try { host = new URL(req.headers.origin).host; } catch { /* refused below */ }
  if (host !== req.headers.host || req.headers["x-evergreen"] !== "1") throw new Refused(403, "origin");
}

const cookieName = (name) => (deployed() ? "__Host-" : "") + name;
export function cookie(req, name) {
  const pair = String(req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(cookieName(name) + "="));
  const v = pair?.slice(pair.indexOf("=") + 1);
  return looksLikeToken(v) ? v : null;
}
export function setCookie(res, name, value, seconds) {
  res.setHeader("set-cookie", `${cookieName(name)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${deployed() ? "; Secure" : ""}`);
}

export async function readBody(req, max) {
  if (Buffer.isBuffer(req.body)) { if (req.body.length > max) throw new Refused(413, "size"); return req.body; }
  if (typeof req.body === "string") return Buffer.from(req.body);
  if (req.body && typeof req.body === "object") return Buffer.from(JSON.stringify(req.body));
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > max) throw new Refused(413, "size"); chunks.push(c); }
  return Buffer.concat(chunks);
}
export async function readJson(req) {
  const raw = await readBody(req, 1_500_000);
  if (raw.length > 1_500_000) throw new Refused(413, "size");
  try {
    const v = JSON.parse(raw.toString("utf8") || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch { /* refused below */ }
  throw new Refused(400, "json");
}

/* ── Files ── */
const FIELDS = new Map(STEPS.flatMap((s) => s.groups.flatMap((g) => g.fields)).filter((f) => f.type === "files").map((f) => [f.category, f]));
export const fileField = (category) => FIELDS.get(category);

export const safeName = (raw) => {
  let s = "";
  try { s = decodeURIComponent(String(raw ?? "")); } catch { /* unnamed */ }
  // Control characters, path separators and invisible direction marks never belong in a name.
  s = s.normalize("NFC").replace(/[\u0000-\u001f\u007f\\/\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  const dot = s.lastIndexOf(".");
  return dot > 0 ? s.slice(0, dot).slice(0, 150) + s.slice(dot).slice(0, 12) : s.slice(0, 160);
};

const starts = (b, hex, at = 0) => b.subarray(at, at + hex.length / 2).toString("hex") === hex;

/** The real type, judged by the contents. Null when the contents don't match the file's extension. */
export function sniff(bytes, name) {
  const ext = name.toLowerCase().split(".").pop();
  const type = FILE_EXT.all[ext];
  const has = (s) => bytes.includes(s, 0, "latin1");
  const ok = {
    jpg: () => starts(bytes, "ffd8ff"), png: () => starts(bytes, "89504e470d0a1a0a"),
    gif: () => /^GIF8[79]a/.test(bytes.subarray(0, 6).toString("latin1")),
    webp: () => starts(bytes, "52494646") && bytes.subarray(8, 12).toString("latin1") === "WEBP",
    heic: () => /^ftyp(heic|heix|hevc|heim|heis|mif1|msf1)/.test(bytes.subarray(4, 12).toString("latin1")),
    pdf: () => bytes.subarray(0, 1024).includes("%PDF-"),
    docx: () => office("word/"), xlsx: () => office("xl/"), pptx: () => office("ppt/"),
    txt: () => plain(), csv: () => plain(),
  };
  ok.jpeg = ok.jpg;
  const office = (dir) => starts(bytes, "504b0304") && has("[Content_Types].xml") && has(dir) && !has("vbaProject.bin");
  const plain = () => !bytes.includes(0) && !/^\s*(<!doctype|<html|<script|<svg|<\?xml|#!|MZ)/i.test(bytes.subarray(0, 300).toString("latin1").replace(/^\u00ef\u00bb\u00bf/, ""));
  return type && Object.hasOwn(ok, ext) && ok[ext]() ? type : null;
}

/* ── Emails. Neither one carries answers, files or a client link. ── */
const wrap = (inner) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#171C19;font-size:15px;line-height:1.6">${inner}</div>`;
const oneLine = (s) => String(s).replace(/\s+/g, " ").slice(0, 120);
const test = () => (envName() === "production" ? "" : "[TEST] ");

export const teamEmail = ({ business, reference: ref, files, followUps, link }) => ({
  subject: `${test()}Onboarding submitted: ${oneLine(business)}`,
  html: wrap(`<p><strong>${esc(business)}</strong> finished their onboarding form.</p>
    <p>Reference: ${esc(ref)}<br>Files: ${files}<br>Things to follow up on: ${followUps}</p>
    <p><a href="${esc(link)}" style="color:#24563E;font-weight:bold">Open the submission</a></p>
    <p>You'll be asked to sign in with your Evergreen email.</p>`),
});

export const clientEmail = ({ first, reference: ref }) => ({
  subject: `${test()}We received your onboarding information`,
  html: wrap(`<p>Hi ${esc(first)},</p>
    <p>Thank you. We've received your information and your files. Your Evergreen project contact will review the details and be in touch if anything is missing.</p>
    <p>Once your agreement and onboarding are ready, we'll send your welcome packet.</p>
    <p>Your reference is <strong>${esc(ref)}</strong>. If you need to change something, just reply to this email.</p>
    <p>The Evergreen Digital Team</p>`),
});

export const loginEmail = ({ link }) => ({
  subject: `${test()}Your Evergreen onboarding sign-in link`,
  html: wrap(`<p><a href="${esc(link)}" style="color:#24563E;font-weight:bold">Sign in to client onboarding</a></p>
    <p>This link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.</p>`),
});
export const TEAM = () => process.env.ONBOARDING_NOTIFY_EMAIL || process.env.LEAD_NOTIFY_EMAIL || "hello@evergreendigitalco.com";
export const FROM = () => process.env.LEAD_FROM_EMAIL || "Evergreen Digital Team <hello@evergreendigitalco.com>";
