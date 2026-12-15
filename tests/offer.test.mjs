// offer.test.mjs, fails if any marketing page drifts from js/offer.js.
// Run: npm test   (Node 20+, no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLANS, PLAN_ORDER, FEATURES, ADDONS, POS, TERMS, RETIRED, featureList } from "../js/offer.js";
import { includesHTML } from "../js/planbuilder.js";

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
  ...ADDONS.map((a) => a.fee),
  ...ADDONS.filter((a) => a.extraPlatformFee).map((a) => a.extraPlatformFee),
  ...ADDONS.filter((a) => a.extraSeatFee).map((a) => a.extraSeatFee),
  POS.reader,
  POS.terminal,
]);
const setups = new Set([...plans.map((p) => p.setup), ...ADDONS.filter((a) => a.setup).map((a) => a.setup)]);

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

test("every plan has features in offer.js", () => {
  for (const k of PLAN_ORDER) assert.ok(FEATURES[k]?.items.length, `${k} has no features`);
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
  for (const f of FEATURES.elite.items) assert.ok(decode(elite).includes(f), `Elite builder missing "${f}"`);
});
