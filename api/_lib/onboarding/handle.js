/* handle.js, one wrapper for both endpoints: errors become short codes, and nothing private is logged. */
import { send } from "../support.js";
import { NotSetUp, onSite } from "./backend.js";
import { Refused } from "./core.js";

export const handle = (run) => (req, res) => onSite(req, async () => {
  res.setHeader("x-robots-tag", "noindex");
  res.setHeader("referrer-policy", "no-referrer");
  try {
    const action = new URL(req.url, "http://local").searchParams.get("action");
    const out = await run(req, res, action);
    if (!res.writableEnded) send(res, 200, out ?? {});
  } catch (err) {
    if (err instanceof Refused) return send(res, err.status, { error: err.code, message: err.message === err.code ? "" : err.message });
    if (err instanceof NotSetUp) { console.error("[onboarding] not set up:", err.message); return send(res, 503, { error: "setup" }); }
    // Database errors can quote values, so only their type and code are logged.
    console.error("[onboarding] failed", err?.name, err?.code ?? "");
    send(res, 500, { error: "server" });
  }
});
