/* build-community.mjs, writes /community/index.html from js/campaign-config.js.
   Run: npm run community   (after editing dates or terms in the config)
   The page is static so search engines and no-JS visitors see the terms.
   js/campaign.js shows the right block (upcoming, open, closed) from the clock. */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAMPAIGN as C } from "../js/campaign-config.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.evergreendigitalco.com";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const f = (iso, o) => new Intl.DateTimeFormat("en-US", { timeZone: C.timeZone, ...o }).format(new Date(iso));
const md = { month: "long", day: "numeric" };
const windowText = `${f(C.opensAt, md)} to ${f(C.closesAt, { day: "numeric" })}, ${f(C.closesAt, { year: "numeric" })}`;
const url = SITE + C.path;
const title = `${C.name} | Free Websites for Nonprofits | Evergreen Digital`;
const desc = `Evergreen Digital is building free websites for ${C.slots} nonprofit and charitable organizations in Snohomish County and beyond. Applications ${windowText}, Pacific Time.`;

const terms = C.terms.map((t) => `          <li>${esc(t)}</li>`).join("\n");
const phone = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" width="15" height="15"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/></svg>';
const feats = ["Online donations", "Volunteer sign-up", "Event calendar", "Contact form", "Newsletter sign-up", "Blog or news updates"]
  .map((x, i) => `<label><input type="checkbox" name="desired_features" value="${esc(x)}" /> ${esc(x)}</label>`).join("\n              ");

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${url}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:image" content="${SITE}/assets/og-image.png" />
    <meta property="og:site_name" content="Evergreen Digital" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" type="image/svg+xml" href="/assets/icons/favicon.svg" />
    <link rel="preload" as="font" type="font/woff2" href="/assets/fonts/instrument-serif-latin-400-normal.woff2" crossorigin />
    <link rel="preload" as="font" type="font/woff2" href="/assets/fonts/manrope-latin-500-normal.woff2" crossorigin />
    <link rel="stylesheet" href="/css/styles.css" />
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-X0JSYKGG8L"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag() { dataLayer.push(arguments); }
      gtag("js", new Date());
      gtag("config", "G-X0JSYKGG8L");
    </script>
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <nav class="nav" id="main-nav" aria-label="Main navigation">
      <a href="/" class="nav__logo" aria-label="Evergreen Digital, Home">
        <img src="/assets/brand/logo.svg" alt="Evergreen Digital" width="160" height="36" />
      </a>
      <div class="nav__links" id="nav-links">
        <a href="/#audit">Free Site Check</a>
        <a href="/#specialties">Specialties</a>
        <a href="/#services">Packages</a>
        <a href="/websites/">Industries</a>
      </div>
      <div class="nav__actions">
        <a class="nav__phone" href="tel:+12532545368" aria-label="Call Evergreen Digital at (253) 254-5368">${phone}<span class="nav__phone-num">(253) 254-5368</span></a>
        <a class="nav__cta" href="/#contact">Book a Free Call →</a>
      </div>
    </nav>

    <main id="main">
      <header class="cm-hero">
        <div class="cm-wrap">
          <p class="section-label">${esc(C.name)}</p>
          <h1>Helping those who <em>help others</em> grow.</h1>
          <p>${esc(C.eligibility)} Each selected organization receives a website designed and built by Evergreen Digital at no cost.</p>
          <p class="cm-status" data-campaign-show="upcoming" hidden>Applications open <span data-campaign="opens">${f(C.opensAt, md)}</span></p>
          <p class="cm-status" data-campaign-show="open" hidden>Applications open now, close <span data-campaign="closes">${f(C.closesAt, md)}</span> (Pacific)</p>
          <p class="cm-status cm-status--closed" data-campaign-show="closed" hidden>Applications closed</p>
          <p class="cm-status" data-campaign-fallback>Applications ${windowText}, Pacific Time</p>
        </div>
      </header>

      <section class="cm-wrap cm-split" aria-label="What is included">
        <div>
          <p class="section-label">What is included</p>
          <h2>Three organizations. One full website each.</h2>
        </div>
        <div>
          <ul class="cm-terms">
