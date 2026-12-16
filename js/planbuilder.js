/**
 * planbuilder.js, interactive plan, add-on and setup payment estimate
 * Evergreen Digital · evergreendigitalco.com
 *
 * Everything comes from js/offer.js, which mirrors MSA v4.0:
 *   Plans:   Basic $50 / Growth $150 / Elite $350 a month, month-to-month
 *   Setup:   $1,000 / $1,500 / $2,000, paid in full or split over 3, 6 or 12
 *            months with no interest or financing fees
 *   Billing: the monthly subscription starts only when the website launches
 *   Prepay:  optional, 12 months of plan fee for the price of 10 (owner approved)
 *   Add-ons: MSA section 4. Custom-quote items add no price. Never charge for
 *            something the plan already includes.
 */

import { PLANS, PLAN_ORDER, ADDONS, POS, TERMS, money, featureList, addedFeatures, installments, PAGES_NOTE, CUSTOM_SCOPE_NOTE } from "./offer.js";

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// What the picked plan includes, rendered from FEATURE_ROWS in js/offer.js.
// Exported so tests/offer.test.mjs can check it against offer.js.
export function includesHTML(key) {
  const plan = PLANS[key];
  const list = featureList(key);
  const base = list[0].startsWith("Everything in ") ? list.shift() : null;
  const label = base ? `New with ${esc(plan.name)}` : `Included with ${esc(plan.name)}`;
  return `<div class="builder__includes" data-plan-includes="${key}">
        <p class="builder__inc-head">What ${esc(plan.name)} includes</p>
        <ul>${base ? `<li class="builder__inc-base">${esc(base)}</li>` : ""}${list.map((i) => `<li><span class="sr-only">${label}: </span>${esc(i)}</li>`).join("")}</ul>
      </div>`;
}
export { featureList, addedFeatures };

const free = (a, plan) => Boolean(a.included && a.included.includes(plan));
const addonPrice = (a) => (a.fee == null ? "Custom quote" : `${a.from ? "From " : ""}${money(a.fee)}/mo`);

/** The numbers the summary shows. Pure, so the test can check it. */
export function estimate({ plan: key, addons = [], basicPos = 0, smartPos = 0, split = 1, prepay = false }) {
  const plan = PLANS[key];
  const lines = [];
  let addonMonthly = 0;
  let quotes = 0;
  for (const a of ADDONS) {
    if (!addons.includes(a.id) || free(a, key)) continue;
    if (a.fee == null) { quotes++; lines.push([a.name, "Custom quote"]); continue; }
    addonMonthly += a.fee;
    lines.push([a.name, addonPrice(a)]);
  }
  const posMonthly = basicPos * POS.basic + smartPos * POS.smart;
  if (posMonthly) lines.push(["POS terminals (rented)", `${money(posMonthly)}/mo`]);
  const pay = installments(plan.setup, split);
  const prepayAmount = prepay ? plan.fee * TERMS.prepayMonthsPaid : 0;
  const monthly = (prepay ? 0 : plan.fee) + addonMonthly + posMonthly;
  return {
    monthly,
    lines,
    quotes,
    pay,
    prepayAmount,
    dueAtSigning: pay.each,
    firstYear: plan.setup + prepayAmount + monthly * 12,
  };
}

