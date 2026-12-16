// offer.test.mjs, fails if any marketing page drifts from js/offer.js.
// Run: npm test   (Node 20+, no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLANS, PLAN_ORDER, FEATURE_ROWS, ADDONS, POS, TERMS, RETIRED, featureList, addedFeatures, installments, buyoutPrice } from "../js/offer.js";
import { includesHTML, estimate } from "../js/planbuilder.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Pages that sell the three main plans. /starter/ (separate $30 offer),
// /demos/ and /pitch/ (fictional or prospect sites) and /credit/ are excluded.
const SKIP = new Set(["demos", "pitch", "starter", "credit", "node_modules", ".git", "tests", "scripts", "docs"]);
function htmlFiles(dir = ROOT, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) htmlFiles(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}
const pages = htmlFiles().map((p) => ({ rel: path.relative(ROOT, p), text: fs.readFileSync(p, "utf8") }));
const lineOf = (text, i) => text.slice(0, i).split("\n").length;
const num = (s) => Number(s.replace(/,/g, ""));

const plans = Object.values(PLANS);
const monthly = new Set([
  ...plans.map((p) => p.fee),
  ...ADDONS.filter((a) => a.fee != null).map((a) => a.fee),
  POS.basic,
  POS.smart,
  // Setup installments (MSA section 3), e.g. Growth $125/mo over 12 months
  ...plans.flatMap((p) => [3, 6, 12].map((n) => Math.round(installments(p.setup, n).each))),
]);
// Add-ons have no setup fees in the MSA, so only plan setup fees may appear.
const setups = new Set(plans.map((p) => p.setup));

test("there are pages to check", () => {
  assert.ok(pages.length >= 10, `only found ${pages.length} pages`);
});

test("every monthly price shown matches offer.js", () => {
  const bad = [];
  const re = /\$([\d,]+)(?:\s*<\/[a-z]+>\s*<span[^>]*>)?\s*\/\s*mo\b/g;
  for (const { rel, text } of pages)
    for (const m of text.matchAll(re)) {
      // Upper end of a budget range ("$150 to $349 / mo") is not a price.
      if (/ to $/.test(text.slice(Math.max(0, m.index - 4), m.index))) continue;
      if (!monthly.has(num(m[1]))) bad.push(`${rel}:${lineOf(text, m.index)} $${m[1]}/mo`);
    }
  assert.deepEqual(bad, []);
});

test("every setup fee shown matches offer.js", () => {
  const bad = [];
  const re = /\$([\d,]+)\s+(?:one-time\s+)?setup/g;
  for (const { rel, text } of pages)
    for (const m of text.matchAll(re)) if (!setups.has(num(m[1]))) bad.push(`${rel}:${lineOf(text, m.index)} $${m[1]} setup`);
  assert.deepEqual(bad, []);
});

