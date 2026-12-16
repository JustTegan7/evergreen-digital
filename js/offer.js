/**
 * offer.js, the single source of truth for Evergreen plans, fees and terms.
 * Evergreen Digital · evergreendigitalco.com
 *
 * Mirrors the Evergreen Digital Agency LLC Master Services Agreement v4.0
 * (finalized December 13, 2026). Do not change prices, features or terms here
 * without owner approval, and never add something the agreement does not say.
 *
 * Used by:
 *   - js/planbuilder.js (in the browser)
 *   - scripts/build-landing-pages.mjs (writes the /websites/ pages)
 *   - tests/offer.test.mjs (fails `npm test` if any page drifts from this file)
 *
 * Change something HERE, run `npm run pages` and `npm test`. Hand-built pages
 * (index.html, trades/, game-shops/) are checked by the test, which tells you
 * exactly which line to update. *
 * Approved January 2027 implementation plan (owner decisions, Dec 2026) that
 * go beyond MSA v4.0 until the agreement is revised:
 *   - Lead CRM and routing add-on ($299/mo) retired. MSA section 4 still lists it.
 *   - POS terminals available on every plan; setup covered by the website setup fee.
 */

export const PLANS = {
  basic: { key: "basic", name: "Basic", fee: 50, setup: 1000, maxPages: 10, headline: "Get online.", blurb: "A professional, reliable online presence without managing your own website." },
  growth: { key: "growth", name: "Growth", fee: 150, setup: 1500, maxPages: null, headline: "Get discovered.", blurb: "Better local visibility, more leads and more customers." },
  elite: { key: "elite", name: "Elite", fee: 350, setup: 2000, maxPages: null, headline: "Grow your business.", blurb: "An ongoing digital and marketing partner." },
};

export const PLAN_ORDER = ["basic", "growth", "elite"];

/**
 * MSA section 1, row by row. true = included, false = not included,
 * a string = included with that wording (shown as the item for that plan).
 */
export const FEATURE_ROWS = [
  { id: "pages", label: "Standard website pages", basic: "Up to 10 standard website pages", growth: "Unlimited standard website pages*", elite: "Unlimited standard website pages*" },
  { id: "build", label: "Custom responsive website", basic: true, growth: true, elite: true },
  { id: "forms", label: "Contact forms", basic: true, growth: true, elite: true },
  { id: "social", label: "Social links and maps", basic: true, growth: true, elite: true },
  { id: "hosting", label: "Managed hosting", basic: true, growth: true, elite: true },
  { id: "ssl", label: "SSL certificate", basic: true, growth: true, elite: true },
  { id: "backups", label: "Daily backups", basic: true, growth: true, elite: true },
  { id: "uptime", label: "Uptime monitoring", basic: true, growth: true, elite: true },
  { id: "security", label: "Security monitoring", basic: true, growth: true, elite: true },
  { id: "updates", label: "Routine content updates", basic: "Routine content updates (30 min/mo)", growth: "Routine content updates (1 hr/mo)", elite: "Routine content updates (2 hrs/mo)" },
  { id: "maintenance", label: "Website maintenance", basic: true, growth: true, elite: true },
  { id: "domain", label: "Domain connection", basic: true, growth: true, elite: true },
  { id: "seo", label: "Foundational on-page SEO", basic: true, growth: true, elite: true },
  { id: "ga", label: "Google Analytics", basic: true, growth: true, elite: true },
  { id: "gsc", label: "Google Search Console", basic: true, growth: true, elite: true },
  { id: "localseo", label: "Local SEO", basic: false, growth: true, elite: true },
  { id: "reports", label: "Monthly performance reports", basic: false, growth: true, elite: true },
  { id: "gbpsetup", label: "Google Business Profile setup", basic: false, growth: true, elite: true },
  { id: "booking", label: "Standard booking integration", basic: false, growth: true, elite: true },
  { id: "gbpmgmt", label: "Google Business Profile management", basic: false, growth: false, elite: true },
  { id: "revmon", label: "Review monitoring", basic: false, growth: false, elite: true },
  { id: "revresp", label: "Review responses", basic: false, growth: false, elite: true },
  { id: "revgen", label: "Review generation", basic: false, growth: false, elite: true },
  { id: "smm", label: "Social media management", basic: false, growth: false, elite: "Social media management (custom scope)" },
  { id: "calendar", label: "Content calendar", basic: false, growth: false, elite: "Content calendar (custom scope)" },
  { id: "email", label: "Email marketing", basic: false, growth: false, elite: "Email marketing (custom scope)" },
  { id: "ads", label: "Advertising management", basic: false, growth: false, elite: "Advertising management (custom scope)" },
  { id: "support", label: "Support", basic: "Email support", growth: "Priority email support", elite: "Priority email and phone support" },
];

export const PAGES_NOTE = "*Unlimited pages means standard website pages within the agreed scope, not unlimited custom development.";
export const CUSTOM_SCOPE_NOTE = "Elite marketing deliverables are defined in each client's order form.";

const cell = (row, key) => (row[key] === true ? row.label : row[key] || null);

/** Everything a plan includes, in MSA order. */
export const fullFeatureList = (key) => FEATURE_ROWS.map((r) => cell(r, key)).filter(Boolean);

