// onboarding-server.test.mjs, runs the real endpoints over HTTP on real SQL (PGlite), including misuse.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { SCHEMA_VERSION } from "../js/onboarding/schema.js";
import { useBackend } from "../api/_lib/onboarding/backend.js";
import { safeName, sniff } from "../api/_lib/onboarding/core.js";
import { catchEmail, memoryBackend, outbox } from "../scripts/onboarding-dev.mjs";
import client from "../api/onboarding.js";
import staff from "../api/onboarding-staff.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let base, server, db;
before(async () => {
  for (const k of ["VERCEL", "VERCEL_ENV", "ONBOARDING_STAFF_EMAILS", "ONBOARDING_NOTIFY_EMAIL"]) delete process.env[k];
  process.env.LEAD_NOTIFY_EMAIL = "team@example.com";
  catchEmail(); db = memoryBackend(); useBackend(db);
  server = http.createServer((req, res) => (req.url.startsWith("/api/onboarding-staff") ? staff : client)(req, res));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** A pretend browser with its own cookies. */
let ip = 1;
const local = () => base.slice(7);
function browser(host = local()) {
  const jar = {}, cookies = [], from = `10.0.0.${ip++}`;
  const go = (path) => async (action, body, { headers = {}, raw, query = "" } = {}) => {
    const { res, bytes } = await new Promise((done, fail) => {
      const r = http.request(`${base}${path}?action=${action}${query}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { host, origin: `http${host === local() ? "" : "s"}://${host}`, "x-evergreen": "1", "x-real-ip": from, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), ...headers },
      }, async (res) => { const parts = []; for await (const p of res) parts.push(p); done({ res, bytes: Buffer.concat(parts) }); });
      r.on("error", fail); r.end(body === undefined ? undefined : raw ? body : JSON.stringify(body));
    });
    for (const c of res.headers["set-cookie"] ?? []) { cookies.push(c); const [k, v] = c.split(";")[0].split("="); jar[k] = v; }
    let out = {}; try { out = JSON.parse(bytes); } catch { /* a file */ }
    return { status: res.statusCode, headers: new Headers(Object.entries(res.headers).map(([k, v]) => [k, String(v)])), bytes, ...out };
  };
  const c = go("/api/onboarding");
  return { jar, cookies, client: c, staff: go("/api/onboarding-staff"), upload: (category, name, bytes) => c("upload", bytes, { raw: true, headers: { "content-type": "application/octet-stream", "x-file-category": category, "x-file-name": encodeURIComponent(name) } }) };
}
const tokenIn = (link, key) => link.split(`#${key}=`)[1];
async function signIn(email = "tegan@evergreendigitalco.com", host) {
  const b = browser(host);
  await b.staff("login", { email });
  const mail = outbox.findLast((m) => m.to[0] === email);
  assert.equal((await b.staff("verify", { token: tokenIn(mail.html.match(/href="([^"]+)"/)[1], "login") })).status, 200);
  return b;
}
const NEW = { business: "Cedar Games", contactName: "Sam Lee", contactEmail: "Sam@Example.com", website: "cedar.example.com", tier: "Growth", confirmed: true, addOns: "Extra page, Logo", scope: ["contact_form", "nonsense"], hasDemo: true };
async function invited(over) {
  const team = await signIn(), made = await team.staff("create", { ...NEW, ...over }), b = browser();
  const token = tokenIn(made.link, "invite");
  return { team, b, id: made.id, token, form: await b.client("open", { token }) };
}
const answers = {
  businessName: "Cedar Games", industry: "game", description: "We sell games.", contactName: "Sam Lee", contactEmail: "sam@example.com", publicPhone: "425 555 0100",
  siteStatus: "no", whyNow: "PRIVATE-REASON", lookFeel: { unknown: true }, goals: ["customers"], primaryAction: "visit", brandStatus: "help", logoPlan: "none", copyPlan: "evergreen",
  accessModel: ["online"], offerings: "Games", topOfferings: "Retro", pricing: "none", domainPlan: "unsure", legalPages: ["none"], assetState: "more",
  confirmAccurate: true, confirmRights: true, confirmUse: true, confirmPrivate: true,
};
const save = (b, revision, a = answers, more = {}) => b.client("save", { schemaVersion: SCHEMA_VERSION, revision, answers: a, step: "brand", field: "logoPlan", reached: 2, saveId: `s${revision}`, ...more });
const submit = (b, revision, a = answers) => b.client("submit", { schemaVersion: SCHEMA_VERSION, revision, answers: a });

test("the whole path: link, saved progress, upload, submit, emails, team reads it", async () => {
  const { team, b, id, token, form } = await invited();
  assert.equal(form.draft.answers.siteUrl, "https://cedar.example.com/");
  assert.equal(form.ctx.prefill.contactEmail, "sam@example.com");
  assert.deepEqual(form.ctx.scope, ["contact_form"]);
  assert.deepEqual(form.ctx.plan, { status: "confirmed", tier: "Growth", addOns: ["Extra page", "Logo"] });

  assert.equal((await save(b, 0, { businessName: "Cedar Games" })).revision, 1);
  const file = await b.upload("logo", "Logo é.png", PNG);
  assert.equal(file.status, 200);
  assert.equal((await b.client("kind", { id: file.id, kind: "Main" })).status, 200);

  // Another device, same link: everything is where it was left.
  const phone = browser(), again = await phone.client("open", { token });
  assert.deepEqual([again.draft.step, again.draft.field, again.draft.reached, again.draft.revision], ["brand", "logoPlan", 2, 1]);
  assert.deepEqual(again.draft.files.map((f) => [f.name, f.kind, f.size]), [["Logo é.png", "Main", PNG.length]]);

  const before = outbox.length;
  const sent = await submit(phone, 1);
  assert.match(sent.reference, /^EG-[2-9A-Z]{8}$/);
  const mails = outbox.slice(before);
  assert.deepEqual(mails.map((m) => m.to[0]).sort(), ["sam@example.com", "team@example.com"]);
  assert.match(mails.find((m) => m.to[0] === "team@example.com").subject, /Onboarding submitted: Cedar Games/);
  for (const m of mails) assert.doesNotMatch(JSON.stringify(m), new RegExp(`PRIVATE-REASON|425 555|${token}|Logo é`));

  const view = await team.staff("client", undefined, { query: `&id=${id}` });
  assert.equal(view.client.answers.whyNow, "PRIVATE-REASON");
  assert.ok(view.client.notified_at && view.followUps.length > 3);
  assert.ok(!("token_hash" in view.client));
  const got = await team.staff("file", undefined, { query: `&id=${file.id}` });
  assert.deepEqual(got.bytes, PNG);
  assert.match(got.headers.get("content-disposition"), /^attachment/);
  assert.equal(got.headers.get("x-content-type-options"), "nosniff");

  assert.deepEqual((await browser().client("open", { token })).submitted, { reference: sent.reference });
});

test("sending twice makes one submission and one team email", async () => {
  const { b } = await invited();
  await save(b, 0);
  const before = outbox.length;
  const [one, two] = await Promise.all([submit(b, 1), submit(b, 1)]);
  assert.ok(one.reference && one.reference === two.reference);
  assert.equal((await submit(b, 1)).reference, one.reference);
  assert.equal(outbox.length - before, 2);
  assert.equal((await save(b, 2)).error, "submitted");
  assert.equal((await b.upload("logo", "a.png", PNG)).error, "submitted");
});

test("incomplete, invalid or secret answers cannot be submitted, whatever the page says", async () => {
  const { b } = await invited();
  for (const bad of [{ description: "" }, { confirmRights: false }, { contactEmail: "nope" }, { publicPhone: "" }, { siteStatus: "yes" }, { whyNow: "password: hunter2" }]) {
    assert.equal((await submit(b, 0, { ...answers, ...bad })).error, "invalid", JSON.stringify(bad));
  }
  assert.equal((await submit(b, 0, "x")).error, "invalid");
  await save(b, 0, { ...answers, whyNow: "password: hunter2", hacker: "x", tier: "Elite" });
  const { rows } = { rows: await db.query("select answers from onboarding_clients order by updated_at desc limit 1") };
  assert.ok(!("whyNow" in rows[0].answers || "hacker" in rows[0].answers || "tier" in rows[0].answers));
});

test("two windows cannot overwrite each other, and a repeated save is not a conflict", async () => {
  const { b, token } = await invited(), other = browser();
  await other.client("open", { token });
  assert.equal((await save(b, 0)).revision, 1);
  assert.equal((await save(b, 0)).revision, 1, "same save, reply lost");
  const clash = await save(other, 0, { businessName: "Other" }, { saveId: "other" });
  assert.deepEqual([clash.status, clash.error], [409, "conflict"]);
});

test("bad, expired, replaced and turned-off links show nothing", async () => {
  const { team, b, id, token } = await invited();
  for (const t of ["x", "A".repeat(43), token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"), { a: 1 }]) assert.deepEqual((await browser().client("open", { token: t })).active, false);
  assert.equal((await browser().client("open", {})).active, false);

  const fresh = await team.staff("link", { id });
  assert.equal((await save(b, 0)).error, "expired", "the old session ends with the old link");
  assert.equal((await browser().client("open", { token })).active, false);
  const b2 = browser(), t2 = tokenIn(fresh.link, "invite");
  assert.equal((await b2.client("open", { token: t2 })).active, true);
  await db.query("update onboarding_clients set expires_at = now() - interval '1 minute' where id = $1", [id]);
  assert.equal((await save(b2, 0)).error, "expired");
  assert.equal((await browser().client("open", { token: t2 })).active, false);
  const t3 = tokenIn((await team.staff("link", { id })).link, "invite");
  await team.staff("off", { id });
  assert.equal((await browser().client("open", { token: t3 })).active, false);
});

test("one client can never reach another's files, and clients can't use the team's side", async () => {
  const a = await invited(), z = await invited({ business: "Other Shop" });
  const file = await a.b.upload("logo", "a.png", PNG);
  assert.equal((await z.b.client("kind", { id: file.id, kind: "Main" })).status, 404);
  await z.b.client("remove", { id: file.id });
  assert.equal((await a.b.client("open", {})).draft.files.length, 1);
  assert.ok(!(await z.b.client("open", {})).draft.files.length);
  for (const action of ["list", "health", "client", "file"]) assert.equal((await a.b.staff(action, undefined, { query: `&id=${a.id}` })).status, 401, action);
  for (const action of ["create", "link", "delete", "reopen", "review"]) assert.equal((await a.b.staff(action, { id: a.id })).status, 401, action);
  // A client's session cookie is not a team session.
  a.b.jar.eg_staff = a.b.jar.eg_onboarding;
  assert.equal((await a.b.staff("list")).status, 401);
});

test("other websites cannot send requests", async () => {
  const { b } = await invited();
  assert.equal((await b.client("save", {}, { headers: { origin: "https://evil.example" } })).error, "origin");
  assert.equal((await b.client("save", {}, { headers: { "x-evergreen": "" } })).error, "origin");
  assert.equal((await b.client("open")).status, 405);
  assert.equal((await b.staff("login", { email: "x" }, { headers: { origin: "null" } })).error, "origin");
});

test("only the team can sign in, with a link that works once", async () => {
  const b = browser(), before = outbox.length;
  for (const email of ["sam@example.com", "tegan@evergreendigitalco.com.evil.example", "a@b.co,tegan@evergreendigitalco.com", ""]) assert.equal((await b.staff("login", { email })).status, 200);
  assert.equal(outbox.length, before);
  await b.staff("login", { email: " Karl@EvergreenDigitalCo.com " });
  const token = tokenIn(outbox.at(-1).html.match(/href="([^"]+)"/)[1], "login");
  assert.equal((await b.staff("verify", { token })).status, 200);
  assert.equal((await browser().staff("verify", { token })).status, 401);
  assert.equal((await b.staff("list")).status, 200);
  process.env.ONBOARDING_STAFF_EMAILS = "tegan@evergreendigitalco.com";
  assert.equal((await b.staff("list")).status, 401, "taken off the list, signed out at once");
  delete process.env.ONBOARDING_STAFF_EMAILS;
  await b.staff("logout", {});
  assert.equal((await b.staff("list")).status, 401);
});

test("uploads are judged by their contents and limits hold", async () => {
  const { b } = await invited();
  const no = async (cat, name, bytes, re) => { const r = await b.upload(cat, name, bytes); assert.equal(r.status, 422, name); assert.match(r.message, re, name); };
  await no("logo", "logo.png", Buffer.from("<script>alert(1)</script>"), /contents don't match/);
  await no("logo", "page.html", Buffer.from("<html>"), /supported/);
  await no("logo", "logo.svg", Buffer.from("<svg/>"), /folder link/);
  await no("nope", "a.png", PNG, /belongs/);
  await no("logo", "a.png", Buffer.alloc(0), /empty/);
  assert.equal((await b.upload("logo", "big.png", Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024 + 9)]))).status, 413);
  assert.equal(db.files.size, [...db.files.keys()].length);

  const sizes = db.files.size;
  db.fail = true;
  assert.equal((await b.upload("logo", "a.png", PNG)).status, 500);
  db.fail = false;
  assert.equal(db.files.size, sizes);
  assert.equal((await b.client("open", {})).draft.files.length, 0, "a failed upload is never shown as added");

  const ok = await b.upload("logo", "a.png", PNG);
  await b.client("remove", { id: ok.id });
  assert.equal(db.files.size, sizes, "removing deletes the stored file");
  const all = await Promise.all(Array.from({ length: 63 }, (_, i) => b.upload("photos", `${i}.png`, PNG)));
  assert.equal(all.filter((r) => r.status === 200).length, 60);
});

test("a failed email never loses a submission, and the team can resend it", async () => {
  const { team, b, id } = await invited();
  await save(b, 0);
  outbox.down = true;
  assert.ok((await submit(b, 1)).reference);
  assert.equal((await team.staff("client", undefined, { query: `&id=${id}` })).client.notified_at, null);
  assert.equal((await team.staff("notify", { id })).status, 502);
  outbox.down = false;
  assert.equal((await team.staff("notify", { id })).status, 200);
  assert.ok((await team.staff("client", undefined, { query: `&id=${id}` })).client.notified_at);
});

test("review, reopen, resubmit with the same reference, and delete for good", async () => {
  const { team, b, id, token } = await invited();
  await b.upload("logo", "a.png", PNG); await save(b, 0);
  const first = await submit(b, 1);
  await team.staff("review", { id, done: true });
  await team.staff("reopen", { id });
  const again = browser(), form = await again.client("open", { token });
  assert.equal(form.draft.answers.whyNow, "PRIVATE-REASON");
  assert.equal((await submit(again, form.draft.revision)).reference, first.reference);
  assert.equal((await team.staff("client", undefined, { query: `&id=${id}` })).client.reviewed_at, null);
  const stored = [...db.files.keys()].filter((k) => k.includes(id));
  assert.equal(stored.length, 1);
  await team.staff("delete", { id });
  assert.ok(!db.files.has(stored[0]));
  assert.equal((await db.query("select 1 from onboarding_files where client_id = $1", [id])).length, 0);
  assert.equal((await again.client("open", {})).active, false);
});

test("previews and production never share records, with or without Vercel's system variables", async () => {
  const LIVE = "www.evergreendigitalco.com", PREVIEW = "evergreen-digital-git-x-evergreendigital.vercel.app";
  const live = await signIn("tegan@evergreendigitalco.com", LIVE), preview = await signIn("tegan@evergreendigitalco.com", PREVIEW);
  const made = await live.staff("create", NEW), draft = await preview.staff("create", NEW);
  assert.match(made.link, /^https:\/\/www\.evergreendigitalco\.com\/onboarding\/#invite=[\w-]{43}$/);
  assert.ok(draft.link.startsWith(`https://${PREVIEW}/onboarding/#invite=`));
  assert.deepEqual((await live.staff("list")).clients.map((c) => c.id), [made.id]);
  assert.equal((await live.staff("client", undefined, { query: `&id=${draft.id}` })).status, 404);
  assert.equal((await browser(PREVIEW).client("open", { token: tokenIn(made.link, "invite") })).active, false);
  const c = browser(LIVE);
  assert.equal((await c.client("open", { token: tokenIn(made.link, "invite") })).active, true);
  for (const cookie of [...c.cookies, ...live.cookies]) assert.match(cookie, /^__Host-eg_\w+=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/);
  assert.match(outbox.findLast((m) => m.html.includes(LIVE)).subject, /^Your Evergreen/);
  assert.match(outbox.findLast((m) => m.html.includes(PREVIEW)).subject, /^\[TEST\]/);
});

test("raw links and sign-in links are never stored", async () => {
  const { token, b } = await invited();
  const dump = JSON.stringify([await db.query("select * from onboarding_clients"), await db.query("select * from onboarding_sessions"), await db.query("select * from onboarding_log")]);
  assert.ok(!dump.includes(token) && !dump.includes(b.jar.eg_onboarding));
});

test("the real Neon and Vercel Blob libraries are called correctly", async () => {
  // Only the network is pretend: SQL sent over HTTP runs on PGlite, and blob requests hit a small in-memory store.
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(), blobs = new Map(), seen = [], real = globalThis.fetch;
  const raw = new Proxy({}, { get: () => (v) => v });
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url ?? input);
    if (url.hostname.endsWith("neon.tech")) {
      const { query, params } = JSON.parse(init.body);
      try {
        const r = await pg.query(query, params, { rowMode: "array", parsers: raw });
        return Response.json({ command: "", rowCount: r.rows.length, fields: r.fields, rows: r.rows });
      } catch (e) { return Response.json({ message: e.message, code: e.code }, { status: 400 }); }
    }
    if (/vercel-storage\.com$|vercel\.com$/.test(url.hostname)) {
      const headers = new Headers(init.headers), method = init.method ?? "GET";
      seen.push({ method, url: url.href, access: headers.get("x-vercel-blob-access"), auth: headers.get("authorization") });
      if (url.pathname.endsWith("/delete")) { for (const u of JSON.parse(init.body).urls) blobs.delete(u.split(".com/").at(-1)); return Response.json(null); }
      if (method === "PUT") {
        const path = url.searchParams.get("pathname") ?? url.pathname.slice(1);
        blobs.set(path, Buffer.from(await new Response(init.body).arrayBuffer()));
        return Response.json({ url: `https://store1.private.blob.vercel-storage.com/${path}`, downloadUrl: "", pathname: path, contentType: "image/png", contentDisposition: "attachment", etag: "x" });
      }
      const hit = blobs.get(decodeURIComponent(url.pathname.slice(1)));
      return hit ? new Response(hit, { headers: { "content-type": "image/png", "content-length": String(hit.length), "last-modified": new Date().toUTCString() } }) : new Response("", { status: 404 });
    }
    return real(input, init);
  };
  process.env.DATABASE_URL = "postgresql://u:p@ep-test-1.us-east-2.aws.neon.tech/db";
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_store1_secret";
  useBackend(null);
  try {
    const { team, b, id } = await invited();
    assert.equal((await save(b, 0)).revision, 1);
    const file = await b.upload("logo", "a.png", PNG);
    assert.equal(file.status, 200, JSON.stringify([file, seen]));
    assert.ok((await submit(b, 1)).reference);
    const view = await team.staff("client", undefined, { query: `&id=${id}` });
    assert.equal(view.client.answers.whyNow, "PRIVATE-REASON");
    assert.equal(view.files[0].size, PNG.length);
    assert.equal(view.client.link_works, true);
    assert.deepEqual((await team.staff("file", undefined, { query: `&id=${file.id}` })).bytes, PNG);
    const h = await team.staff("health");
    assert.ok(h.database && h.files, JSON.stringify([h, seen]));
    await team.staff("delete", { id });
    assert.equal(blobs.size, 0, JSON.stringify([...blobs.keys()]));
    assert.ok(seen.filter((s) => s.method === "PUT").every((s) => s.access === "private"));
    assert.ok(seen.every((s) => s.auth?.startsWith("Bearer ")));
  } finally { globalThis.fetch = real; delete process.env.DATABASE_URL; delete process.env.BLOB_READ_WRITE_TOKEN; useBackend(db); }
});

test("before the database is connected, clients see a retry message, not an error dump", async () => {
  useBackend(null);
  const r = await browser().client("open", { token: "A".repeat(43) });
  assert.deepEqual([r.status, r.error], [503, "setup"]);
  useBackend(db);
});

test("setup check reports each connection", async () => {
  const team = await signIn();
  assert.deepEqual((({ database, files, email, notify }) => ({ database, files, email, notify }))(await team.staff("health")), { database: true, files: true, email: true, notify: "team@example.com" });
  db.fail = true;
  assert.equal((await team.staff("health")).files, false);
  db.fail = false;
});

test("file names and contents", () => {
  assert.equal(safeName(encodeURIComponent("../../a\u202egnp.exe\n.png")), "....agnp.exe.png");
  assert.equal(safeName("%E0%A4%A"), "");
  const zip = (dir, extra = "") => Buffer.from(`PK\x03\x04 [Content_Types].xml ${dir} ${extra}`, "latin1");
  assert.ok(sniff(zip("word/"), "a.docx") && sniff(zip("xl/"), "a.xlsx") && sniff(Buffer.from("%PDF-1.7"), "a.pdf") && sniff(Buffer.from("sku,name\n1,Zelda"), "a.csv"));
  assert.ok(!sniff(zip("xl/"), "a.docx") && !sniff(zip("word/", "vbaProject.bin"), "a.docx") && !sniff(Buffer.from("<html>"), "a.txt") && !sniff(Buffer.from([0, 1]), "a.csv"));
});

test("nothing in onboarding refers to Grove or Juniper", async () => {
  const fs = await import("node:fs");
  const list = ["api/onboarding.js", "api/onboarding-staff.js", "onboarding/index.html", "onboarding/staff/index.html", ...fs.readdirSync("api/_lib/onboarding").map((f) => "api/_lib/onboarding/" + f), ...fs.readdirSync("js/onboarding").map((f) => "js/onboarding/" + f)];
  for (const f of list) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /grove|juniper/i, f);
});
