/**
 * campaign-config.js, the ONE place to edit the Evergreen Community Initiative.
 * Used by the browser (js/campaign.js) and by scripts/build-community.mjs,
 * which regenerates /community/index.html. After editing, run: npm run community
 *
 * Dates are Pacific Time. Use an explicit offset (-08:00 in winter PST,
 * -07:00 in summer PDT). The campaign state (upcoming, open, closed) is
 * computed from these two timestamps, so nothing else needs to change when
 * the window closes.
 *
 * Terms follow MSA v4.0 section 6 (Community website promotion). The slot
 * count is an Evergreen choice, not in the MSA; confirm before changing.
 */
export const CAMPAIGN = {
  id: "community-2026",
  name: "Evergreen Community Initiative",
  headline: "Helping those who help others grow.",
  timeZone: "America/Los_Angeles",
  opensAt: "2026-12-14T00:00:00-08:00",
  closesAt: "2027-01-31T23:59:59-08:00",
  slots: 3,
  path: "/community/",
  // Every lead form posts to /api/lead, which sends it to Grove (Unclaimed
  // leads) and emails a thank-you. form_placement tells the forms apart.
  formEndpoint: "/api/lead",
  nextUrl: "https://www.evergreendigitalco.com/thank-you.html",
  // What each selected organization receives (MSA section 6). Do not add
  // anything the agreement does not say.
  terms: [
    "Free Basic website setup",
    "Free Basic subscription for 12 months from launch",
    "Managed hosting and all standard Basic features",
    "Use your own domain, or make a one-time $20 domain contribution if we provide one",
    "After 12 months, Basic is $50/month only if you choose to continue. Nothing converts to paid automatically.",
    "No setup balance and no required buyout if you cancel",
    "Optional add-ons and third-party costs are not included",
  ],
  eligibility: "Nonprofits, charities and approved small businesses.",
  closedMessage:
    "Applications for the Evergreen Community Initiative are now closed. Thank you to everyone who applied. If you are a nonprofit that would like a website, you can still get in touch.",
  upcomingMessage: "Applications open soon.",
};

/** "December 14 to 27, 2026", or "December 14, 2026 to January 31, 2027" when the window spans months or years. */
export function campaignWindowText(c = CAMPAIGN) {
  const f = (iso, o) => new Intl.DateTimeFormat("en-US", { timeZone: c.timeZone, ...o }).format(new Date(iso));
  const [oy, cy] = [f(c.opensAt, { year: "numeric" }), f(c.closesAt, { year: "numeric" })];
  const [om, cm] = [f(c.opensAt, { month: "long" }), f(c.closesAt, { month: "long" })];
  if (oy !== cy) return `${f(c.opensAt, { month: "long", day: "numeric", year: "numeric" })} to ${f(c.closesAt, { month: "long", day: "numeric", year: "numeric" })}`;
  if (om !== cm) return `${f(c.opensAt, { month: "long", day: "numeric" })} to ${f(c.closesAt, { month: "long", day: "numeric" })}, ${cy}`;
  return `${f(c.opensAt, { month: "long", day: "numeric" })} to ${f(c.closesAt, { day: "numeric" })}, ${cy}`;
}

