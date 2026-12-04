/* calc.js, "What is your website costing you?" calculator on landing pages.
   Markup comes from calcBlock() in scripts/build-landing-pages.mjs.
   GA4: calculator_used fires once per page view on the first change;
   generate_lead (lead_source: cost_calculator) fires on the CTA click. */

const GOOD_RATE = 0.04; // well-built local site, visitor to customer
const PLAN_PRICE = 150; // Growth plan, per month

const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const track = (name, params = {}) => {
  if (typeof gtag === "function") gtag("event", name, params);
};

export function initCostCalculators() {
  document.querySelectorAll("[data-cost-calc]").forEach((form) => {
    const out = (k) => form.querySelector(`[data-out="${k}"]`);
    const num = (name) => Math.max(0, Number(form.elements[name].value) || 0);
    let used = false;

    const update = () => {
      let customers, spend;
      if (form.dataset.mode === "jobs") {
        // Trades: missed calls a week x share you'd have won x job value.
        spend = num("job");
        customers = num("missed") * 4.33 * (num("close") / 100);
      } else {
        spend = num("spend");
        customers = num("visitors") * Math.max(0, GOOD_RATE - Number(form.elements.site.value));
      }
      const monthly = customers * spend;

      out("customers").textContent = (customers < 10 ? Math.round(customers * 10) / 10 : Math.round(customers)).toLocaleString("en-US");
      out("monthly").textContent = money(monthly);
      out("yearly").textContent = money(monthly * 12);
      out("breakeven").textContent = spend > 0 && form.dataset.mode === "jobs"
        ? `Our Growth plan is ${money(PLAN_PRICE)}/mo. One ${money(spend)} job covers ${(spend / PLAN_PRICE).toFixed(1).replace(/\.0$/, "")} months of it.`
        : spend > 0
        ? `Our Growth plan is ${money(PLAN_PRICE)}/mo. At ${money(spend)} a visit, it pays for itself with ${Math.ceil(PLAN_PRICE / spend)} new customers a month.`
        : "";
    };

    form.addEventListener("input", () => {
      update();
      if (!used) {
        used = true;
        track("calculator_used", { page: location.pathname });
      }
    });
    form.addEventListener("submit", (e) => e.preventDefault());
    form.querySelector("[data-calc-cta]")?.addEventListener("click", () => {
      track("generate_lead", { lead_source: "cost_calculator", page: location.pathname });
    });
    update();
  });
}
