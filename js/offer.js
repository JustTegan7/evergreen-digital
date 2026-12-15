/**
 * offer.js, the single source of truth for Evergreen plans, fees and terms.
 * Evergreen Digital · evergreendigitalco.com
 *
 * Used by:
 *   - js/planbuilder.js and js/calc.js (in the browser)
 *   - scripts/build-landing-pages.mjs (writes the /websites/ pages)
 *   - tests/offer.test.mjs (fails `npm test` if any page drifts from this file)
 *
 * Change a price or term HERE, run `npm run pages`, then `npm test`.
 * Hand-built pages (index.html, trades/, game-shops/) are checked by the test,
 * so the test tells you exactly which line to update.
 *
 * Must match the signed client agreement (Schedule A). Do not change prices
 * or terms here without owner approval.
 */

export const PLANS = {
  basic: { key: "basic", name: "Basic", fee: 50, setup: 1000, editMinutes: 30, maxPages: 10 },
  growth: { key: "growth", name: "Growth", fee: 150, setup: 1500, editMinutes: 60 },
  elite: { key: "elite", name: "Elite", fee: 350, setup: 2000, editMinutes: 120 },
};

export const PLAN_ORDER = ["basic", "growth", "elite"];

// What each plan includes, in the order shown on the homepage plan cards
// (index.html .pkg-card__features) and the plan builder summary.
// `inherits` is the plan whose features this one also includes.
// npm test fails if the cards or the builder drift from this list.
export const FEATURES = {
  basic: {
    inherits: null,
    items: [
      "Custom design, up to 10 pages",
      "Mobile responsive build + contact form",
      "Managed hosting, SSL & renewal",
      "Daily backups & uptime monitoring",
      "Content edits (30 min/mo)",
      "Security & CMS updates",
      "Monthly check-in from our team",
      "Google Business Profile setup",
      "On-page SEO foundations",
      "Google Analytics setup",
    ],
  },
  growth: {
    inherits: "basic",
    items: [
      "Content edits (1 hr/mo)",
      "Google Business Profile management",
      "Local SEO management",
      "Review monitoring & response",
      "Automated review requests",
      "Monthly performance report",
      "Juniper or Grove included",
      "Helcim POS available",
      "Priority email support",
    ],
  },
  elite: {
    inherits: "growth",
    items: [
      "Content edits (2 hrs/mo)",
      "Email marketing (1 campaign/mo)",
      "Phone + priority support",
    ],
  },
};

// Card list for a plan: "Everything in X" first when it builds on another plan.
export const featureList = (key) => {
  const f = FEATURES[key];
  return f.inherits ? [`Everything in ${PLANS[f.inherits].name}`, ...f.items] : [...f.items];
};

// included: plan keys where the add-on costs nothing extra
export const ADDONS = [
  { id: "sms", name: "SMS + Email Marketing", fee: 149, setup: 300, note: "Email is included with Elite" },
  { id: "rep", name: "Reputation Monitoring", fee: 99, setup: 150, included: ["growth", "elite"] },
  { id: "social", name: "Social Media Management (2 platforms)", fee: 399, setup: 300, note: "+$100/mo per extra platform", extraPlatformFee: 100 },
  { id: "ads", name: "Google Ads Management", fee: 350, setup: 500, note: "Ad spend billed by Google" },
  { id: "shop", name: "eCommerce Storefront", fee: 149, setup: 500, note: "Plus 1% of sales" },
  { id: "portal", name: "Custom Business Portal (from)", fee: 199, setup: 500, note: "Final price quoted by scope" },
  { id: "juniper", name: "Juniper (booking, storefront, staff)", fee: 69, included: ["growth", "elite"], includedSeats: 10, extraSeatFee: 5 },
  { id: "grove", name: "Grove (CRM)", fee: 39, included: ["growth", "elite"], includedSeats: 5, extraSeatFee: 9 },
];

// Helcim POS hardware, Growth and Elite only, per device per month
export const POS = { reader: 20, terminal: 30 };

export const TERMS = {
  monthToMonth: true, // every plan
  splitTerms: [3, 6, 12], // optional term, only to split the setup fee
  prepayMonthsPaid: 10, // prepay a year, pay 10 months of plan fee
  achDiscount: 0.02, // setup paid in full and annual prepay only
};

// Offerings that were retired. The test fails if any of these reappear.
export const RETIRED = ["Competitor monitoring", "AI Receptionist", "Lead CRM + Routing"];

/* ── Ready-made copy ──────────────────────────────────────────────────────── */

export const money = (n) => "$" + Math.round(n).toLocaleString("en-US");

const low = PLANS[PLAN_ORDER[0]];
const high = PLANS[PLAN_ORDER[PLAN_ORDER.length - 1]];
const terms = TERMS.splitTerms.join(", ").replace(/, (\d+)$/, ", or $1");

export const COPY = {
  from: `${money(low.fee)}/mo`, // "$50/mo"
  fromFee: money(low.fee),
  feeRange: `${money(low.fee)} to ${money(high.fee)} a month`,
  setupRange: `${money(low.setup)} to ${money(high.setup)}`,
  termLine: "Month-to-month",
  termSentence: `Every plan is month-to-month. Want to spread out the setup fee? Choose an optional ${terms}-month term and split it into equal payments with no interest.`,
  splitSentence: `You can split the setup fee over an optional ${terms}-month term with no interest.`,
};
