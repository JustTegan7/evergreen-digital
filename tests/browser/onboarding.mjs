/* Walks the sample onboarding in a real browser, with the live security headers applied.
   Not part of npm test, since the site itself has no dependencies.
   Usage: npm i --no-save playwright && npx playwright install chromium && npm run test:browser
   Set SHOTS=folder to save screenshots. */
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const PORT = 3111, BASE = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const server = spawn("node", ["scripts/dev-server.mjs"], { env: { ...process.env, PORT }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 700));
const rule = JSON.parse(fs.readFileSync("vercel.json", "utf8")).headers.find((x) => x.source === "/onboarding(.*)");
const headers = Object.fromEntries(rule.headers.map((x) => [x.key.toLowerCase(), x.value]));
const browser = await chromium.launch();
const problems = [], outside = [];

async function open(hash, viewport = { width: 1280, height: 900 }, touch = false) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("blob:")) outside.push(r.url()); });
  await page.route("**/onboarding/", async (route) => { const res = await route.fetch(); await route.fulfill({ response: res, headers: { ...res.headers(), ...headers } }); });
  await page.goto(`${BASE}/onboarding/${hash}`);
  await page.waitForSelector("h1");
  return { page, context };
}
const h1 = (p) => p.locator("h1").innerText();
const field = (p, path) => p.locator(`[data-path="${path}"]`);
const fill = (p, path, v) => field(p, path).locator("input:not([type=checkbox]),textarea").first().fill(v);
const pick = (p, path, label) => field(p, path).locator(".choice", { hasText: label }).first().click();
const next = (p) => p.getByRole("button", { name: "Continue" }).click();
const noSideScroll = async (p, where) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("main *")].every((e) => e.closest(".sr-only") || !e.offsetParent || e.getBoundingClientRect().right <= innerWidth + 1)), `side scroll on ${where}`);
const shot = (p, name, fullPage = true) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const step = (name) => console.log("ok  " + name);

