/* clients.js, every read and write of onboarding records. Each query is limited to the current
   environment, and client calls are limited to the one record their session belongs to. */

import { randomUUID } from "node:crypto";
import { fileError, cleanAnswers, reviewFlags, validate } from "../../../js/onboarding/validate.js";
import { FEATURES, MAX, SCHEMA_VERSION, STEPS } from "../../../js/onboarding/schema.js";
import { sendEmail } from "../support.js";
import { envName, store } from "./backend.js";
import { DAY, FROM, INVITE_DAYS, MAX_CLIENT_BYTES, Refused, TEAM, clientEmail, fileField, hash, isId, looksLikeToken, newToken, reference, safeName, sniff, teamEmail } from "./core.js";

const q = async (text, params) => (await store()).query(text, params);
const log = (clientId, who, action) => q(`insert into onboarding_log (env, client_id, who, action) values ($1,$2,$3,$4)`, [envName(), clientId, who, action]);
const json = JSON.stringify;
const FILE_COLS = `id, category, kind, name, type, size`;

/* ── The client's side ── */
export const CLIENT_SESSION = 24 * 3600;

/** Swaps an invite for a session token. Null when the link is unknown, expired or turned off. */
export async function startSession(inviteToken) {
  if (!looksLikeToken(inviteToken)) return null;
  const [c] = await q(`select id from onboarding_clients where token_hash = $1 and env = $2 and expires_at > now()`, [hash(inviteToken), envName()]);
  if (!c) return null;
  const token = newToken();
  await q(`insert into onboarding_sessions (token_hash, env, purpose, client_id, expires_at) values ($1,$2,'client',$3,$4)`, [hash(token), envName(), c.id, new Date(Date.now() + CLIENT_SESSION * 1000)]);
  await q(`delete from onboarding_sessions where expires_at < now() - interval '1 day'`);
  return token;
}

/** The record this session may touch, or null. Turning off or replacing the link ends its sessions too. */
export async function sessionClient(token) {
  if (!token) return null;
  const [c] = await q(`select c.* from onboarding_sessions s join onboarding_clients c on c.id = s.client_id
    where s.token_hash = $1 and s.purpose = 'client' and s.env = $2 and s.expires_at > now() and c.token_hash is not null and c.expires_at > now()`, [hash(token), envName()]);
  return c ?? null;
}

const filesOf = (clientId) => q(`select ${FILE_COLS} from onboarding_files where client_id = $1 and ready order by created_at, id`, [clientId]);

export async function openForm(c) {
  if (c.status === "submitted") return { active: true, submitted: { reference: c.reference } };
  return {
    active: true, ctx: c.ctx,
    draft: { answers: c.answers, files: await filesOf(c.id), step: c.step, field: c.field, reached: c.reached, revision: c.revision },
  };
}

const position = (b) => {
  const step = STEPS.some((s) => s.id === b.step) ? b.step : null;
  return [step, typeof b.field === "string" ? b.field.slice(0, 80) : null, Math.min(Math.max(Math.trunc(+b.reached) || 0, 0), STEPS.length - 1)];
};
const saveId = (b) => (typeof b.saveId === "string" ? b.saveId.slice(0, 64) : null);

export async function saveDraft(c, sessionToken, b) {
  const answers = cleanAnswers(b.answers, c.ctx);
  const [row] = await q(`update onboarding_clients set answers = $3::jsonb, step = $4, field = $5, reached = $6, schema_version = $7, last_save = $8,
      revision = revision + 1, status = 'started', updated_at = now()
    where id = $1 and revision = $2 and status <> 'submitted' returning revision`,
  [c.id, Math.trunc(+b.revision) || 0, json(answers), ...position(b), SCHEMA_VERSION, saveId(b)]);
  if (row) {
    await q(`update onboarding_sessions set expires_at = $2 where token_hash = $1`, [hash(sessionToken), new Date(Date.now() + CLIENT_SESSION * 1000)]);
    return { revision: row.revision };
  }
  const [now] = await q(`select status, revision, last_save from onboarding_clients where id = $1`, [c.id]);
  if (now?.status === "submitted") throw new Refused(409, "submitted");
  // The same save arriving twice (its first reply was lost) already worked.
  if (now?.last_save && now.last_save === saveId(b)) return { revision: now.revision };
  throw new Refused(409, "conflict");
}

