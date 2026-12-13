/**
 * campaign.js, Evergreen Community Initiative state, announcement bar and
 * placeholders. Safe to load on every page. State comes from the clock in
 * Pacific Time terms (the timestamps in campaign-config.js carry the offset).
 *
 * Markup hooks:
 *   [data-campaign-show="open upcoming closed"]  visible only in those states
 *   [data-campaign="window" | "opens" | "closes" | "slots"]  filled with text
 */
import { CAMPAIGN } from "./campaign-config.js";

export function getCampaignState(now = new Date()) {
  const t = now.getTime();
  if (t < Date.parse(CAMPAIGN.opensAt)) return "upcoming";
  if (t <= Date.parse(CAMPAIGN.closesAt)) return "open";
  return "closed";
}

const fmt = (iso, opts) =>
  new Intl.DateTimeFormat("en-US", { timeZone: CAMPAIGN.timeZone, ...opts }).format(new Date(iso));

export function campaignText() {
  const md = { month: "long", day: "numeric" };
  return {
    opens: fmt(CAMPAIGN.opensAt, md),
    closes: fmt(CAMPAIGN.closesAt, md),
    window:
      fmt(CAMPAIGN.opensAt, md) + " to " + fmt(CAMPAIGN.closesAt, { day: "numeric" }) + ", " +
      fmt(CAMPAIGN.closesAt, { year: "numeric" }),
    slots: String(CAMPAIGN.slots),
  };
}

function addBar() {
  if (document.querySelector(".campaign-bar")) return;
  const text = campaignText();
  const bar = document.createElement("div");
  bar.className = "campaign-bar";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Announcement");
  bar.innerHTML =
    '<p class="campaign-bar__text"><span class="campaign-bar__tag">' + CAMPAIGN.name + "</span> " +
    "Free websites for " + text.slots + " nonprofits. Apply by " + text.closes + ' (Pacific). ' +
    '<a href="' + CAMPAIGN.path + '">Apply now</a></p>';
  document.body.prepend(bar);
  document.body.classList.add("has-campaign-bar");
}

export function initCampaign() {
  const state = getCampaignState();
  const text = campaignText();
  document.documentElement.dataset.campaign = state;

  document.querySelectorAll("[data-campaign-show]").forEach((el) => {
    el.hidden = !el.dataset.campaignShow.split(/\s+/).includes(state);
  });
  document.querySelectorAll("[data-campaign]").forEach((el) => {
    const v = text[el.dataset.campaign];
    if (v) el.textContent = v;
  });

  document.querySelectorAll("[data-campaign-fallback]").forEach((el) => (el.hidden = true));
  if (state === "open") addBar();

  // Block a late submit if the page was left open past the deadline.
  const form = document.querySelector("[data-campaign-form]");
  if (form) {
    form.addEventListener("submit", (e) => {
      if (getCampaignState() !== "open") {
        e.preventDefault();
        initCampaign();
        return;
      }
      if (typeof gtag === "function") {
        gtag("event", "generate_lead", { lead_source: "community_application", campaign: CAMPAIGN.id });
      }
    });
  }
}

initCampaign();
