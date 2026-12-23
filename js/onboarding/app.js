/* app.js, runs the private onboarding page at /onboarding/.

   A client arrives with a private link (…/onboarding/#invite=…). The invite is removed from
   the address at once and swapped for a session cookie, so a refresh keeps working.
   The sample preview only opens on localhost and Vercel preview addresses
   (…/onboarding/#sample or #sample-blank) and never reaches the server.

   A store does the talking: open, save, upload, updateFile, removeFile, submit.
   See server-store.js (real) and sample.js (pretend). */

import { SCHEMA_VERSION, STEPS, MAX } from "./schema.js";
import { activeFields, cleanAnswers, hasUnsavable, stepById, validate } from "./validate.js";
import { fieldView, h } from "./fields.js";
import { serverStore } from "./server-store.js";
import { answerSections } from "./summary.js";

const root = document.getElementById("onboarding");
const FALLBACK = { name: "Evergreen", email: "hello@evergreendigitalco.com" };
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let store, ctx, answers, current, reached = 0, revision = 0;
let views = [], refresh = () => {};
let lastField = null, submitted = false;

/* ── Start ── */
async function openStore() {
  const hash = location.hash;
  // Take anything private out of the address before doing anything else.
  if (hash) history.replaceState(null, "", location.pathname);
  const preview = ["localhost", "127.0.0.1"].includes(location.hostname) || location.hostname.endsWith(".vercel.app");
  if (preview && /^#sample(-blank)?$/.test(hash)) return (await import("./sample.js")).sampleStore(hash === "#sample-blank" ? "blank" : "shop");
  return serverStore(hash.match(/^#invite=([\w-]+)$/)?.[1]);
}

let settled = false; // becomes true once the first screen is up, so opening the form saves nothing

async function start() {
  try {
    const opened = await store.open();
    if (opened.submitted) return alreadySent(opened.submitted.reference);
    ctx = opened.ctx;
    const { draft } = opened;
    answers = { ...(draft ? draft.answers : ctx.prefill) };
    revision = draft?.revision ?? 0;
    for (const f of draft?.files ?? []) uploads.push({ ...f, status: "done", progress: 100 });
    if (draft?.step) { reached = draft.reached; go(draft.step, draft.field); } else welcome();
    settled = true;
  } catch (err) {
    if (err.code === "link") return unavailable();
    console.error("[onboarding] could not open");
    screen("We couldn't open your page",
      h("p", {}, "This is usually a connection problem, and nothing you saved is lost."),
      button("Try again", (e) => { e.currentTarget.disabled = true; start(); }),
      h("p", { class: "after" }, "Still stuck? Email ", mail(), "."));
  }
}
openStore().then((s) => { store = s; start(); });
// A second link pasted into the same tab only changes the part after #, which does not reload the page.
addEventListener("hashchange", () => { if (/^#(invite=|sample)/.test(location.hash)) location.reload(); });

const contact = () => ctx?.projectContact ?? FALLBACK;
const mail = (words = contact().email) => h("a", { href: `mailto:${contact().email}` }, words);
const button = (label, onclick, cls = "btn") => h("button", { type: "button", class: cls, onclick }, label);
const logo = (light) => h("img", { class: "logo", src: `/assets/brand/logo${light ? "-light" : ""}.svg`, alt: "Evergreen Digital", height: "36" });

function screen(title, ...body) {
  const heading = h("h1", { tabindex: "-1" }, title);
  root.className = "plain";
  root.replaceChildren(h("header", { class: "plain__bar" }, logo(true)), sampleNote(), h("main", { class: "plain__body" }, heading, ...body));
  document.title = `${title} | Evergreen Digital`;
  scrollTo(0, 0);
  return heading;
}
const sampleNote = () => store?.sample ? h("p", { class: "sample" }, "Sample preview. Nothing you enter is sent or stored.") : "";

function unavailable() {
  store = null; ctx = null;
  screen("This link isn't active",
    h("p", {}, "It may have expired or been replaced with a newer one. Your Evergreen contact can send you a fresh link, and anything you already saved will still be there."),
    h("p", {}, "Email us at ", mail(), "."));
}

function alreadySent(reference) {
  submitted = true;
  screen("We already have your answers",
    h("p", {}, "Your onboarding form has been sent, so there's nothing more to do here. We'll be in touch if anything is missing."),
    h("p", { class: "receipt" }, "Reference ", h("strong", {}, reference)),
    h("p", {}, "Need to change something? Email ", mail(), "."));
}

/** The server has said no more saving from this page. Explains why and what to do. */
function halt(code) {
  dirty = false; clearTimeout(timer);
  if (code === "submitted") return location.reload();
  submitted = true; // nothing left to warn about when leaving
  if (code === "conflict") return screen("This form was updated somewhere else",
    h("p", {}, "A newer version was saved from another window or device. Load it to carry on from there. The last change you made on this page may not be included."),
    button("Load the latest version", () => location.reload())).focus();
  screen("Please open your link again",
    h("p", {}, "This page was open for a while without changes, or your link was replaced. Everything marked as saved is still there."),
    h("p", {}, "Open the link from your Evergreen contact to carry on. If it no longer works, email ", mail(), ".")).focus();
}
const HALTS = ["conflict", "expired", "submitted"];

/* ── Welcome ── */
function welcome() {
  const first = (ctx.prefill?.contactName ?? "").split(" ")[0];
  const { plan } = ctx;
  screen("Let's build your website.",
    h("p", { class: "lead" }, `${first ? `Hi ${first}. ` : ""}These questions tell us what ${ctx.business} needs, so your designer can start with your ideas instead of guesses.`),
    h("ul", { class: "facts" },
      h("li", {}, h("strong", {}, "About 10 to 15 minutes"), " for the main questions, plus time to find your logo and photos."),
      h("li", {}, h("strong", {}, "No account needed."), " Your answers save as you go. Use the same link to come back."),
      h("li", {}, h("strong", {}, "It's fine not to know."), " Tell us you're not sure and we'll help."),
      h("li", {}, h("strong", {}, "No passwords or card numbers,"), " please. We'll never ask for them here.")),
    plan && h("section", { class: "plan", "aria-labelledby": "plan" },
      h("h2", { id: "plan" }, plan.status === "confirmed" ? "Your plan" : "Your proposed plan"),
      h("p", {}, h("strong", {}, plan.tier), plan.addOns.length ? ` with ${plan.addOns.join(", ")}` : "", plan.status === "confirmed" ? "" : ". This isn't final until your agreement is signed."),
      h("p", { class: "hint" }, "Contact your project manager if anything looks incorrect: ", mail(), ".")),
    button("Get started", () => go(STEPS[0].id)));
}

/* ── Saving ── */
let dirty = false, saving = null, timer = 0, retryIn = 2000, held = false, saveId = null, lastBody = "";
const status = h("span", { class: "status", role: "status" });
function say(text, bad) { status.textContent = text; status.classList.toggle("is-bad", !!bad); }

function changed() {
  dirty = true; say("Saving");
  clearTimeout(timer); timer = setTimeout(flush, 800);
}
/** Saves until nothing is waiting. Returns true once the server has confirmed everything. */
async function flush() {
  clearTimeout(timer);
  if (saving) { await saving; return dirty ? flush() : true; }
  if (!dirty) return true;
  dirty = false;
  const body = { schemaVersion: SCHEMA_VERSION, revision, answers: cleanAnswers(answers, ctx), step: current, reached, field: lastField };
  // Repeating the very same save keeps its id, so the server can tell a retry from a second window.
  const same = JSON.stringify(body);
  if (same !== lastBody) { saveId = crypto.randomUUID(); lastBody = same; }
  let stop = null;
  saving = store.save({ ...body, saveId })
    .then((out) => {
      revision = out.revision; retryIn = 2000;
      // Badly formatted answers are left out of the save, so don't claim they were kept.
      held = hasUnsavable(answers, ctx);
      return true;
    })
    .catch((err) => { dirty = true; if (HALTS.includes(err.code)) stop = err.code; return false; });
  const ok = await saving;
  saving = null;
  if (stop) { halt(stop); return false; }
  if (!ok) {
    say("Not saved yet. Check your connection. We'll keep trying.", true);
    timer = setTimeout(flush, retryIn); retryIn = Math.min(retryIn * 2, 30000);
    return false;
  }
  if (dirty) return flush();
  say(held ? "Saved, except for answers that need fixing" : "Saved", held);
  return true;
}
addEventListener("online", () => dirty && flush());
addEventListener("beforeunload", (e) => { if (!submitted && (dirty || saving || uploads.some((f) => f.status === "uploading"))) e.preventDefault(); });

async function saveAndExit(e) {
  const btn = e.currentTarget; btn.disabled = true;
  const ok = await flush(); btn.disabled = false;
  if (!ok) return;
  const at = [current, lastField];
  screen(held ? "Your progress is saved, with one thing to fix" : "Your progress is saved",
    held && h("p", {}, "An answer that needs fixing wasn't saved. Go back to correct it before you close this page."),
    h("p", {}, "Open the same link whenever you're ready and you'll be right back where you left off."),
    h("p", {}, "Questions? Email ", mail(), "."),
    button("Keep going", () => go(...at))).focus();
}

/* ── Files ── */
const uploads = [];
let watchers = [];
const tell = () => watchers.forEach((w) => w());
const files = {
  list: (category) => uploads.filter((f) => f.category === category),
  watch: (fn) => watchers.push(fn),
  add(field, file, message) {
    if (!message && uploads.filter((f) => f.status !== "rejected").length >= MAX.files) message = `You can add up to ${MAX.files} files. Please share the rest with a private folder link.`;
    const f = { category: field.category, name: file.name, size: file.size, kind: "", file, progress: 0, status: message ? "rejected" : "uploading", message };
    if (!message && /^image\/(jpeg|png|webp|gif)$/.test(file.type)) f.preview = URL.createObjectURL(file);
    uploads.push(f); tell();
    if (!message) send(f);
  },
  retry: (f) => send(f),
  async setKind(f, kind) { f.kind = kind; try { await store.updateFile(f.id, { kind }); } catch { say("Not saved yet. Choose the file type again.", true); } },
  async remove(f) {
    if (f.id) { try { await store.removeFile(f.id); } catch { return say("That file couldn't be removed. Try again.", true); } }
    f.gone = true;
    if (f.preview) URL.revokeObjectURL(f.preview);
    uploads.splice(uploads.indexOf(f), 1); tell();
  },
};
async function send(f) {
  Object.assign(f, { status: "uploading", progress: 0 }); tell();
  try {
    const { id } = await store.upload(f.file, f.category, (p) => { f.progress = p; tell(); });
    if (f.gone) return store.removeFile(id).catch(() => {});
    Object.assign(f, { id, status: "done" });
  } catch (err) {
    if (HALTS.includes(err.code)) return halt(err.code);
    // "file" means the server looked at it and said no, so trying again won't help.
    Object.assign(f, err.code === "file" ? { status: "rejected", message: err.message } : { status: "failed", message: "This didn't upload. Check your connection." });
  }
  tell();
}
const added = (category) => uploads.filter((f) => f.status === "done" && (!category || f.category === category));

/* ── Steps ── */
const indexOf = (id) => STEPS.findIndex((s) => s.id === id);

function go(id, field, push = true) {
  current = id; reached = Math.max(reached, indexOf(id)); watchers = [];
  if (push) history.pushState({ step: id }, "", location.pathname);
  if (!field) lastField = null;
  drawStep(field);
  if (settled) { changed(); flush(); } // remembers the step, so the link reopens here
}
addEventListener("popstate", (e) => { if (submitted || !store) return; if (e.state?.step) go(e.state.step, null, false); else welcome(); });

function nav() {
  const now = indexOf(current);
  return h("ol", { class: "steps" }, STEPS.map((s, i) => h("li", {}, h("button", {
    type: "button", disabled: i > reached, "aria-current": i === now ? "step" : null, onclick: () => go(s.id),
  }, h("span", { class: "steps__n", "aria-hidden": "true" }, String(i + 1)), s.title))));
}

function drawStep(fieldPath) {
  const step = stepById(current), n = indexOf(current), last = n === STEPS.length - 1;
  views = [];
  const summary = h("div", { class: "problems", tabindex: "-1", role: "group", "aria-label": "Problems to fix", hidden: true });
  const groups = step.groups.map((g) => {
    const mine = g.fields.map((field) => fieldView(field, field.id, () => answers[field.id], (v, quiet) => {
      answers[field.id] = v; lastField = field.id;
      if (!quiet) { refresh(); changed(); }
    }, { ctx, files }));
    views.push(...mine);
    const title = h("h2", {}, g.title);
    const body = [g.note && h("p", { class: "note" }, g.note), g.summary === "files" && fileSummary(), g.summary === "answers" && answerSummary(), ...mine.map((v) => v.el),
      last && !g.summary && h("p", { class: "hint" }, "Read how we handle your information in our ", h("a", { href: "/privacy-policy.html", target: "_blank", rel: "noopener noreferrer" }, "privacy policy"), ".")];
    const used = mine.some((v) => (v.field.type === "files" ? files.list(v.field.category).length : v.field.type === "list" ? answers[v.field.id]?.length : answers[v.field.id]));
    const el = g.optional
      ? h("details", { class: "group", open: used }, h("summary", {}, title, h("span", { class: "tag" }, "Optional")), h("div", { class: "group__body" }, body))
      : h("section", { class: "group" }, title, h("div", { class: "group__body" }, body));
    return { g, el, mine };
  });
  refresh = () => {
    // Once problems are listed, tick them off as they are fixed.
    if (!summary.hidden) {
      const left = validate(answers, ctx, last ? undefined : current);
      listProblems(summary, left);
      for (const v of views) if (v.el.classList.contains("has-error") && !left.some((e) => e.path === v.path || e.path.startsWith(v.path + "."))) v.error("");
    }
    const on = new Set(activeFields(answers, ctx, current).map((x) => x.field));
    for (const { g, el, mine } of groups) {
      mine.forEach((v) => { v.el.hidden = !on.has(v.field); });
      el.hidden = !g.summary && !mine.some((v) => on.has(v.field));
    }
  };
  refresh();

  const heading = h("h1", { tabindex: "-1" }, step.title);
  const next = button(last ? "Send to Evergreen" : "Continue", () => (last ? submit(summary, next) : advance(summary, n)));
  root.className = "app";
  root.replaceChildren(
    h("header", { class: "rail" },
      h("div", { class: "rail__top" }, logo(true), button("Save & exit", saveAndExit, "btn btn--rail")),
      h("nav", { class: "rail__nav", "aria-label": "Steps" }, nav()),
      h("details", { class: "rail__menu" }, h("summary", {}, h("span", {}, `Step ${n + 1} of ${STEPS.length}`), h("strong", {}, step.title)), h("nav", { "aria-label": "Steps" }, nav())),
      h("p", { class: "rail__help" }, "Need help? ", mail(`Email ${contact().name}`))),
    h("main", { class: "sheet" }, sampleNote(),
      h("div", { class: "sheet__head" }, heading, h("p", {}, step.intro), n < STEPS.length - 1 && h("p", { class: "hint" }, "Questions marked ", h("span", { class: "req" }, "*"), " need an answer. Public answers may appear on your website. Private ones never will.")),
      summary,
      h("form", { novalidate: true, onsubmit: (e) => e.preventDefault() }, groups.map((x) => x.el)),
      h("div", { class: "actions" }, n > 0 && button("Back", () => go(STEPS[n - 1].id), "btn btn--quiet"), next, status)));
  document.title = `${step.title}, step ${n + 1} of ${STEPS.length} | Evergreen Digital`;
  scrollTo(0, 0);
  const target = fieldPath && findView(fieldPath);
  if (target) reveal(target); else heading.focus({ preventScroll: true });
}

const findView = (path) => { for (const v of views) { const x = v.find(path); if (x) return x; } };
function reveal(view) {
  view.el.closest("details:not([open])")?.setAttribute("open", "");
  view.focus();
  view.el.scrollIntoView({ block: "center", behavior: reduced.matches ? "auto" : "smooth" });
}

/** Shows every problem: a linked list at the top and a message beside each question. */
function showProblems(summary, errors) {
  for (const v of views) v.error("");
  for (const e of errors) if (e.step === current) {
    const v = findView(e.path);
    v?.error(e.message);
    v?.el.closest("details:not([open])")?.setAttribute("open", "");
  }
  summary.hidden = !errors.length;
  if (!errors.length) return;
  listProblems(summary, errors);
  summary.focus({ preventScroll: true });
  summary.scrollIntoView({ block: "start", behavior: reduced.matches ? "auto" : "smooth" });
}
function listProblems(summary, errors) {
  summary.hidden = !errors.length;
  summary.replaceChildren(h("h2", {}, errors.length === 1 ? "One thing to fix" : `${errors.length} things to fix`),
    h("ul", {}, errors.map((e) => h("li", {}, button(`${e.label}${e.label.endsWith("?") ? "" : ":"} ${e.message}`, () => {
      if (e.step === current) return reveal(findView(e.path));
      go(e.step, e.path); findView(e.path)?.error(e.message);
    }, "link")))));
}

function advance(summary, n) {
  const errors = validate(answers, ctx, current);
  showProblems(summary, errors);
  if (!errors.length) go(STEPS[n + 1].id);
}

/* ── Summaries ── */
const FILE_FIELDS = STEPS.flatMap((s) => s.groups.flatMap((g) => g.fields.filter((x) => x.type === "files").map((field) => ({ step: s, field }))));
function fileSummary() {
  const box = h("div", {});
  const draw = () => {
    const rows = FILE_FIELDS.filter(({ step, field }) => step.id !== "materials" && (added(field.category).length || ["logo", "photos", "brand", "reference"].includes(field.category)));
    box.replaceChildren(h("ul", { class: "summary" }, rows.map(({ step, field }) => {
      const count = added(field.category).length, name = { logo: "Logo", photos: "Photos", brand: "Brand files", reference: "Inspiration", catalog: "Menus and price lists" }[field.category];
      return h("li", {}, h("span", {}, name), h("span", {}, count ? `${count} ${count === 1 ? "file" : "files"}` : "None yet"), h("button", { type: "button", class: "link", "aria-label": `${count ? "Change" : "Add"} ${name.toLowerCase()}`, onclick: () => go(step.id, field.id) }, count ? "Change" : "Add"));
    })));
  };
  files.watch(draw); draw();
  return box;
}

const answerSummary = () => answerSections(answers, ctx, {
  files: added(), errors: validate(answers, ctx),
  action: (s) => h("button", { type: "button", class: "link", "aria-label": `Edit ${s.title.toLowerCase()}`, onclick: () => go(s.id) }, "Edit"),
});

/* ── Sending ── */
let sending = false;
async function submit(summary, btn) {
  if (sending) return;
  const errors = validate(answers, ctx);
  if (uploads.some((f) => f.status === "uploading")) errors.push({ step: "materials", path: "files_copy", label: "Uploads", message: "Wait for your files to finish uploading." });
  if (uploads.some((f) => f.status === "failed")) {
    const f = uploads.find((x) => x.status === "failed"), where = FILE_FIELDS.find((x) => x.field.category === f.category);
    errors.push({ step: where.step.id, path: where.field.id, label: f.name, message: "This file didn't upload. Try it again or remove it." });
  }
  showProblems(summary, errors);
  if (errors.length) return;
  sending = true; btn.disabled = true; btn.textContent = "Sending";
  try {
    if (!(await flush())) throw new Error("not saved");
    const { reference } = await store.submit({ schemaVersion: SCHEMA_VERSION, revision, answers: cleanAnswers(answers, ctx) });
    if (!reference) throw new Error("no receipt");
    submitted = true;
    receipt(reference);
  } catch (err) {
    if (HALTS.includes(err.code)) return halt(err.code);
    if (!summary.isConnected) return; // another screen has already explained what happened
    summary.hidden = false;
    summary.replaceChildren(h("h2", {}, "That didn't send"), h("p", {}, "Your answers are still here. Check your connection and try again. If it keeps happening, email ", mail(), "."));
    summary.focus();
  } finally { sending = false; btn.disabled = false; btn.textContent = "Send to Evergreen"; }
}

function receipt(reference) {
  const first = answers.contactName.trim().split(/\s+/)[0];
  screen(`Thank you, ${first}.`,
    h("p", { class: "lead" }, "We've received your information. Your Evergreen project contact will review the details and be in touch if anything is missing."),
    h("p", {}, "Once your agreement and onboarding are ready, we'll send your welcome packet."),
    h("p", { class: "receipt" }, "Reference ", h("strong", {}, reference)),
    h("p", {}, "Need to change something? Email ", mail(), ".")).focus();
}