export async function addFile(c, { category, rawName, bytes }) {
  if (c.status === "submitted") throw new Refused(409, "submitted");
  const field = fileField(category);
  if (!field) throw new Refused(422, "file", "Choose where this file belongs.");
  const name = safeName(rawName);
  const problem = fileError(field, { name, size: bytes.length });
  if (problem) throw new Refused(422, "file", problem);
  const type = sniff(bytes, name);
  if (!type) throw new Refused(422, "file", "This file's contents don't match its type. Try saving or exporting it again.");

  const b = await store();
  const id = randomUUID();
  const path = `onboarding/${envName()}/${c.id}/${id}`;
  // Reserve a place first, so two uploads at once can't slip past the limits.
  const [slot] = await q(`insert into onboarding_files (id, client_id, category, name, type, size, path)
    select $1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::int, $7::text
    from (select count(*) as n, coalesce(sum(size), 0) as total from onboarding_files where client_id = $2::uuid and (ready or created_at > now() - interval '10 minutes')) used
    where used.n < $8::int and used.total + $6::int <= $9::bigint returning id`,
  [id, c.id, category, name, type, bytes.length, path, MAX.files, MAX_CLIENT_BYTES]);
  if (!slot) throw new Refused(422, "file", "You've reached the upload limit. Please share the rest with a private folder link.");
  try {
    await b.putFile(path, bytes, type);
    const [done] = await q(`update onboarding_files f set ready = true from onboarding_clients c where f.id = $1 and c.id = f.client_id and c.status <> 'submitted' returning f.id`, [id]);
    if (!done) throw new Refused(409, "submitted");
  } catch (err) {
    await b.deleteFiles([path]).catch(() => {});
    await q(`delete from onboarding_files where id = $1`, [id]).catch(() => {});
    throw err;
  }
  return { id };
}

export async function setFileKind(c, b) {
  if (c.status === "submitted") throw new Refused(409, "submitted");
  const [f] = isId(b.id) ? await q(`select category from onboarding_files where id = $1 and client_id = $2`, [b.id, c.id]) : [];
  if (!f || (b.kind !== "" && !fileField(f.category)?.kinds?.includes(b.kind))) throw new Refused(404, "file");
  await q(`update onboarding_files set kind = $3 where id = $1 and client_id = $2`, [b.id, c.id, b.kind]);
  return {};
}

export async function removeFile(c, b) {
  if (c.status === "submitted") throw new Refused(409, "submitted");
  const [f] = isId(b.id) ? await q(`select path from onboarding_files where id = $1 and client_id = $2`, [b.id, c.id]) : [];
  if (!f) return {}; // already gone
  await (await store()).deleteFiles([f.path]);
  await q(`delete from onboarding_files where id = $1 and client_id = $2`, [b.id, c.id]);
  return {};
}

export async function submitForm(c, b, link) {
  if (c.status === "submitted") return { reference: c.reference };
  if (b.schemaVersion !== SCHEMA_VERSION) throw new Refused(409, "conflict");
  const raw = b.answers && typeof b.answers === "object" ? b.answers : {};
  const answers = cleanAnswers(raw, c.ctx);
  const errors = [...validate(raw, c.ctx), ...validate(answers, c.ctx)];
  if (errors.length) throw new Refused(422, "invalid");
  const [row] = await q(`update onboarding_clients set answers = $3::jsonb, schema_version = $4, status = 'submitted', reference = coalesce(reference, $5),
      submitted_at = now(), notified_at = null, reviewed_at = null, reviewed_by = null, revision = revision + 1, updated_at = now()
    where id = $1 and revision = $2 and status <> 'submitted' returning *`,
  [c.id, Math.trunc(+b.revision) || 0, json(answers), SCHEMA_VERSION, reference()]);
  if (!row) {
    const [now] = await q(`select status, reference from onboarding_clients where id = $1`, [c.id]);
    if (now?.status === "submitted") return { reference: now.reference }; // a double click or a retry
    throw new Refused(409, "conflict");
  }
  await log(c.id, "client", "submitted");
  // The answers are safe from here on. A failed email never turns into a failed submission.
  await Promise.all([
    notifyTeam(row, link).catch(() => console.error("[onboarding] team email failed", c.id)),
    sendEmail({ to: answers.contactEmail, from: FROM(), replyTo: TEAM(), ...clientEmail({ first: answers.contactName.split(/\s+/)[0], reference: row.reference }) }).catch(() => {}),
  ]);
  return { reference: row.reference };
}

export async function notifyTeam(row, link) {
  const files = await filesOf(row.id);
  const sent = await sendEmail({ to: TEAM().split(/\s*,\s*/), from: FROM(), ...teamEmail({ business: row.business, reference: row.reference, files: files.length, followUps: reviewFlags(row.answers, files, row.ctx).length, link: `${link}/onboarding/staff/#client=${row.id}` }) });
  if (sent.ok) await q(`update onboarding_clients set notified_at = now() where id = $1`, [row.id]);
  return sent.ok;
}

/* ── The team's side. Callers have already checked who is signed in. ── */
const TIERS = ["Starter", "Basic", "Growth", "Elite"];
const line = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

async function record(id) {
  const [c] = isId(id) ? await q(`select * from onboarding_clients where id = $1 and env = $2`, [id, envName()]) : [];
  if (!c) throw new Refused(404, "client", "That client was not found.");
  return c;
}
const linkFor = (site, token) => `${site}/onboarding/#invite=${token}`;