/** What a plan adds over the plan below it (a row it newly includes, or words that change). */
export const addedFeatures = (key) => {
  const i = PLAN_ORDER.indexOf(key);
  if (i <= 0) return fullFeatureList(key);
  const prev = PLAN_ORDER[i - 1];
  return FEATURE_ROWS.filter((r) => cell(r, key) && cell(r, key) !== cell(r, prev)).map((r) => cell(r, key));
};

/** Card list: Basic in full, then "Everything in X" plus what is new. */
export const featureList = (key) => {
  const i = PLAN_ORDER.indexOf(key);
  return i <= 0 ? fullFeatureList(key) : [`Everything in ${PLANS[PLAN_ORDER[i - 1]].name}`, ...addedFeatures(key)];
};

/**
 * MSA section 4. fee: null means custom quote. included: plans where it is
 * already part of the package (never charge twice). pctOfSales: share of
 * processed sales on top of the monthly fee.
 */
export const ADDONS = [
  { id: "sms", name: "SMS and email marketing", fee: 149, note: "Elite includes email marketing as defined in your order form" },
  { id: "rep", name: "Reputation management", fee: 149, included: ["elite"] },
  { id: "ads", name: "Google Ads management", fee: 350, note: "Excludes ad spend, which is billed by Google" },
  { id: "shop", name: "eCommerce storefront", fee: 149, pctOfSales: 2.5, note: "Plus 2.5% of processed sales" },
  { id: "portal", name: "Custom business portal", fee: 199, from: true, note: "Starting price, final price set by scope" },
  { id: "photo", name: "Photography and video", fee: null },
  { id: "dev", name: "Advanced custom development", fee: null },
];

// Owner-approved Jan 2027 plan. Available on every plan. Rented, not purchased:
// Evergreen keeps ownership and the client returns the device on cancellation.
// Initial installation and configuration are covered by the website setup fee
// within agreed scope. Per device per month. Key `basic` = Regular terminal.
export const POS = { basic: 20, smart: 30 };
export const POS_NAMES = { basic: "Regular POS terminal", smart: "Smart POS terminal" };

export const TERMS = {
  monthToMonth: true, // every plan
  splitTerms: [3, 6, 12], // optional, setup fee only, no interest or financing fees
  subscriptionStarts: "launch", // website subscription billing begins only at launch
  // Owner-approved Dec 15, 2026; not yet in MSA v4.0. Plan fee only, not setup or add-ons.
  prepayMonthsPaid: 10,
  launchEstimate: "one to two weeks after signing, payment and receipt of your content and approvals",
};

/** Setup fee split into n monthly payments: the first n-1 are rounded to cents, the last absorbs rounding. */
export function installments(setup, n) {
  if (!n || n <= 1) return { each: setup, last: setup, n: 1 };
  const each = Math.round((setup / n) * 100) / 100;
  const last = Math.round((setup - each * (n - 1)) * 100) / 100;
  return { each, last, n };
}

// MSA section 5. Price = reference monthly rate x months.
export const BUYOUT = { monthsBefore12: 12, monthsAfter12: 6, migrationFee: 500 };
export const buyoutPrice = (key, after12) => PLANS[key].fee * (after12 ? BUYOUT.monthsAfter12 : BUYOUT.monthsBefore12);

// MSA section 6.
export const COMMUNITY = {
  endsOn: "2027-01-31",
  endsLabel: "January 31, 2027",
  freeMonths: 12,
  domainContribution: 20,
  audience: ["Nonprofits", "Charities", "Approved small businesses"],
};

// Offerings that were retired, or terms that are not in the MSA. The test
// fails if any of these appear on a page or in site JS.
export const RETIRED = [
  "Competitor monitoring",
  "AI Receptionist",
  "(ACH)",
  "Extra Edit Time",
  "1 campaign/mo",
  "Juniper or Grove included",
  "included with Growth and Elite",
  "Included with Growth and Elite",
  "Reputation Monitoring",
  "Lead CRM", // retired Jan 2027 plan; Grove is sold separately
  "2 to 3 weeks",
  "2–3 weeks",
  "plans from $30",
  "social management",
  "Basic POS terminal", // now "Regular POS terminal" (avoids clashing with the Basic plan)
];

/* ── Ready-made copy ──────────────────────────────────────────────────────── */

export const money = (n) => "$" + (Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const low = PLANS[PLAN_ORDER[0]];
const high = PLANS[PLAN_ORDER[PLAN_ORDER.length - 1]];
const terms = TERMS.splitTerms.join(", ").replace(/, (\d+)$/, ", or $1");

export const COPY = {
  from: `${money(low.fee)}/mo`, // "$50/mo"
  fromFee: money(low.fee),
  feeRange: `${money(low.fee)} to ${money(high.fee)} a month`,
  setupRange: `${money(low.setup)} to ${money(high.setup)}`,
  termLine: "Month-to-month",
  termSentence: `Every plan is month-to-month. Want to spread out the setup fee? Choose an optional ${terms}-month term and split it into monthly payments with no interest or financing fees.`,
  splitSentence: `You can split the setup fee over an optional ${terms}-month term with no interest or financing fees.`,
  prepaySentence: "Prepay a full year of your plan and get 12 months for the price of 10.",
  billingSentence: "Your monthly subscription starts only when your website launches.",
  launchSentence: `Most sites launch ${TERMS.launchEstimate}. We give you an estimate up front, not a guaranteed date.`,
};
