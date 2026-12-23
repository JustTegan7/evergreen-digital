/* POST /api/onboarding?action=…, the client's side of the onboarding form.
   The browser holds an HttpOnly session cookie. The record it may touch always comes from that
   session, never from anything the page sends. */

import { clientIp, rateLimited } from "./_lib/support.js";
import { FILE_MAX_BYTES } from "../js/onboarding/schema.js";
import { Refused, cookie, origin, readBody, readJson, requireOwnPage, setCookie } from "./_lib/onboarding/core.js";
import { CLIENT_SESSION, addFile, openForm, removeFile, saveDraft, sessionClient, setFileKind, startSession, submitForm } from "./_lib/onboarding/clients.js";
import { handle } from "./_lib/onboarding/handle.js";

const COOKIE = "eg_onboarding";

export default handle(async (req, res, action) => {
  if (req.method !== "POST") throw new Refused(405, "method");
  requireOwnPage(req);
  const ip = clientIp(req);

  if (action === "open") {
    if (rateLimited("ob-open:" + ip, 40, 600_000)) throw new Refused(429, "slow");
    const { token } = await readJson(req);
    let session = cookie(req, COOKIE);
    if (token) {
      session = await startSession(token);
      setCookie(res, COOKIE, session ?? "", session ? CLIENT_SESSION : 0);
    }
    const c = await sessionClient(session);
    return c ? openForm(c) : { active: false };
  }

  const session = cookie(req, COOKIE);
  const c = await sessionClient(session);
  if (!c) throw new Refused(401, "expired");
  if (rateLimited("ob:" + c.id, 600, 600_000)) throw new Refused(429, "slow");

  switch (action) {
    case "save": {
      const out = await saveDraft(c, session, await readJson(req));
      setCookie(res, COOKIE, session, CLIENT_SESSION);
      return out;
    }
    case "upload": return addFile(c, { category: req.headers["x-file-category"], rawName: req.headers["x-file-name"], bytes: await readBody(req, FILE_MAX_BYTES + 1) });
    case "kind": return setFileKind(c, await readJson(req));
    case "remove": return removeFile(c, await readJson(req));
    case "submit": return submitForm(c, await readJson(req), origin(req));
    default: throw new Refused(404, "action");
  }
});
