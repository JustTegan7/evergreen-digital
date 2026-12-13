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
 * DRAFT TERMS: pending Tegan's approval. Do not publish before sign-off.
 */
export const CAMPAIGN = {
  id: "community-2026",
  name: "Evergreen Community Initiative",
  headline: "Helping those who help others grow.",
  timeZone: "America/Los_Angeles",
  opensAt: "2026-12-14T00:00:00-08:00",
  closesAt: "2026-12-27T23:59:59-08:00",
  slots: 3,
  path: "/community/",
  // Same Formspree endpoint as the contact form. Submissions carry form_type
  // so they can be told apart. Swap for a dedicated form id if you create one.
  formEndpoint: "https://formspree.io/f/mzdjabqr",
  nextUrl: "https://www.evergreendigitalco.com/thank-you.html",
  // What each selected organization receives. Edit freely.
  terms: [
    "Free website design and development",
    "Up to five pages",
    "Two rounds of revisions",
    "Integration with your donation platform",
    "Contact and volunteer forms",
    "First year of hosting donated, subject to final owner approval",
  ],
  eligibility: "Nonprofit and charitable organizations serving their community. We select three.",
  closedMessage:
    "Applications for the Evergreen Community Initiative are now closed. Thank you to everyone who applied. If you are a nonprofit that would like a website, you can still get in touch.",
  upcomingMessage: "Applications open soon.",
};