test("plan cards show the right price for each plan", () => {
  const bad = [];
  for (const { rel, text } of pages) {
    // Homepage cards (pkg-card) and niche page cards (gs-plan)
    const re = /(?:pkg-card__name|gs-plan__name)[^>]*>\s*([A-Za-z]+)[\s\S]{0,600}?\$([\d,]+)[\s\S]{0,400}?\+\s*\$([\d,]+)/g;
    for (const m of text.matchAll(re)) {
      const plan = plans.find((p) => p.name === m[1]);
      if (!plan) continue;
      if (num(m[2]) !== plan.fee || num(m[3]) !== plan.setup)
        bad.push(`${rel}:${lineOf(text, m.index)} ${plan.name} shows $${m[2]} + $${m[3]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("no bank-transfer (ACH) discount is offered (not in the MSA)", () => {
  const bad = [];
  for (const { rel, text } of pages)
    for (const m of text.matchAll(/take 2% off|save 2%|\(ACH\)/gi)) bad.push(`${rel}:${lineOf(text, m.index)} "${m[0]}"`);
  assert.deepEqual(bad, []);
});

test("annual prepay amounts are plan fee x " + TERMS.prepayMonthsPaid, () => {
  const bad = [];
  for (const { rel, text } of pages)
    for (const p of plans)
      for (const m of text.matchAll(new RegExp(`\\(${p.name} \\$([\\d,]+)|, ${p.name} \\$([\\d,]+)`, "g"))) {
        const v = num(m[1] ?? m[2]);
        if (v !== p.fee * TERMS.prepayMonthsPaid) bad.push(`${rel}:${lineOf(text, m.index)} ${p.name} prepay $${v}`);
      }
  assert.deepEqual(bad, []);
});

// "0" is allowed for the free tools (cost calculator, text generator).
test("JSON-LD offer prices are real plan fees", () => {
  const bad = [];
  for (const { rel, text } of pages)
    for (const m of text.matchAll(/"price":\s*"(\d+)"/g))
      if (m[1] !== "0" && !plans.some((p) => p.fee === Number(m[1]))) bad.push(`${rel}:${lineOf(text, m.index)} price ${m[1]}`);
  assert.deepEqual(bad, []);
});

test("terms say month-to-month on every plan, with an optional term", () => {
  const banned = [/Basic starts with a/i, /Growth and Elite are month-to-month/i, /Month-to-month on Growth and Elite/i, /minimum (contract )?term on (Basic|any plan)/i];
  const bad = [];
  for (const { rel, text } of pages) {
    for (const re of banned) for (const m of text.matchAll(new RegExp(re, "g"))) bad.push(`${rel}:${lineOf(text, m.index)} "${m[0]}"`);
    for (const m of text.matchAll(/3, 6, or 12-month term/g)) {
      const before = text.slice(Math.max(0, m.index - 40), m.index);
      if (!/optional/i.test(before)) bad.push(`${rel}:${lineOf(text, m.index)} term not marked optional`);
    }
  }
  assert.deepEqual(bad, []);
});

test("retired offerings are gone", () => {
  const files = [...pages, ...fs.readdirSync(path.join(ROOT, "js")).filter((f) => f !== "offer.js" && f.endsWith(".js")).map((f) => ({ rel: "js/" + f, text: fs.readFileSync(path.join(ROOT, "js", f), "utf8") }))];
  const bad = [];
  for (const { rel, text } of files)
    for (const word of RETIRED) {
      const i = text.toLowerCase().indexOf(word.toLowerCase());
      if (i >= 0) bad.push(`${rel}:${lineOf(text, i)} ${word}`);
    }
  assert.deepEqual(bad, []);
});

/* ── Plan features: homepage cards and the plan builder ────────────────── */
const decode = (t) => t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]+>/g, "").trim();

test("MSA section 1: plan features", () => {
  const has = (k, label) => featureList(k).concat(addedFeatures(k)).some((f) => f.startsWith(label));
  const full = (k) => FEATURE_ROWS.filter((r) => r[k]).length;
  assert.ok(full("basic") < full("growth") && full("growth") < full("elite"), "each plan includes more than the one below");
  assert.ok(!has("basic", "Google Business Profile setup"), "Basic does not include GBP setup (MSA table)");
  assert.ok(has("growth", "Google Business Profile setup") && !has("growth", "Google Business Profile management"));
  for (const f of ["Google Business Profile management", "Review monitoring", "Review responses", "Review generation", "Priority email and phone support"]) assert.ok(has("elite", f), `Elite missing ${f}`);
  assert.ok(!featureList("elite").some((f) => /\d+ (campaign|post)/i.test(f)), "no Elite quantities until approved");
});

test("MSA section 3: setup installments", () => {
  const want = { basic: [333.33, 166.67, 83.33], growth: [500, 250, 125], elite: [666.67, 333.33, 166.67] };
  for (const [k, each] of Object.entries(want))
    [3, 6, 12].forEach((n, i) => {
      const p = installments(PLANS[k].setup, n);
      assert.equal(p.each, each[i], `${k} ${n} months`);
      assert.equal(Math.round((p.each * (n - 1) + p.last) * 100) / 100, PLANS[k].setup, `${k} ${n} months adds up`);
    });
});

test("MSA section 5: buyout prices", () => {
  assert.deepEqual(PLAN_ORDER.map((k) => [buyoutPrice(k, false), buyoutPrice(k, true)]), [[600, 300], [1800, 900], [4200, 2100]]);
});

test("builder: due at signing is the first setup payment; custom quotes and included add-ons add nothing", () => {
  const pre = estimate({ plan: "growth", prepay: true });
  assert.equal(pre.prepayAmount, 1500);
  assert.equal(pre.firstYear, 1500 + 1500);
  const e = estimate({ plan: "elite", addons: ["rep", "photo", "ads"], split: 3, smartPos: 1 });
  assert.equal(e.dueAtSigning, 666.67);
  assert.equal(e.monthly, 350 + 350 + 30);
  assert.equal(e.quotes, 1);
  assert.ok(!e.lines.some(([n]) => n === "Reputation management"), "included with Elite, not charged");
});

test("homepage plan cards list exactly the features in offer.js", () => {
  const home = pages.find((p) => p.rel === "index.html").text;
  const cards = [...home.matchAll(/<h3 class="pkg-card__name">([^<]+)<\/h3>[\s\S]*?<ul class="pkg-card__features">([\s\S]*?)<\/ul>/g)];
  assert.equal(cards.length, PLAN_ORDER.length, "expected one plan card per plan");
  for (const [, name, ul] of cards) {
    const key = PLAN_ORDER.find((k) => PLANS[k].name === name.trim());
    assert.ok(key, `unknown plan card ${name}`);
    const shown = [...ul.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1]));
    assert.deepEqual(shown, featureList(key), `${name} card features differ from offer.js`);
  }
});

test("plan builder shows the picked plan's features from offer.js", () => {
  for (const k of PLAN_ORDER) {
    const html = includesHTML(k);
    const shown = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1].replace(/<span class="sr-only">[\s\S]*?<\/span>/, "")));
    assert.deepEqual(shown, featureList(k), `builder features for ${k} differ from offer.js`);
  }
  // Elite must show what it adds over Growth
  const elite = includesHTML("elite");
  assert.match(elite, /Everything in Growth/);
  for (const f of addedFeatures("elite")) assert.ok(decode(elite).includes(f), `Elite builder missing "${f}"`);
});

test("homepage FAQ buyout table matches the MSA formula", () => {
  const home = pages.find((p) => p.rel === "index.html").text;
  for (const k of PLAN_ORDER)
    for (const [when, after] of [["before", false], ["after", true]]) {
      const m = home.match(new RegExp(`data-buyout="${k}-${when}">\\$([\\d,]+)<`));
      assert.ok(m, `missing ${k} ${when}`);
      assert.equal(num(m[1]), buyoutPrice(k, after), `${k} ${when}`);
    }
});

test("/starter/ stays unlisted: noindex and not in the sitemap", () => {
  const starter = fs.readFileSync(path.join(ROOT, "starter/index.html"), "utf8");
  assert.match(starter, /<meta name="robots" content="noindex/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8"), /\/starter\//);
});

/* ── Jan 2027 plan: Phase 1 corrections ────────────────────────────────── */

test("retired Lead CRM add-on is gone from offer.js, the builder and the generator", () => {
  assert.ok(!ADDONS.some((a) => /crm/i.test(a.id) || /crm/i.test(a.name)), "CRM add-on still in ADDONS");
  assert.ok(!ADDONS.some((a) => a.fee === 299), "$299 add-on still in ADDONS");
  const gen = fs.readFileSync(path.join(ROOT, "scripts/build-landing-pages.mjs"), "utf8");
  assert.doesNotMatch(gen, /Lead CRM|\$299/);
});

test("monthly prices inside site JS match offer.js", () => {
  const bad = [];
  for (const f of fs.readdirSync(path.join(ROOT, "js")).filter((f) => f.endsWith(".js") && f !== "offer.js")) {
    const text = fs.readFileSync(path.join(ROOT, "js", f), "utf8");
    for (const m of text.matchAll(/\$([\d,]+)\s*\/\s*mo\b/g)) if (!monthly.has(num(m[1]))) bad.push(`js/${f}:${lineOf(text, m.index)} $${m[1]}/mo`);
  }
  assert.deepEqual(bad, []);
});

test("POS: offered on any plan, priced from offer.js, never limited to Growth and Elite", () => {
  assert.deepEqual(POS, { basic: 20, smart: 30 });
  const bad = [];
  for (const { rel, text } of pages)
    for (const m of text.matchAll(/POS[^.<]{0,80}(Growth (and|&amp;|&) Elite only|only on Growth)/gi)) bad.push(`${rel}:${lineOf(text, m.index)} "${m[0]}"`);
  assert.deepEqual(bad, []);
  const home = pages.find((p) => p.rel === "index.html").text;
  assert.match(home, /\$20<span>\/mo per regular POS terminal/);
  assert.match(home, /Smart POS terminals are \$30\/mo each/);
});

test("delivery estimate matches TERMS.launchEstimate (one to two weeks)", () => {
  assert.match(TERMS.launchEstimate, /^one to two weeks after signing, payment/);
  const bad = [];
  for (const { rel, text } of pages)
    for (const m of text.matchAll(/\b(\d|one|two|three)\s*(?:to|–|-)\s*(\d|two|three|four)\s+weeks/gi))
      if (!(/^(1|one)$/i.test(m[1]) && /^(2|two)$/i.test(m[2]))) bad.push(`${rel}:${lineOf(text, m.index)} "${m[0]}"`);
  assert.deepEqual(bad, []);
});

test("software (Grove, Juniper) is never described as included in a plan", () => {
  const bad = [];
  for (const { rel, text } of pages)
    for (const m of text.matchAll(/(Grove|Juniper)[^.<]{0,60}\b(included|includes|free with)\b/gi))
      if (!/not included/i.test(m[0])) bad.push(`${rel}:${lineOf(text, m.index)} "${m[0]}"`);
  assert.deepEqual(bad, []);
});

test("sitemap lists only real, indexable pages", () => {
  const xml = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const bad = [];
  for (const [, loc] of xml.matchAll(/<loc>https:\/\/www\.evergreendigitalco\.com(\/[^<]*)<\/loc>/g)) {
    const rel = loc.endsWith("/") ? loc.slice(1) + "index.html" : loc.slice(1);
    const file = path.join(ROOT, rel || "index.html");
    if (!fs.existsSync(file)) { bad.push(`${loc} missing`); continue; }
    if (/<meta name="robots" content="noindex/.test(fs.readFileSync(file, "utf8"))) bad.push(`${loc} is noindex`);
  }
  assert.deepEqual(bad, []);
});
