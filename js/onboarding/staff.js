/* staff.js, the Evergreen team's page: create client links, read submissions, open files. */

import { FEATURES, STEPS } from "./schema.js";
import { bytes, h } from "./fields.js";
import { answerSections } from "./summary.js";

const root = document.getElementById("staff");
const button = (label, onclick, cls = "btn") => h("button", { type: "button", class: cls, onclick }, label);
const when = (d) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
let me = "";

async function api(action, body, query = "") {
  const res = await fetch(`/api/onboarding-staff?action=${action}${query}`, {
    method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30_000),
    ...(body && { headers: { "content-type": "application/json", "x-evergreen": "1" }, body: JSON.stringify(body) }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.message || (out.error === "setup" ? "The database isn't connected yet. See docs/onboarding.md." : "Something went wrong. Please try again.")), { code: out.error });
  return out;
}

function screen(title, ...body) {
  const heading = h("h1", { tabindex: "-1" }, title);
  root.replaceChildren(
    h("header", { class: "plain__bar team__bar" }, h("img", { class: "logo", src: "/assets/brand/logo-light.svg", alt: "Evergreen Digital", height: "36" }),
      me && h("div", {}, h("span", { class: "team__me" }, me), button("Sign out", run(async () => { await api("logout", {}); me = ""; signIn(); }), "btn btn--rail"))),
    h("main", { class: me ? "plain__body team" : "plain__body" }, heading, ...body));
  document.title = `${title} | Evergreen Digital`;
  scrollTo(0, 0); heading.focus({ preventScroll: true });
}
const problem = h("p", { class: "error", role: "alert" });
const fail = (err) => { if (err.code === "signin") { me = ""; return signIn(); } problem.textContent = err.message; if (!problem.isConnected) root.querySelector("h1")?.after(problem); };
/** Runs a button's work once at a time and shows anything that goes wrong. */
const run = (work) => async (e) => {
  const btn = e?.currentTarget?.tagName === "FORM" ? e.currentTarget.querySelector("[type=submit]") : e?.currentTarget;
  e?.preventDefault?.();
  problem.textContent = ""; if (btn) btn.disabled = true;
  try { await work(e); } catch (err) { fail(err); } finally { if (btn) btn.disabled = false; }
};
const input = (label, props, hint) => {
  const id = "s-" + props.name;
  return h("div", { class: "field" }, h("label", { for: id }, label), hint && h("p", { class: "hint", id: id + "h" }, hint), h("input", { id, type: "text", autocomplete: "off", "aria-describedby": hint && id + "h", ...props }));
};

/* ── Sign in ── */
function signIn(message) {
  const form = h("form", { class: "team__form", onsubmit: run(async () => {
    await api("login", { email: form.elements.email.value });
    form.replaceWith(h("p", { role: "status" }, "Check your email. If that address is on the team, a sign-in link is on its way. It works once and lasts 15 minutes."));
  }) }, input("Your Evergreen email", { name: "email", type: "email", required: true, autocomplete: "email" }), h("button", { type: "submit", class: "btn" }, "Email me a sign-in link"));
  screen("Client onboarding", message && h("p", { class: "error", role: "alert" }, message), h("p", {}, "For the Evergreen team. We'll email you a link, so there's no password to remember."), form);
}

/* ── All clients ── */
const state = (c) => c.status === "submitted" ? (c.reviewed_at ? "Reviewed" : "Ready to review")
  : !c.link_works ? "Link expired or off" : c.status === "started" ? `On step ${c.reached + 1} of ${STEPS.length}` : "Not opened yet";

