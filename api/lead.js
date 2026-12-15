/* =============================================================================
   POST /api/lead, every lead form on the site posts here (replaces Formspree).
   1. Sends the lead to Grove (POST {GROVE_INBOUND_URL}, HMAC signed), where it
      lands in Unclaimed leads. Retries with the same Idempotency-Key are safe.
   2. Emails the team inbox a heads-up (or an "add by hand" alert if Grove failed).
   3. Emails the visitor a thank-you from hello@. Never blocks the lead.
   JSON in, JSON out. A plain form post (no JavaScript) gets a redirect instead.
   ============================================================================= */

import { rateLimited, clientIp, send, sameOriginOk, sendEmail } from "./_lib/support.js";
import { autoReply, groveHeaders, idemKey, isBot, parseBody, teamAlert, toGroveLead } from "./_lib/lead-core.js";

const THANKS = "/thank-you.html";

async function rawBody(req) {
  if (typeof req.body === "string") return req.body;
  if (req.body && typeof req.body === "object") return JSON.stringify(req.body);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 64_000) break;
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function toGrove(lead, key) {
  const url = process.env.GROVE_INBOUND_URL;
  const secret = process.env.GROVE_INBOUND_SECRET;
  if (!url || !secret) {
    console.error("[lead] GROVE_INBOUND_URL or GROVE_INBOUND_SECRET not set");
    return { ok: false };
  }
  const body = JSON.stringify(lead);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { method: "POST", headers: groveHeaders(secret, body, key), body, signal: AbortSignal.timeout(8000) });
      const out = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, ...out };
      console.error("[lead] Grove said", res.status, out.error);
      if (res.status < 500 && res.status !== 409) return { ok: false };
    } catch (err) {
      console.error("[lead] Grove request failed", err);
    }
  }
  return { ok: false };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  const ct = String(req.headers["content-type"] || "");
  const plain = !/json/i.test(ct);
  const done = (status, body) => {
    if (plain) {
      res.statusCode = 303;
      res.setHeader("location", status < 300 ? THANKS : "/#contact");
      return res.end();
    }
    return send(res, status, body);
  };

  if (!sameOriginOk(req)) return done(403, { error: "Not allowed." });
  if (rateLimited("lead:" + clientIp(req), 6, 10 * 60 * 1000)) {
    return done(429, { error: "Too many requests. Try again in a few minutes." });
  }

  const fields = parseBody(ct, await rawBody(req));
  if (isBot(fields)) return done(200, { ok: true }); // act normal, store nothing

  const { lead, type, error } = toGroveLead(fields);
  if (error) return done(422, { error });

  const key = idemKey(req.headers["idempotency-key"], fields._idem);
  const grove = await toGrove(lead, key);
  const fresh = grove.ok ? !grove.replayed : true;

  const team = process.env.LEAD_NOTIFY_EMAIL || "hello@evergreendigitalco.com";
  const from = process.env.LEAD_FROM_EMAIL || "Evergreen Digital Team <hello@evergreendigitalco.com>";
  const alert = teamAlert(lead, type, grove.ok, Boolean(grove.repeat));
  const reply = autoReply(lead, type);
  const [teamSent] = await Promise.all([
    fresh ? sendEmail({ to: team, replyTo: lead.email, from, ...alert }) : { ok: true },
    fresh ? sendEmail({ to: lead.email, replyTo: team, from, ...reply }) : null,
  ]);

  // The lead is safe if Grove has it or the team got the email.
  if (grove.ok || teamSent?.ok) return done(200, { ok: true });
  return done(502, { error: "We could not send that. Please email hello@evergreendigitalco.com." });
}