try {
  for (const hash of ["", "#invite=abc123", "#nope"]) {
    const { page, context } = await open(hash);
    assert.equal(await h1(page), "This link isn't active");
    assert.ok(!page.url().includes("invite"), "token must leave the address");
    assert.ok(!(await page.innerText("body")).includes("Pinecone"));
    if (!hash) await shot(page, "inactive", false);
    await context.close();
  }
  step("no invite, or any invite today, shows a neutral screen and clears the address");

  const { page: p, context } = await open("#sample");
  await shot(p, "welcome", false);
  await p.getByRole("button", { name: "Get started" }).click();
  assert.equal(await field(p, "businessName").locator("input").inputValue(), "Pinecone Games");
  await next(p);
  assert.match(await p.locator(".problems").innerText(), /things to fix/);
  assert.ok(await p.locator(".problems").evaluate((e) => e === document.activeElement));
  await shot(p, "step1-errors");
  await p.locator(".problems button").first().click();
  assert.equal(await p.evaluate(() => document.activeElement.closest("[data-path]").dataset.path), "description");
  await fill(p, "description", "Retro games & <b>cards</b> in Everett.");
  assert.match(await p.locator(".problems").innerText(), /One thing to fix/);
  await fill(p, "publicPhone", "425 555 0100");
  assert.ok(await p.locator(".problems").isHidden(), "the list clears as answers are fixed");
  await p.waitForFunction(() => document.querySelector(".status").textContent === "Saved");
  step("required answers block Continue, link to the question, and saving is confirmed");

  await context.setOffline(true);
  await fill(p, "tagline", "Play it again");
  await p.waitForFunction(() => /Not saved/.test(document.querySelector(".status").textContent));
  await context.setOffline(false);
  await p.waitForFunction(() => document.querySelector(".status").textContent === "Saved", null, { timeout: 8000 });
  await fill(p, "contactRole", "password: hunter2");
  await p.waitForFunction(() => /except/.test(document.querySelector(".status").textContent));
  await fill(p, "contactRole", "Owner");
  step("going offline is reported and recovers, and secrets are held back");

  await p.getByRole("button", { name: "Save & exit" }).click();
  await p.getByRole("button", { name: "Keep going" }).waitFor();
  assert.match(await h1(p), /progress is saved/);
  await p.getByRole("button", { name: "Keep going" }).click();
  assert.equal(await p.evaluate(() => document.activeElement.closest("[data-path]").dataset.path), "contactRole");
  assert.equal(await field(p, "tagline").locator("input").inputValue(), "Play it again");
  await next(p);
  step("save and exit returns to the same question with answers intact");

  assert.equal(await h1(p), "Website vision");
  assert.ok(await field(p, "currentLikes").isVisible());
  await pick(p, "siteStatus", "No");
  assert.ok(await field(p, "currentLikes").isHidden() && await field(p, "whyNow").isVisible());
  await pick(p, "siteStatus", "Yes");
  await fill(p, "currentLikes", "The logo");
  await field(p, "currentDislikes").locator(".unsure").click();
  await pick(p, "redesignDepth", "refresh it");
  await field(p, "lookFeel").locator(".unsure").click();
  await pick(p, "goals", "Bring in new"); await pick(p, "goals", "Not sure");
  assert.equal(await field(p, "goals").locator(":checked").count(), 1, "Not sure replaces other picks");
  await pick(p, "goals", "Build trust");
  assert.equal(await field(p, "goals").locator(":checked").count(), 1);
  await pick(p, "primaryAction", "Visit in person");
  await pick(p, "features", "Online store");
  await shot(p, "step2");
  await next(p);
  step("website questions follow the answer, and Not sure works");

  assert.equal(await h1(p), "Brand and artwork");
  const order = await p.locator("[data-path]").evaluateAll((els) => els.map((e) => e.dataset.path));
  assert.deepEqual(order.slice(0, 2), ["brandStatus", "files_logo"]);
  await pick(p, "brandStatus", "Partly"); await pick(p, "logoPlan", "exactly");
  await field(p, "files_logo").locator("input[type=file]").setInputFiles([
    { name: "logo.png", mimeType: "image/png", buffer: png },
    { name: "a-very-long-file-name-that-never-seems-to-end-from-the-designer-final-final-v7-transparent.png", mimeType: "image/png", buffer: png },
    { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") },
    { name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(4 * 1024 * 1024 + 1) },
  ]);
  await p.waitForFunction(() => document.querySelectorAll(".file[data-status=done]").length === 2);
  assert.equal(await p.locator(".file[data-status=rejected]").count(), 2);
  await field(p, "files_photos").locator(".drop").evaluate((zone) => {
    const dt = new DataTransfer(); dt.items.add(new File(["x"], "shop.jpg", { type: "image/jpeg" }));
    zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await context.setOffline(true);
  await p.waitForSelector(".file[data-status=failed]");
  await context.setOffline(false);
  await p.getByRole("button", { name: "Try shop.jpg again" }).click();
  await p.waitForFunction(() => document.querySelectorAll(".file[data-status=done]").length === 3);
  await p.getByLabel("What is logo.png?").selectOption("Transparent");
  await pick(p, "copyPlan", "A mix");
  await shot(p, "step3");
  await next(p);
  step("logo upload is second on the page. Pick, drop, reject, fail and retry all work");

  await pick(p, "accessModel", "They visit us");
  await fill(p, "locations.0.name", "Main shop");
  assert.ok(await field(p, "locations.0.street").isHidden());
  await pick(p, "locations.0.address", "full address");
  await fill(p, "locations.0.street", "1 Main St"); await fill(p, "locations.0.city", "Everett"); await fill(p, "locations.0.state", "WA"); await fill(p, "locations.0.postal", "98201");
  await p.getByLabel("Monday hours").selectOption("open");
  await p.getByRole("button", { name: "Add another shift on Monday" }).click();
  await p.getByLabel("Monday closes", { exact: true }).fill("12:00");
  await p.getByLabel("Monday opens, shift 2").fill("18:00"); await p.getByLabel("Monday closes, shift 2").fill("01:00");
  await p.getByRole("button", { name: "Add another location" }).click();
  await next(p);
  assert.match(await p.locator(".problems").innerText(), /Location 1: Weekly hours[\s\S]*Location 2: Location name/);
  await p.getByRole("button", { name: "Remove location 2" }).click();
  await p.getByRole("button", { name: "Undo" }).click();
  await p.getByRole("button", { name: "Remove location 2" }).click();
  await p.locator(".range").nth(1).locator("input[type=checkbox]").check();
  await p.getByRole("button", { name: "Copy Monday" }).click();
  assert.equal(await p.getByLabel("Friday closes, shift 2").inputValue(), "01:00");
  await shot(p, "step4");
  await next(p);
  step("locations, split and overnight hours, copy, remove and undo");

  assert.ok(await field(p, "tradeIns").isVisible() && await field(p, "salonMenu").isHidden());
  await fill(p, "offerings", "Games, cards"); await field(p, "topOfferings").locator(".unsure").click(); await pick(p, "pricing", "No prices");
  await shot(p, "step5"); await next(p);
  assert.ok(await field(p, "posSystem").isVisible() && await field(p, "formFields").isVisible() && await field(p, "bookingPlatform").isHidden());
  await pick(p, "domainPlan", "Yes, I own one"); await fill(p, "domainName", "pinecone.example.com"); await pick(p, "legalPages", "None yet");
  await shot(p, "step6"); await next(p);
  assert.match(await p.locator(".summary").innerText(), /Logo\s+2 files/);
  await pick(p, "assetState", "everything"); await shot(p, "step7"); await next(p);
  step("industry, scope and feature questions, and the file summary");

  const review = await p.locator("main").innerText();
  for (const s of ["Retro games & <b>cards</b> in Everett.", "6 PM to 1 AM the next day", "logo.png", "transparent", "Please recommend a direction"]) assert.ok(review.includes(s), `${s} missing from:\n${review}`);
  await shot(p, "step8");
  await p.getByRole("button", { name: "Send to Evergreen" }).click();
  assert.match(await p.locator(".problems").innerText(), /4 things to fix/);
  for (const c of ["confirmAccurate", "confirmRights", "confirmUse", "confirmPrivate"]) await field(p, c).locator("input").check();
  await p.waitForFunction(() => document.querySelector(".status").textContent === "Saved");
  await context.setOffline(true);
  await p.getByRole("button", { name: "Send to Evergreen" }).click();
  await p.waitForFunction(() => /didn't send/.test(document.querySelector(".problems").textContent));
  await context.setOffline(false);
  await p.getByRole("button", { name: "Edit business details" }).click();
  assert.equal(await field(p, "tagline").locator("input").inputValue(), "Play it again");
  await p.goBack(); assert.equal(await h1(p), "Review and send");
  await p.getByRole("button", { name: "Send to Evergreen" }).dblclick();
  await p.waitForSelector(".receipt");
  assert.equal(await h1(p), "Thank you, Alex.");
  assert.match(await p.locator("main").innerText(), /SAMPLE-0001/);
  await shot(p, "receipt", false);
  await context.close();
  step("review, failed send keeps answers, browser Back works, receipt only after success");

  for (const width of [320, 390, 820]) {
    const { page: m, context: c } = await open("#sample-blank", { width, height: 780 }, true);
    assert.match(await m.innerText("main"), /proposed plan/i);
    await noSideScroll(m, `welcome ${width}`);
    await m.getByRole("button", { name: "Get started" }).click();
    await m.locator("details.group > summary").first().click();
    if (width === 390) await shot(m, "phone-step1", false);
    await m.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    if (width === 390) await shot(m, "phone-menu", false);
    await m.locator(".rail__menu").evaluate((d) => { d.open = false; });
    await noSideScroll(m, `step 1 ${width}`);
    // Tap targets
    const small = await m.locator("main button, main select, main .choice, main .unsure, main summary").evaluateAll((els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
    assert.deepEqual(small, []);
    await m.locator("[data-path=industry] select").selectOption("salon");
    await fill(m, "description", "W".repeat(300)); await fill(m, "publicEmail", "a".repeat(60) + "@example.com");
    await next(m);
    await pick(m, "siteStatus", "No"); await fill(m, "whyNow", "x"); await fill(m, "lookFeel", "日本語 🎮"); await pick(m, "goals", "trust"); await pick(m, "primaryAction", "Book"); await next(m);
    await pick(m, "brandStatus", "Complete"); await pick(m, "logoPlan", "don't have"); await pick(m, "copyPlan", "A mix");
    await field(m, "files_logo").locator("input[type=file]").setInputFiles({ name: "x".repeat(120) + ".png", mimeType: "image/png", buffer: png });
    await m.waitForSelector(".file[data-status=done]");
    await noSideScroll(m, `step 3 ${width}`); await next(m);
    await pick(m, "accessModel", "By appointment"); await m.getByLabel("Monday hours").selectOption("open");
    await noSideScroll(m, `step 4 ${width}`);
    if (width === 390) { await m.getByLabel("Monday hours").scrollIntoViewIfNeeded(); await shot(m, "phone-hours", false); }
    await c.close();
  }
  step("phones and tablets: no side scrolling, long and non-Latin text, 44px targets");

  assert.deepEqual(outside, [], "no requests to other sites");
  assert.deepEqual(problems, [], "no console or security policy errors");
  step("no third-party requests, no console errors under the live security policy");
} finally { await browser.close(); server.kill(); }