export function initPlanBuilder() {
  const controls = document.querySelector("[data-builder-controls]");
  const summary = document.querySelector("[data-builder-summary]");
  if (!controls || !summary) return;

  const state = { plan: "growth", addons: new Set(), basicPos: 0, smartPos: 0, split: 1, prepay: false };

  controls.innerHTML = `
    <fieldset class="builder__group">
      <legend id="builder-plan-label">1. Pick a plan</legend>
      <div class="builder__plans" role="radiogroup" aria-labelledby="builder-plan-label" data-plan-group>
        ${PLAN_ORDER.map((k) => {
          const p = PLANS[k];
          const on = k === state.plan;
          return `
          <button type="button" class="builder__plan" role="radio" data-plan="${k}"
                  aria-checked="${on}" tabindex="${on ? 0 : -1}">
            <span class="builder__plan-check" aria-hidden="true"></span>
            <b>${p.name}</b><small>${money(p.fee)}/mo</small>
          </button>`;
        }).join("")}
      </div>
    </fieldset>
    <fieldset class="builder__group">
      <legend>2. Add what you need</legend>
      <div class="builder__addons" data-addon-list></div>
      <div class="builder__pos" data-pos>
        <p><b>POS terminals</b> <small>Available on every plan. Rented, not purchased, returned if you cancel. Setup is covered by your setup fee. Card processing fees are separate.</small></p>
        <label>Regular POS terminal <small>${money(POS.basic)}/mo each</small>
          <input type="number" min="0" max="10" value="0" data-pos-input="basicPos" /></label>
        <label>Smart POS terminal <small>${money(POS.smart)}/mo each</small>
          <input type="number" min="0" max="10" value="0" data-pos-input="smartPos" /></label>
      </div>
    </fieldset>
    <fieldset class="builder__group">
      <legend>3. How you would like to pay the setup fee</legend>
      <div class="builder__split" data-split></div>
      <p class="builder__split-note">No interest or financing fees. Setup payments are separate from your monthly subscription.</p>
      <label class="builder__check"><input type="checkbox" data-pay="prepay" /> <span>Prepay a year of your plan, get 12 months for the price of ${TERMS.prepayMonthsPaid} <small>(plan fee only, billed when your site launches)</small></span></label>
    </fieldset>`;

  const group = controls.querySelector("[data-plan-group]");
  const planBtns = [...group.querySelectorAll("[data-plan]")];
  const list = controls.querySelector("[data-addon-list]");
  const splitBox = controls.querySelector("[data-split]");

  function renderAddons() {
    list.innerHTML = ADDONS.map((a) => {
      const inc = free(a, state.plan);
      const checked = inc || state.addons.has(a.id);
      const extra = inc ? `<small>Included with ${PLANS[state.plan].name}</small>` : a.note ? `<small>${esc(a.note)}</small>` : "";
      return `<label class="builder__addon ${inc ? "is-free" : ""}">
        <input type="checkbox" value="${a.id}" ${checked ? "checked" : ""} ${inc ? "disabled" : ""} />
        <span class="builder__addon-name">${esc(a.name)}${extra}</span>
        <span class="builder__addon-price">${inc ? "Included" : addonPrice(a)}</span>
      </label>`;
    }).join("");
  }

  function renderSplit() {
    const setup = PLANS[state.plan].setup;
    splitBox.innerHTML = [1, ...TERMS.splitTerms].map((n) => {
      const p = installments(setup, n);
      const label = n === 1 ? "Pay in full" : `${n} monthly payments`;
      const amt = n === 1 ? money(setup) : `${money(p.each)}/mo`;
      return `<label class="builder__check"><input type="radio" name="split" value="${n}" ${state.split === n ? "checked" : ""} /> <span>${label} <small>${amt}</small></span></label>`;
    }).join("");
  }

  function render() {
    const plan = PLANS[state.plan];
    const e = estimate({ plan: state.plan, addons: [...state.addons], basicPos: state.basicPos, smartPos: state.smartPos, split: state.split, prepay: state.prepay });
    const incAddons = ADDONS.filter((a) => free(a, state.plan)).map((a) => a.name);
    const splitLine = e.pay.n === 1
      ? `${money(plan.setup)} setup, paid in full.`
      : `First of ${e.pay.n} setup payments of ${money(e.pay.each)}${e.pay.last !== e.pay.each ? ` (last one ${money(e.pay.last)})` : ""}, then one a month.`;

    summary.innerHTML = `
      <p class="builder__eyebrow">Your estimate</p>
      <div class="builder__total"><span>${money(e.monthly)}</span><small>${state.prepay ? "/month for the first year (plan prepaid)" : "/month after launch"}</small></div>
      <ul class="builder__lines">
        <li><span>${plan.name} plan${state.prepay ? ` (12 months for ${TERMS.prepayMonthsPaid}, at launch)` : ""}</span><span>${state.prepay ? money(e.prepayAmount) : money(plan.fee) + "/mo"}</span></li>
        ${e.lines.map(([n, v]) => `<li><span>${esc(n)}</span><span>${v}</span></li>`).join("")}
        ${incAddons.length ? `<li class="is-free"><span>${esc(incAddons.join(", "))}</span><span>Included</span></li>` : ""}
      </ul>
      ${includesHTML(state.plan)}
      <div class="builder__due">
        <div><span>Due at signing</span><b>${money(e.dueAtSigning)}</b></div>
        <p>${splitLine} Your monthly subscription starts only when your website launches.</p>
      </div>
      <p class="builder__year">First year, all in: about <b>${money(e.firstYear)}</b>${e.quotes ? ", plus custom-quote items" : ""}</p>
      <button class="builder__cta" data-demo-trigger aria-haspopup="dialog">Get your free demo →</button>
      <p class="builder__fine">Estimate only. Every plan is month-to-month. ${plan.maxPages ? "" : esc(PAGES_NOTE.replace(/^\*/, "")) + " "}${state.plan === "elite" ? esc(CUSTOM_SCOPE_NOTE) + " " : ""}Ad spend, card processing fees and approved third-party costs are billed separately. If you cancel early, the rest of any setup balance is due. There is no cancellation penalty. Your agreement confirms the final numbers.</p>`;
  }

  function selectPlan(key, focus) {
    if (!PLANS[key]) return;
    state.plan = key;
    planBtns.forEach((b) => {
      const on = b.dataset.plan === key;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    renderAddons();
    renderSplit();
    render();
  }

  // Radio group pattern: click, Space or Enter picks; arrows, Home, End move and pick.
  group.addEventListener("click", (e) => {
    const b = e.target.closest("[data-plan]");
    if (b) selectPlan(b.dataset.plan, false);
  });
  group.addEventListener("keydown", (e) => {
    const i = PLAN_ORDER.indexOf(state.plan);
    const n = PLAN_ORDER.length;
    const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    selectPlan(PLAN_ORDER[(next + n) % n], true);
  });

  controls.addEventListener("change", (e) => {
    const t = e.target;
    if (t.closest("[data-addon-list]")) t.checked ? state.addons.add(t.value) : state.addons.delete(t.value);
    else if (t.name === "split") state.split = Number(t.value);
    else if (t.dataset.pay === "prepay") state.prepay = t.checked;
    render();
  });
  controls.addEventListener("input", (e) => {
    const k = e.target.dataset.posInput;
    if (!k) return;
    state[k] = Math.max(0, Math.min(10, parseInt(e.target.value, 10) || 0));
    render();
  });

  renderAddons();
  renderSplit();
  render();
}