${terms}
          </ul>
          <p class="cm-note">Hosting after the first year is optional and follows our standard plans. Final terms are confirmed with each selected organization before work begins. Applying does not guarantee selection.</p>
        </div>
      </section>

      <section class="cm-apply" id="apply" aria-label="Apply">
        <div class="cm-wrap">
          <p class="section-label">Apply</p>
          <h2>Tell us about your organization.</h2>

          <div data-campaign-show="upcoming" hidden>
            <p>Applications open <strong data-campaign="opens">${f(C.opensAt, md)}</strong> and close <strong data-campaign="closes">${f(C.closesAt, md)}</strong>, Pacific Time. Check back then, or <a href="/#contact">contact us</a> with questions.</p>
          </div>

          <div class="cm-closed" data-campaign-show="closed" hidden>
            <p>${esc(C.closedMessage)}</p>
            <a class="btn-primary" href="/#contact">Contact us</a>
          </div>

          <form class="cm-form" data-campaign-show="open" data-campaign-form action="${C.formEndpoint}" method="POST" hidden>
            <input type="hidden" name="_subject" value="Community Initiative application" />
            <input type="hidden" name="_next" value="${C.nextUrl}" />
            <input type="hidden" name="form_type" value="community-application" />
            <input type="hidden" name="campaign" value="${C.id}" />
            <input class="cm-hp" type="text" name="_gotcha" tabindex="-1" autocomplete="off" aria-hidden="true" />

            <p class="cm-warn">Please do not include bank details, tax ID numbers, donor information or other sensitive financial information in this form.</p>

            <div class="cm-row">
              <div><label class="cm-label" for="org">Organization name</label><input type="text" id="org" name="organization" required autocomplete="organization" /></div>
              <div><label class="cm-label" for="site">Current website <span class="cm-hint">Leave blank if you do not have one.</span></label><input type="url" id="site" name="website" placeholder="https://" /></div>
            </div>
            <div class="cm-row">
              <div><label class="cm-label" for="cname">Contact name</label><input type="text" id="cname" name="contact_name" required autocomplete="name" /></div>
              <div><label class="cm-label" for="role">Your role</label><input type="text" id="role" name="contact_role" /></div>
            </div>
            <div class="cm-row">
              <div><label class="cm-label" for="cemail">Email</label><input type="email" id="cemail" name="email" required autocomplete="email" /></div>
              <div><label class="cm-label" for="cphone">Phone <span class="cm-hint">Optional</span></label><input type="tel" id="cphone" name="phone" autocomplete="tel" /></div>
            </div>
            <div>
              <label class="cm-label" for="status">Charitable status</label>
              <select id="status" name="charitable_status" required>
                <option value="">Select one</option>
                <option>Registered 501(c)(3) public charity</option>
                <option>Other registered nonprofit</option>
                <option>Fiscally sponsored</option>
                <option>Application for status in progress</option>
                <option>Other community or charitable organization</option>
              </select>
            </div>
            <div><label class="cm-label" for="mission">Your mission <span class="cm-hint">Who do you serve and how?</span></label><textarea id="mission" name="mission" required></textarea></div>
            <div><label class="cm-label" for="challenges">Current website challenges <span class="cm-hint">What is not working today, or what is missing?</span></label><textarea id="challenges" name="website_challenges" required></textarea></div>
            <fieldset>
              <legend>Desired features</legend>
              <div class="cm-checks">
              ${feats}
              </div>
            </fieldset>
            <div><label class="cm-label" for="other">Anything else we should know <span class="cm-hint">Optional</span></label><textarea id="other" name="additional_notes"></textarea></div>
            <label class="cm-consent"><input type="checkbox" name="consent" value="yes" required /> <span>I am authorized to apply for this organization, and I agree that Evergreen Digital may contact me about this application. See our <a href="/privacy-policy.html">privacy policy</a>.</span></label>
            <div><button class="btn-primary" type="submit">Submit application →</button></div>
          </form>
        </div>
      </section>
    </main>

    <footer class="footer" role="contentinfo">
      <div class="footer__brand">
        <img src="/assets/brand/logo-light.svg" alt="Evergreen Digital" width="130" height="28" />
      </div>
      <p class="footer__copy">© 2026 Evergreen Digital LLC · Built for local business.<br /><span class="footer__area">Serving Everett, Mill Creek, Lynnwood, Bothell, Marysville, Edmonds, Snohomish &amp; all of Snohomish County, WA</span></p>
      <nav class="footer__links" aria-label="Footer navigation">
        <a href="/#services">Packages</a>
        <a href="/#contact">Contact</a>
        <a href="/privacy-policy.html">Privacy Policy</a>
      </nav>
    </footer>
    <script type="module" src="/js/landing.js"></script>
  </body>
</html>
`;
mkdirSync(join(ROOT, "community"), { recursive: true });
writeFileSync(join(ROOT, "community", "index.html"), html);
console.log("Wrote /community/index.html, window:", windowText);
