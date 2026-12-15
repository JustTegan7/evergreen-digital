/* Sends one lead to Grove's POST /api/inbound/leads, HMAC signed, with one retry.
   Shared by api/lead.js (site forms) and api/unlock.js (free website check). */

import { groveHeaders } from "./lead-core.js";

export async function sendToGrove(lead, key) {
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