export async function createClient(who, b, site) {
  const business = line(b.business), contactName = line(b.contactName);
  const prefill = cleanAnswers({ businessName: business, contactName, contactEmail: line(b.contactEmail).toLowerCase(), ...(b.website && { siteStatus: "yes", siteUrl: line(b.website, 2000) }) });
  if (!business || !contactName || !prefill.contactEmail) throw new Refused(422, "form", "Enter the business name, contact name and a valid email.");
  if (b.website && !prefill.siteUrl) throw new Refused(422, "form", "Enter a website like yourbusiness.com, or leave it blank.");
  const ctx = {
    business, hasDemo: b.hasDemo === true, prefill,
    scope: FEATURES.map((f) => f.value).filter((v) => [].concat(b.scope ?? []).includes(v)),
    plan: TIERS.includes(b.tier) ? { status: b.confirmed === true ? "confirmed" : "proposed", tier: b.tier, addOns: line(b.addOns, 400).split(",").map((s) => s.trim()).filter(Boolean) } : null,
    projectContact: { name: "the Evergreen team", email: "hello@evergreendigitalco.com" },
  };
  const id = randomUUID(), token = newToken();
  await q(`insert into onboarding_clients (id, env, business, contact_name, contact_email, ctx, answers, token_hash, expires_at, created_by) values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10)`,
    [id, envName(), business, contactName, prefill.contactEmail, json(ctx), json(prefill), hash(token), new Date(Date.now() + INVITE_DAYS * DAY), who]);
  await log(id, who, "created link");
  return { id, link: linkFor(site, token) };
}

export const listClients = () => q(`select c.id, c.business, c.contact_name, c.status, c.reached, c.reference, c.created_at, c.updated_at, c.submitted_at, c.reviewed_at, c.notified_at, c.expires_at,
    (c.token_hash is not null and c.expires_at > now()) as link_works, (select count(*)::int from onboarding_files f where f.client_id = c.id and f.ready) as files
  from onboarding_clients c where c.env = $1 order by c.submitted_at desc nulls last, c.updated_at desc limit 500`, [envName()]);

export async function viewClient(who, id) {
  const { token_hash: tokenHash, last_save: _, ...c } = await record(id);
  const files = await filesOf(id);
  await log(id, who, "viewed");
  return { client: { ...c, link_works: !!tokenHash && c.expires_at > new Date() }, files, followUps: reviewFlags(c.answers, files, c.ctx) };
}

/** Replaces the link. The old one, and anyone using it, stops working at once. */
export async function newLink(who, id, site) {
  await record(id);
  const token = newToken();
  await q(`delete from onboarding_sessions where client_id = $1`, [id]);
  await q(`update onboarding_clients set token_hash = $2, expires_at = $3 where id = $1`, [id, hash(token), new Date(Date.now() + INVITE_DAYS * DAY)]);
  await log(id, who, "replaced link");
  return { link: linkFor(site, token) };
}
export async function turnOffLink(who, id) {
  await record(id);
  await q(`update onboarding_clients set token_hash = null where id = $1`, [id]);
  await q(`delete from onboarding_sessions where client_id = $1`, [id]);
  await log(id, who, "turned off link");
  return {};
}
export async function reopen(who, id) {
  await record(id);
  await q(`update onboarding_clients set status = 'started', reviewed_at = null, reviewed_by = null, updated_at = now() where id = $1 and status = 'submitted'`, [id]);
  await log(id, who, "reopened");
  return {};
}
export async function setReviewed(who, id, done) {
  const c = await record(id);
  if (c.status !== "submitted") throw new Refused(409, "client", "This form hasn't been submitted yet.");
  await q(`update onboarding_clients set reviewed_at = $2, reviewed_by = $3 where id = $1`, [id, done ? new Date() : null, done ? who : null]);
  await log(id, who, done ? "marked reviewed" : "marked not reviewed");
  return {};
}
export async function resendTeamEmail(id, site) {
  const c = await record(id);
  if (c.status !== "submitted" || !(await notifyTeam(c, site))) throw new Refused(502, "email", "The email didn't send. Check the email settings in Vercel.");
  return {};
}
/** Removes the answers, the files and the link for good. */
export async function deleteClient(who, id) {
  await record(id);
  await q(`update onboarding_clients set token_hash = null where id = $1`, [id]);
  await (await store()).deleteFiles((await q(`select path from onboarding_files where client_id = $1`, [id])).map((f) => f.path));
  await q(`delete from onboarding_clients where id = $1`, [id]);
  await log(id, who, "deleted");
  return {};
}
export async function readFile(who, id) {
  const [f] = isId(id) ? await q(`select f.* from onboarding_files f join onboarding_clients c on c.id = f.client_id where f.id = $1 and c.env = $2 and f.ready`, [id, envName()]) : [];
  const bytes = f && (await (await store()).getFile(f.path));
  if (!bytes) throw new Refused(404, "file", "That file was not found.");
  await log(f.client_id, who, "opened file");
  return { ...f, bytes };
}

/** Tries each connection for real, so a missing setting shows up before a client finds it. */
export async function health() {
  const out = { database: false, files: false, email: !!process.env.RESEND_API_KEY, notify: TEAM() };
  try { await q(`select 1 as ok`); out.database = true; } catch { /* reported as false */ }
  const path = `onboarding/${envName()}/check/${randomUUID()}`;
  try {
    const b = await store();
    await b.putFile(path, Buffer.from("ok"), "text/plain");
    out.files = String(await b.getFile(path)) === "ok";
    await b.deleteFiles([path]);
  } catch { /* reported as false */ }
  return out;
}
