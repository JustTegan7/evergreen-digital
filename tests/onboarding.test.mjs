// onboarding.test.mjs, checks the client onboarding questions and rules (js/onboarding).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STEPS, FEATURES } from "../js/onboarding/schema.js";
import { activeFields, cleanAnswers, fileError, hoursErrors, looksSecret, reviewFlags, safeDomain, safeUrl, validate } from "../js/onboarding/validate.js";
import { SAMPLE } from "../js/onboarding/sample.js";

const all = STEPS.flatMap((s) => s.groups.flatMap((g) => g.fields));
const paths = (errs) => errs.map((e) => e.path);
const ids = (answers, ctx, step) => activeFields(answers, ctx, step).map((x) => x.field.id);
const location = { name: "Main", address: "public", street: "1 Main St", city: "Everett", state: "WA", postal: "98201" };

/** The smallest set of answers that may be submitted. */
const complete = (over = {}) => ({
  businessName: "Cedar Games", industry: "game", description: "We sell games.", contactName: "Sam Lee", contactEmail: "sam@example.com", publicPhone: "425 555 0100",
  siteStatus: "no", whyNow: "Customers can't find us.", lookFeel: { unknown: true }, goals: ["customers"], primaryAction: "visit",
  brandStatus: "help", logoPlan: "none", copyPlan: "evergreen", accessModel: ["storefront"], locations: [location],
  offerings: "Games", topOfferings: "Retro", pricing: "none", domainPlan: "unsure", legalPages: ["none"], assetState: "more",
  confirmAccurate: true, confirmRights: true, confirmUse: true, confirmPrivate: true, ...over,
});

test("the schema is sound: eight steps, unique ids, conditions point backwards at real options", () => {
  assert.equal(STEPS.length, 8);
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  const seen = new Map();
  const check = (cond, scope) => {
    if (!cond) return;
    if (cond.any) return cond.any.forEach((c) => check(c, scope));
    if (cond.scope) return assert.ok(FEATURES.some((x) => x.value === cond.scope));
    if (cond.ctx) return;
    const target = scope.get(cond.field);
    assert.ok(target, `${cond.field} must come first`);
    for (const v of cond.in) assert.ok(target.options.some((x) => x.value === v), `${cond.field} has no option ${v}`);
  };
  for (const s of STEPS) for (const g of s.groups) {
    check(g.when, seen);
    for (const field of g.fields) {
      check(field.when, seen); seen.set(field.id, field);
      if (field.fields) { const inner = new Map(); for (const sub of field.fields) { check(sub.when, inner); inner.set(sub.id, sub); } }
    }
  }
  assert.deepEqual(JSON.parse(JSON.stringify(STEPS)), STEPS, "plain data, so the server can load it");
});

test("the smallest complete form passes, with no logo and unknowns flagged", () => {
  assert.deepEqual(validate(complete()), []);
  const flags = reviewFlags(complete());
  assert.ok(flags.some((x) => x.kind === "unknown" && x.field === "lookFeel"));
  assert.ok(flags.some((x) => x.field === "logoPlan"));
  assert.ok(!flags.some((x) => x.field === "files_logo"), "no logo to chase when they don't have one");
  assert.ok(flags.some((x) => x.field === "domainPlan"));
});

test("an empty form reports every required question", () => {
  const p = paths(validate({}));
  for (const id of ["businessName", "contactEmail", "publicPhone", "siteStatus", "lookFeel", "brandStatus", "accessModel", "pricing", "domainPlan", "assetState", "confirmRights"]) assert.ok(p.includes(id), id);
  assert.ok(!p.includes("siteUrl") && !p.includes("locations"));
});

test("an existing website needs likes, dislikes and depth. A first website never sees them", () => {
  const yes = complete({ siteStatus: "yes" });
  assert.deepEqual(paths(validate(yes, {}, "vision")), ["siteUrl", "currentLikes", "currentDislikes", "redesignDepth"]);
  assert.deepEqual(validate({ ...yes, siteUrl: "cedar.com", currentLikes: { unknown: true }, currentDislikes: "Slow", redesignDepth: "full" }), []);
  for (const id of ["currentLikes", "currentDislikes", "mustStay", "redesignDepth", "redirects"]) assert.ok(!ids(complete()).includes(id), id);
  assert.ok(!ids(yes).includes("whyNow"));
});

test("a blank answer is not an answer, and unknown only counts where it is offered", () => {
  assert.ok(paths(validate(complete({ description: "   " }))).includes("description"));
  assert.ok(paths(validate(complete({ businessName: { unknown: true } }))).includes("businessName"));
});

