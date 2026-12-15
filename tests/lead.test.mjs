// lead.test.mjs, checks api/_lib/lead-core.js (form -> Grove payload, signing, emails).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import { autoReply, groveHeaders, idemKey, isBot, parseBody, teamAlert, toGroveLead } from "../api/_lib/lead-core.js";

test("demo modal maps to Grove fields with attribution", () => {
  const { lead, type } = toGroveLead({
    name: "Sam Lee", email: "Sam@Shop.com ", current_site_or_page: "facebook.com/samshop", business: "Sam's Shop",
    form_placement: "demo_modal", _gotcha: "",
    attribution: { utm_source: "google", gclid: "abc", landing_page: "https://www.evergreendigitalco.com/?gclid=abc", form_placement: "demo_modal" },
  });
  assert.equal(type.kind, "demo");
  assert.deepEqual(lead, {
    businessName: "Sam's Shop", name: "Sam Lee", email: "sam@shop.com", website: "facebook.com/samshop",
    message: "Free demo request.",
    attribution: { utm_source: "google", gclid: "abc", landing_page: "https://www.evergreendigitalco.com/?gclid=abc", form_placement: "demo_modal" },
  });
});

test("contact form joins first and last name and keeps the interest and message", () => {
  const { lead } = toGroveLead({ first_name: "Jo", last_name: "Smith", email: "jo@x.co", business: "JS Auto", interest: "Growth Plan", message: "Need SEO", form_placement: "contact_section" });
  assert.equal(lead.name, "Jo Smith");
  assert.match(lead.message, /Discovery call request\.\nInterest: Growth Plan\n\nNeed SEO/);
});

test("community application keeps every extra field, including checkboxes", () => {
  const { lead, type } = toGroveLead({ organization: "Food Bank", contact_name: "Ana", email: "ana@fb.org", mission: "Feed people", desired_features: ["Online donations", "Volunteer signup"], form_placement: "community_application", form_type: "community-application", campaign: "community-2026" });
  assert.equal(type.kind, "community");
  assert.equal(lead.niche, "Nonprofit");
  assert.equal(lead.businessName, "Food Bank");
  assert.match(lead.message, /Desired features: Online donations, Volunteer signup/);
  assert.doesNotMatch(lead.message, /community-2026|Form type/);
});

test("rejects a bad email and spots the honeypot", () => {
  assert.ok(toGroveLead({ email: "nope" }).error);
  assert.equal(isBot({ _gotcha: "x" }), true);
  assert.equal(isBot({ _gotcha: "" }), false);
});

test("plain form posts parse, repeated keys become arrays", () => {
  assert.deepEqual(parseBody("application/x-www-form-urlencoded", "email=a%40b.co&f=1&f=2"), { email: "a@b.co", f: ["1", "2"] });
  assert.deepEqual(parseBody("application/json", "{bad"), {});
});

test("signature matches what Grove verifies", () => {
  const body = JSON.stringify({ email: "a@b.co" });
  const h = groveHeaders("s3cret", body, "key-12345678", 1_800_000_000_000);
  assert.equal(h["x-grove-timestamp"], "1800000000");
  assert.equal(h["x-grove-signature"], "sha256=" + createHmac("sha256", "s3cret").update(`1800000000.${body}`).digest("hex"));
  assert.equal(h["idempotency-key"], "key-12345678");
  assert.match(idemKey("bad key!", ""), /^[0-9a-f-]{36}$/, "falls back to a uuid");
  assert.equal(idemKey("", "form-key-123"), "form-key-123");
});

test("auto-reply is signed by the team, has the business questions, no em dashes", () => {
  const { lead, type } = toGroveLead({ name: "Sam Lee", email: "s@x.co", form_placement: "demo_modal" });
  const r = autoReply(lead, type);
  assert.equal(r.subject, "We got your demo request");
  assert.match(r.html, /Hi Sam,/);
  assert.match(r.html, /The Evergreen Digital Team/);
  assert.match(r.html, /where can customers find you online now/);
  assert.doesNotMatch(r.html + teamAlert(lead, type, true).html, /—/);
  assert.match(teamAlert(lead, type, false).subject, /^ACTION/);
});

test("no page still posts to Formspree", () => {
  for (const f of ["index.html", "community/index.html", "vercel.json", "js/campaign-config.js"]) {
    assert.doesNotMatch(fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"), /formspree/i, f);
  }
});

test("Calendly booking and website check leads map to Grove with no extra auto-reply", () => {
  const b = toGroveLead({ name: "Al", email: "al@x.co", business: "Al's", interest: "Growth", budget: "$150", form_placement: "booking_modal" });
  assert.equal(b.type.kind, "booking");
  assert.match(b.lead.message, /Discovery call booking[\s\S]*Interest: Growth[\s\S]*Budget: \$150/);
  assert.equal(autoReply(b.lead, b.type), null);
  const c = toGroveLead({ email: "c@x.co", website: "https://c.com", score: "62/100 (C)", biggest_problems: "Slow, no SSL", attribution: { form_placement: "website_check", gclid: "g1" } });
  assert.equal(c.type.kind, "check");
  assert.equal(c.lead.attribution.gclid, "g1");
  assert.match(c.lead.message, /Score: 62\/100[\s\S]*Biggest problems: Slow, no SSL/);
  assert.equal(autoReply(c.lead, c.type), null);
});