async function home() {
  const { me: who, env, clients } = await api("list");
  me = who;
  history.replaceState(null, "", location.pathname);
  const check = h("div", { role: "status" });
  screen("Client onboarding",
    env !== "production" && h("p", { class: "note" }, "This is a test copy. Links made here are for testing only, so don't send them to a client."),
    h("div", { class: "team__actions" }, button("New client link", createForm), button("Check setup", run(async () => {
      const s = await api("health");
      check.replaceChildren(h("ul", { class: "facts" },
        h("li", {}, `Database: ${s.database ? "working" : "not working"}`), h("li", {}, `File storage: ${s.files ? "working" : "not working"}`),
        h("li", {}, `Email: ${s.email ? "connected" : "not connected"}. Submissions are announced to ${s.notify}.`)));
    }), "btn btn--quiet")), check,
    clients.length ? h("ul", { class: "clients" }, clients.map((c) => h("li", {}, h("button", { type: "button", class: "client", onclick: run(() => open(c.id)) },
      h("span", { class: "client__name" }, c.business), h("span", { class: "client__state", "data-new": c.status === "submitted" && !c.reviewed_at }, state(c)),
      h("span", { class: "hint" }, `${c.contact_name}. ${c.submitted_at && c.status === "submitted" ? `Submitted ${when(c.submitted_at)}` : `Last activity ${when(c.updated_at)}`}. ${c.files} ${c.files === 1 ? "file" : "files"}.`)))))
      : h("p", {}, "No clients yet. Make a link for your first one."));
}

/* ── New link ── */
function createForm() {
  const tick = (name, value, label) => h("label", { class: "choice" }, h("input", { type: "checkbox", name, value }), h("span", {}, label));
  const form = h("form", { class: "team__form", onsubmit: run(async () => {
    const d = new FormData(form);
    const out = await api("create", { ...Object.fromEntries(["business", "contactName", "contactEmail", "website", "tier", "addOns"].map((k) => [k, d.get(k)])), scope: d.getAll("scope"), confirmed: d.has("confirmed"), hasDemo: d.has("hasDemo") });
    linkScreen(out.link, out.id, d.get("business"));
  }) },
  input("Business name", { name: "business", required: true, maxlength: 200 }),
  input("Contact name", { name: "contactName", required: true, maxlength: 200 }),
  input("Contact email", { name: "contactEmail", type: "email", required: true, maxlength: 200 }),
  input("Current website, if they have one", { name: "website", inputmode: "url" }),
  h("div", { class: "field" }, h("label", { for: "s-tier" }, "Plan"), h("p", { class: "hint" }, "The client sees this, but can't change it."), h("select", { id: "s-tier", name: "tier" }, h("option", { value: "" }, "Don't show a plan"), ["Starter", "Basic", "Growth", "Elite"].map((t) => h("option", { value: t }, t)))),
  tick("confirmed", "1", "The agreement is signed. Leave this off to show the plan as proposed."),
  input("Add-ons, separated by commas", { name: "addOns" }),
  h("fieldset", { class: "field" }, h("legend", {}, "Features in their plan"), h("p", { class: "hint" }, "They'll be asked about these. Anything else they pick is flagged for you."), h("div", { class: "choices" }, FEATURES.map((f) => tick("scope", f.value, f.label)))),
  tick("hasDemo", "1", "They've seen a demo. Ask what they thought."),
  h("div", { class: "team__actions" }, h("button", { type: "submit", class: "btn" }, "Create link"), button("Cancel", run(home), "btn btn--quiet")));
  screen("New client link", form);
}

function linkScreen(link, id, business) {
  const box = h("input", { type: "text", readonly: true, value: link, "aria-label": "Client link", onfocus: (e) => e.target.select() });
  const said = h("span", { class: "status", role: "status" });
  screen(`Link for ${business}`,
    h("p", {}, "Send this only to the client. Anyone who has it can see and change their answers. It works for 30 days."),
    h("div", { class: "field" }, box),
    h("div", { class: "team__actions" }, button("Copy link", async () => { try { await navigator.clipboard.writeText(link); said.textContent = "Copied"; } catch { box.select(); said.textContent = "Press Ctrl+C or Command+C to copy"; } }), button("Done", run(() => open(id)), "btn btn--quiet"), said),
    h("p", { class: "note" }, "Copy it now. For safety we don't keep a copy, but you can always make a new one."));
}