test("a public contact method, or asking for help, is required", () => {
  assert.deepEqual(paths(validate(complete({ publicPhone: "" }))), ["publicPhone"]);
  const help = complete({ publicPhone: "", noPublicContact: true });
  assert.deepEqual(validate(help), []);
  assert.ok(reviewFlags(help).some((x) => x.field === "noPublicContact"));
});

test("hidden answers are dropped, including ones hidden by a hidden parent", () => {
  const out = cleanAnswers(complete({ currentLikes: "old", domainName: "x.com", tradeIns: "yes", features: ["booking"], bookingPlatform: "Square", posSystem: "Clover", hacker: 1 }));
  for (const id of ["currentLikes", "domainName", "posSystem", "hacker"]) assert.ok(!(id in out), id);
  assert.equal(out.tradeIns, "yes");
  assert.equal(out.bookingPlatform, "Square");
  assert.ok(!("tradeIns" in cleanAnswers(complete({ industry: "salon", tradeIns: "yes" }))));
  assert.ok(!("street" in cleanAnswers(complete({ accessModel: ["appointment"], locations: [{ ...location, address: "city" }] })).locations[0]), "a home street address is never kept");
});

test("each industry gets its own questions", () => {
  const see = (industry) => ids({ industry }, {}, "offerings");
  assert.ok(see("game").includes("tradeIns") && see("game").includes("stockDisplay"));
  assert.ok(see("retail").includes("stockDisplay") && !see("retail").includes("tradeIns"));
  assert.ok(see("salon").includes("salonMenu") && !see("salon").includes("stockDisplay"));
  assert.ok(see("trades").includes("license") && see("restaurant").includes("dietary") && see("nonprofit").includes("mission"));
  assert.ok(!see("professional").some((id) => ["tradeIns", "salonMenu", "license", "dietary", "mission"].includes(id)));
});

test("extras show their questions and are flagged for a person, never priced", () => {
  const a = complete({ features: ["store", "contact_form"] });
  assert.ok(ids(a).includes("posSystem"));
  assert.ok(ids(complete(), { scope: ["booking"] }).includes("bookingPlatform"), "agreed features are asked without choosing them");
  assert.deepEqual(reviewFlags(a, [], { scope: ["contact_form"] }).filter((x) => x.kind === "scope").map((x) => x.note), ["Online store: check against the agreed plan"]);
  assert.ok(!("tier" in cleanAnswers({ ...a, tier: "Elite", plan: "Elite" })));
});

test("locations: storefronts need an address, home and online businesses never do", () => {
  const { street, ...noStreet } = location;
  assert.deepEqual(paths(validate(complete({ locations: [noStreet] }))), ["locations.0.street"]);
  assert.deepEqual(validate(complete({ locations: [{ name: "Home studio", address: "city", city: "Mill Creek", state: "WA" }] })), []);
  assert.deepEqual(validate(complete({ accessModel: ["online"], locations: undefined })), []);
  assert.deepEqual(paths(validate(complete({ accessModel: ["travel"] }))), ["serviceAreas"]);
  assert.deepEqual(paths(validate(complete({ locations: [location, {}] }))).slice(0, 2), ["locations.1.name", "locations.1.address"]);
});

test("hours: split shifts, overnight and 24 hours work. Mistakes are explained", () => {
  const day = (...ranges) => ({ mon: { state: "open", ranges } });
  assert.deepEqual(hoursErrors(day({ open: "09:00", close: "12:00" }, { open: "13:00", close: "17:00" })), {});
  assert.deepEqual(hoursErrors(day({ open: "18:00", close: "02:00", overnight: true })), {});
  assert.deepEqual(hoursErrors({ mon: { state: "24h" }, tue: { state: "closed" } }), {});
  assert.match(hoursErrors(day({ open: "18:00", close: "02:00" })).mon, /next day/);
  assert.match(hoursErrors(day({ open: "09:00", close: "13:00" }, { open: "12:00", close: "17:00" })).mon, /overlap/);
  assert.match(hoursErrors(day({ open: "09:00", close: "17:00", overnight: true })).mon, /24 hours/);
  assert.match(hoursErrors(day()).mon, /Add opening/);
  assert.ok(reviewFlags(complete({ locations: [{ ...location, hours: { mon: { state: "unknown" } } }] })).some((x) => x.note.includes("hours not confirmed")));
});

test("web addresses: only plain http(s) sites", () => {
  assert.equal(safeUrl("shop.com"), "https://shop.com/");
  assert.equal(safeUrl("http://shop.com/a?b=1"), "http://shop.com/a?b=1");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "https://u:p@shop.com", "localhost", "http://127.0.0.1/", "not a site", "ftp://shop.com"]) assert.equal(safeUrl(bad), null, bad);
  assert.equal(safeDomain("https://www.Shop.com/"), "shop.com");
  assert.equal(safeDomain("shop"), null);
});

