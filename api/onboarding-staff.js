/* /api/onboarding-staff?action=…, the Evergreen team's side.
   Sign-in is a one-time link sent to a team email address. There are no passwords.
   Who may sign in: ONBOARDING_STAFF_EMAILS (comma separated), or anyone with an
   @evergreendigitalco.com inbox when that is not set. Checked again on every request. */

import { clientIp, rateLimited, sendEmail } from "./_lib/support.js";
import { envName, store } from "./_lib/onboarding/backend.js";
import { FROM, Refused, cookie, hash, loginEmail, looksLikeToken, newToken, origin, readJson, requireOwnPage, setCookie } from "./_lib/onboarding/core.js";
import { createClient, deleteClient, health, listClients, newLink, readFile, reopen, resendTeamEmail, setReviewed, turnOffLink, viewClient } from "./_lib/onboarding/clients.js";
import { handle } from "./_lib/onboarding/handle.js";

const COOKIE = "eg_staff", HOURS = 12;

function allowed(email) {
  const list = (process.env.ONBOARDING_STAFF_EMAILS || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  return list.length ? list.includes(email) : /^[a-z0-9._%+-]+@evergreendigitalco\.com$/.test(email);
}
const q = async (text, params) => (await store()).query(text, params);
async function session(purpose, email, minutes) {
  const token = newToken();
  await q(`insert into onboarding_sessions (token_hash, env, purpose, email, expires_at) values ($1,$2,$3,$4,$5)`, [hash(token), envName(), purpose, email, new Date(Date.now() + minutes * 60_000)]);
  return token;
}

export default handle(async (req, res, action) => {
  const url = new URL(req.url, "http://local");
  const post = req.method === "POST";
  if (!post && req.method !== "GET") throw new Refused(405, "method");
  if (post) requireOwnPage(req);

  if (post && action === "login") {
    if (rateLimited("ob-login:" + clientIp(req), 10, 900_000)) throw new Refused(429, "slow", "Too many tries. Wait a few minutes.");
    const email = String((await readJson(req)).email ?? "").trim().toLowerCase().slice(0, 200);
    if (allowed(email)) {
      const [{ n }] = await q(`select count(*)::int as n from onboarding_sessions where purpose = 'login' and email = $1 and created_at > now() - interval '15 minutes'`, [email]);
      if (n < 5) await sendEmail({ to: email, from: FROM(), ...loginEmail({ link: `${origin(req)}/onboarding/staff/#login=${await session("login", email, 15)}` }) });
    }
    return {}; // the same answer for everyone, so it never says who is on the team
  }
  if (post && action === "verify") {
    if (rateLimited("ob-verify:" + clientIp(req), 20, 900_000)) throw new Refused(429, "slow");
    const { token } = await readJson(req);
    const [row] = looksLikeToken(token) ? await q(`delete from onboarding_sessions where token_hash = $1 and purpose = 'login' and env = $2 and expires_at > now() returning email`, [hash(token), envName()]) : [];
    if (!row || !allowed(row.email)) throw new Refused(401, "login", "That sign-in link has expired or was already used.");
    setCookie(res, COOKIE, await session("staff", row.email, HOURS * 60), HOURS * 3600);
    return {};
  }

  const token = cookie(req, COOKIE);
  const [me] = token ? await q(`select email from onboarding_sessions where token_hash = $1 and purpose = 'staff' and env = $2 and expires_at > now()`, [hash(token), envName()]) : [];
  if (!me || !allowed(me.email)) throw new Refused(401, "signin");
  const who = me.email;

  if (!post) {
    if (action === "list") return { me: who, env: envName(), clients: await listClients() };
    if (action === "client") return viewClient(who, url.searchParams.get("id"));
    if (action === "health") return health();
    if (action === "file") {
      const f = await readFile(who, url.searchParams.get("id"));
      const show = url.searchParams.has("view") && /^image\/(jpeg|png|webp|gif)$/.test(f.type);
      res.statusCode = 200;
      res.setHeader("content-type", f.type);
      res.setHeader("content-length", f.bytes.length);
      res.setHeader("cache-control", "private, no-store");
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader("content-security-policy", "default-src 'none'; sandbox");
      res.setHeader("content-disposition", `${show ? "inline" : "attachment"}; filename="${f.name.replace(/[^\w. -]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`);
      res.end(f.bytes);
      return;
    }
    throw new Refused(404, "action");
  }

  const b = await readJson(req);
  switch (action) {
    case "logout": await q(`delete from onboarding_sessions where token_hash = $1`, [hash(token)]); setCookie(res, COOKIE, "", 0); return {};
    case "create": return createClient(who, b, origin(req));
    case "link": return newLink(who, b.id, origin(req));
    case "off": return turnOffLink(who, b.id);
    case "reopen": return reopen(who, b.id);
    case "review": return setReviewed(who, b.id, b.done === true);
    case "notify": return resendTeamEmail(b.id, origin(req));
    case "delete": return deleteClient(who, b.id);
    default: throw new Refused(404, "action");
  }
});