/* ── One client ── */
async function open(id) {
  const { client: c, files, followUps } = await api("client", null, `&id=${encodeURIComponent(id)}`);
  history.replaceState(null, "", `${location.pathname}#client=${id}`);
  const sent = c.status === "submitted";
  const act = (label, action, body, ask) => {
    const go = run(async (e) => {
      // A second press confirms anything that can't simply be undone.
      if (ask && e.currentTarget.dataset.sure !== "yes") { e.currentTarget.dataset.sure = "yes"; e.currentTarget.textContent = ask; return; }
      const out = await api(action, { id, ...body });
      if (out.link) return linkScreen(out.link, id, c.business);
      return action === "delete" ? home() : open(id);
    });
    return button(label, go, "btn btn--quiet");
  };
  const src = (f, view) => `/api/onboarding-staff?action=file&id=${f.id}${view ? "&view=1" : ""}`;
  const fileItem = (f) => h("span", { class: "team__file" },
    /^image\/(jpeg|png|webp|gif)$/.test(f.type) && h("img", { src: src(f, true), alt: "", width: "56", height: "56", loading: "lazy" }),
    h("span", {}, h("a", { href: src(f), download: f.name }, f.name), h("span", { class: "hint" }, ` ${bytes(f.size)}${f.kind ? ", " + f.kind.toLowerCase() : ""}`)));

  screen(c.business,
    h("div", { class: "team__actions team__top" }, button("All clients", run(home), "link"), button("Print or save as PDF", () => print(), "link")),
    h("ul", { class: "facts" },
      h("li", {}, h("strong", {}, state(c)), c.reviewed_by && ` by ${c.reviewed_by}`, sent && `. Submitted ${when(c.submitted_at)}, reference ${c.reference}`),
      h("li", {}, `${c.contact_name}, `, h("a", { href: `mailto:${c.contact_email}` }, c.contact_email)),
      h("li", {}, c.ctx.plan ? `${c.ctx.plan.tier} plan, ${c.ctx.plan.status}${c.ctx.plan.addOns.length ? ", with " + c.ctx.plan.addOns.join(", ") : ""}` : "No plan shown to the client"),
      h("li", {}, c.link_works ? `Link works until ${when(c.expires_at)}` : "The client's link is expired or turned off"),
      sent && !c.notified_at && h("li", { class: "error" }, "The team email for this submission didn't send. ", button("Send it again", run(async () => { await api("notify", { id }); await open(id); }), "link"))),
    !sent && h("p", { class: "note" }, "Not submitted yet. These are the answers saved so far."),
    sent && followUps.length > 0 && h("section", {}, h("h2", {}, "Follow up on"), h("ul", { class: "team__follow" }, followUps.map((f) => h("li", {}, f.note)))),
    h("section", { class: "team__answers" }, h("h2", {}, "Answers and files"), answerSections(c.answers, c.ctx, { files, fileItem, tags: true })),
    h("section", { class: "team__manage" }, h("h2", {}, "Manage"),
      h("div", { class: "team__actions" },
        sent && act(c.reviewed_at ? "Mark not reviewed" : "Mark reviewed", "review", { done: !c.reviewed_at }),
        sent && act("Let the client edit again", "reopen", {}, "Press again to reopen the form"),
        act("Make a new link", "link", {}, c.link_works ? "Press again. The old link will stop working" : null),
        c.link_works && act("Turn off link", "off", {}, "Press again to turn it off"),
        act("Delete everything", "delete", {}, "Press again to delete answers and files for good"))));
}

/* ── Start ── */
(async () => {
  const hash = location.hash;
  const login = hash.match(/^#login=([\w-]+)$/)?.[1];
  const id = hash.match(/^#client=([0-9a-f-]{36})$/)?.[1];
  if (login) history.replaceState(null, "", location.pathname);
  try {
    if (login) await api("verify", { token: login });
    if (id) { me = (await api("list")).me; await open(id); } else await home();
  } catch (err) { signIn(err.code === "signin" ? "" : err.message); }
})();
addEventListener("hashchange", () => { if (/^#(login|client)=/.test(location.hash)) location.reload(); });