test("passwords, keys and card numbers are refused and never saved", () => {
  for (const s of ["password: hunter2", "my pwd = abc", "The password is fern", "sk_live_abcdefgh1234", "4242 4242 4242 4242"]) assert.ok(looksSecret(s), s);
  for (const s of ["We reset passwords for customers", "UPC 0123456789012", "425-555-0100", "Ask Dana, she knows the password"]) assert.ok(!looksSecret(s), s);
  const a = complete({ registrar: "GoDaddy password: hunter2", domainPlan: "have", domainName: "x.com" });
  assert.deepEqual(paths(validate(a)), ["registrar"]);
  assert.ok(!("registrar" in cleanAnswers(a)));
});

test("bad formats are caught", () => {
  const bad = { contactEmail: "sam@", publicPhone: "call me", inquiryEmails: "a@b.co, nope", launchDate: "2027-02-31" };
  assert.deepEqual(paths(validate(complete(bad))), Object.keys(bad));
  assert.ok(paths(validate(complete({ description: "x".repeat(4001) }))).includes("description"));
  assert.ok(paths(validate(complete({ industry: "spaceship" }))).includes("industry"));
});

test("files: 4 MB limit, safe types only, originals go to a shared folder", () => {
  const any = {}, images = { accept: "images" };
  assert.equal(fileError(any, { name: "Logo.PNG", size: 5, type: "image/png" }), "");
  assert.equal(fileError(any, { name: "list.csv", size: 5, type: "application/vnd.ms-excel" }), "");
  assert.match(fileError(any, { name: "a.png", size: 4 * 1024 * 1024 + 1, type: "image/png" }), /over 4 MB.*folder link/);
  for (const name of ["logo.svg", "logo.ai", "logo.eps"]) assert.match(fileError(any, { name, size: 5 }), /folder link/);
  for (const name of ["a.exe", "a.html", "a.zip", "a.png.js", "noextension", "a.constructor"]) assert.match(fileError(any, { name, size: 5 }), /supported/, name);
  assert.match(fileError(any, { name: "a.png", size: 5, type: "text/html" }), /supported/);
  assert.match(fileError(images, { name: "a.docx", size: 5 }), /supported/);
  assert.match(fileError(any, { name: "a.png", size: 0, type: "image/png" }), /empty/);
});

test("a testimonial without permission is flagged", () => {
  assert.ok(reviewFlags(complete({ testimonials: [{ quote: "Great" }] })).some((x) => x.kind === "permission"));
});

test("cleaning is stable, so saving twice changes nothing", () => {
  const once = cleanAnswers(complete({ domainPlan: "have", domainName: "WWW.X.com", siteStatus: "yes", siteUrl: "x.com" }));
  assert.deepEqual(cleanAnswers(once), once);
});

test("the sample fixture only uses real questions and reserved example addresses", () => {
  const { ctx } = SAMPLE;
  assert.deepEqual(cleanAnswers(ctx.prefill, ctx), ctx.prefill);
  assert.doesNotMatch(JSON.stringify(SAMPLE), /reloved/i);
});

test("the private page has no trackers, inline code or indexing, and no em dashes in its copy", () => {
  for (const page of ["../onboarding/index.html", "../onboarding/staff/index.html"]) {
    const html = fs.readFileSync(new URL(page, import.meta.url), "utf8");
    assert.doesNotMatch(html, /googletagmanager|calendly|gtag|<script(?![^>]*src=)|style="/i);
    assert.match(html, /noindex/); assert.match(html, /no-referrer/);
  }
  for (const file of ["schema", "validate", "app", "sample", "fields", "server-store", "summary", "staff"]) {
    const js = fs.readFileSync(new URL(`../js/onboarding/${file}.js`, import.meta.url), "utf8");
    assert.doesNotMatch(js, /\u2014/, file);
    assert.doesNotMatch(js, /localStorage|sessionStorage|innerHTML|document\.cookie/, file);
  }
  const { headers } = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const rule = Object.fromEntries(headers.at(-1).headers.map((x) => [x.key, x.value]));
  assert.equal(headers.at(-1).source, "/onboarding(.*)");
  assert.equal(rule["Cache-Control"], "no-store"); assert.equal(rule["Referrer-Policy"], "no-referrer");
  assert.match(rule["Content-Security-Policy"], /script-src 'self';/);
  assert.ok(!fs.readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8").includes("/onboarding"));
});
