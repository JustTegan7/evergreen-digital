/* schema.js, the client onboarding questions as plain data.
   No DOM, no network, no dependencies, so the browser and the server share one definition.
   Rules that act on this data live in validate.js.

   Field keys
     id        saved name, unique across the whole form
     type      text | textarea | email | emails | tel | url | domain | date | single | multi | list | files | check
     req       true when required (only counts while the field is showing)
     when      condition for showing the field (see visible() in validate.js)
     short     clearer name for the team's follow-up list
     unsure    label of an explicit "not sure" choice, saved as { unknown: true } and flagged for review
     pub       "public"  = meant for the website
               "private" = only for the Evergreen team
   Option keys
     flag      choosing it creates a follow-up item for the Evergreen team
     alone     cannot be combined with other choices

   Change SCHEMA_VERSION whenever an id, type or option value changes. */

export const SCHEMA_VERSION = "2026-12-1";

export const MAX = { text: 200, textarea: 4000, list: 40, files: 60 };
export const HELP = "Not sure, I need help";

/* ── Small builders ── */
const o = (value, label, extra = {}) => ({ value, label, ...extra });
const f = (type) => (id, label, extra = {}) => ({ id, type, label, ...extra });
const text = f("text"), area = f("textarea"), email = f("email"), tel = f("tel"), url = f("url");
const single = (id, label, options, extra = {}) => ({ id, type: "single", label, options, ...extra });
const multi = (id, label, options, extra = {}) => ({ id, type: "multi", label, options, ...extra });
const list = (id, label, itemName, fields, extra = {}) => ({ id, type: "list", label, itemName, fields, ...extra });
const files = (category, label, extra = {}) => ({ id: "files_" + category, type: "files", category, label, ...extra });
const is = (field, ...values) => ({ field, in: values });
const R = { req: true };
const PUB = { pub: "public" };
const PRIV = { pub: "private" };
const UNSURE = o("unsure", "Not sure yet", { flag: true, alone: true });
const YES_NO = [o("yes", "Yes"), o("no", "No"), UNSURE];

/* ── Shared conditions ── */
const HAS_SITE = is("siteStatus", "yes");
const GAME = is("industry", "game");
const SELLS = is("industry", "game", "retail");
const feature = (key) => ({ any: [is("features", key), { scope: key }] });

export const FEATURES = [
  o("contact_form", "Contact or quote form"),
  o("booking", "Appointment booking"),
  o("store", "Online store"),
  o("events", "Events calendar"),
  o("newsletter", "Email newsletter signup"),
  o("integration", "Connect other software I already use"),
];

const TIMEZONES = ["Pacific", "Mountain", "Arizona", "Central", "Eastern", "Alaska", "Hawaii"].map((z) => o(z.toLowerCase(), z));

const LOCATION_FIELDS = [
  text("name", "Location name", { ...R, ...PUB, placeholder: "Main shop" }),
  single("address", "How should this address appear?", [
    o("public", "Show the full address"),
    o("city", "Show only the city"),
    o("hidden", "Keep it off the website"),
  ], { ...R, help: "Home-based? Choose city only or keep it off. You won't be asked for a street address." }),
  text("street", "Street address", { ...R, ...PUB, when: is("address", "public"), autocomplete: "street-address" }),
  text("suite", "Suite or unit", { ...PUB, when: is("address", "public") }),
  text("city", "City", { ...R, autocomplete: "address-level2" }),
  text("state", "State or region", { ...R, autocomplete: "address-level1" }),
  text("postal", "ZIP or postal code", { ...R, ...PUB, when: is("address", "public"), autocomplete: "postal-code" }),
  text("country", "Country", { placeholder: "United States" }),
  tel("phone", "Phone for this location, if different", PUB),
  email("email", "Email for this location, if different", PUB),
  url("maps", "Google Maps link", PUB),
  single("timezone", "Time zone", TIMEZONES, { as: "select" }),
  { id: "hours", type: "hours", label: "Weekly hours", ...PUB, help: "Open past midnight? Turn on \"Closes the next day\"." },
  area("holidayHours", "Holiday or special hours", PUB),
  area("visitNotes", "Parking, entrance, accessibility or walk-in notes", PUB),
];

/* ── The eight steps ──
   Each step has groups. An optional group is folded until opened. */
export const STEPS = [
  {
    id: "business", title: "Business details", intro: "The basics, spelled the way you want customers to see them.",
    groups: [
      { title: "Your business", fields: [
        text("businessName", "Business name", { ...R, ...PUB, help: "Exact spelling, as it should appear on your site.", autocomplete: "organization" }),
        single("industry", "What kind of business is it?", [
          o("game", "Game or hobby store"), o("retail", "Retail, boutique or gift shop"), o("salon", "Salon, barber or spa"),
          o("trades", "Trades or home services"), o("restaurant", "Restaurant, cafe or bar"), o("nonprofit", "Nonprofit, church or charity"),
          o("professional", "Professional services"), o("other", "Something else"),
        ], { ...R, as: "select" }),
        text("specialty", "Tell us what kind", { when: is("industry", "other", "professional") }),
        area("description", "What does your business do?", { ...R, help: "Two or three sentences is plenty." }),
        text("tagline", "Tagline or slogan", PUB),
      ] },
      { title: "Your main contact", note: "Only the Evergreen team sees this. It is never published.", fields: [
        text("contactName", "Your name", { ...R, ...PRIV, autocomplete: "name" }),
        email("contactEmail", "Your email", { ...R, ...PRIV, autocomplete: "email" }),
        text("contactRole", "Your role", PRIV),
        tel("contactPhone", "Your phone", { ...PRIV, autocomplete: "tel" }),
        single("contactPreference", "Best way to reach you", [o("email", "Email"), o("call", "Phone call"), o("text", "Text message")], PRIV),
        text("contactTimes", "Best time to reach you", PRIV),
      ] },
      { title: "How customers reach you", note: "This goes on your website.", fields: [
        tel("publicPhone", "Public phone number", PUB),
        email("publicEmail", "Public email", PUB),
        url("publicContactPage", "Contact page you already use", PUB),
        { id: "noPublicContact", type: "check", label: "I don't have a public phone or email yet. Please help me decide.", flag: true },
      ] },
      { title: "Approvals, inquiries and legal name", optional: true, fields: [
        text("approverName", "Final approver, if it isn't you", PRIV),
        email("approverEmail", "Final approver's email", PRIV),
        { id: "inquiryEmails", type: "emails", label: "Where should website inquiries be sent?", ...PRIV, help: "Separate more than one email with commas." },
        text("inquiryOwner", "Who handles inquiries?", PRIV),
        text("legalName", "Legal or DBA name, if different", { ...PRIV, help: "We won't publish this unless you ask us to." }),
      ] },
    ],
  },
  {
    id: "vision", title: "Website vision", intro: "This is what your designer works from, so plain honest answers help most.",
    groups: [
      { title: "Your website today", fields: [
        single("siteStatus", "Do you have a website now?", [o("yes", "Yes"), o("no", "No"), o("building", "It's under construction"), UNSURE], R),
        url("siteUrl", "Website address", { ...R, when: HAS_SITE }),
        url("draftUrl", "Link to the unfinished site, if there is one", { when: is("siteStatus", "building") }),
        area("currentLikes", "What do you like about your current website?", { ...R, when: HAS_SITE, unsure: "Nothing, or not sure", help: "Think about the look, colors, fonts, menus, wording, features, booking or shopping." }),
        area("currentDislikes", "What don't you like about your current website?", { ...R, when: HAS_SITE, unsure: "Nothing, or not sure", help: "Dated look, awkward on phones, slow, hard to find things, hard to update, missing features." }),
        single("redesignDepth", "How much should change?", [
          o("full", "A full redesign"), o("refresh", "Keep the feel, refresh it"), o("function", "Mostly improve how it works"),
          o("recommend", "Let Evergreen recommend", { flag: true }),
        ], { ...R, when: HAS_SITE }),
        area("mustStay", "What must stay the same?", { when: HAS_SITE, help: "Logo, pages, wording, photos, links or features." }),
        area("mustGo", "What should be removed, replaced or reorganized?", { when: HAS_SITE }),
        area("whyNow", "Why do you want a website now?", { ...R, when: is("siteStatus", "no", "building", "unsure"), unsure: HELP, help: "What problem should it solve, or what opportunity should it open up?" }),
      ] },
      { title: "Your new website", fields: [
        area("lookFeel", "What do you want your new website to look and feel like?", { ...R, unsure: "Please recommend a direction", help: "What should people see first? How should they feel? What first impression do you want to make?" }),
        multi("styles", "Styles that feel right", [
          o("clean", "Clean and minimal"), o("warm", "Warm and welcoming"), o("modern", "Modern and polished"), o("bold", "Bold and energetic"),
          o("classic", "Classic and timeless"), o("premium", "Elegant and premium"), o("playful", "Playful and creative"), o("community", "Community-focused"),
          o("other", "Something else"), o("recommend", "I trust your recommendation", { alone: true }),
        ]),
        text("styleOther", "Describe the style", { when: is("styles", "other") }),
        area("avoid", "Anything we should avoid?", { help: "Colors, fonts, layouts, effects, photos, or sites you dislike." }),
        multi("goals", "What should your website do for you?", [
          o("customers", "Bring in new customers"), o("trust", "Build trust"), o("bookings", "Get bookings or quote requests"), o("sales", "Sell online"),
          o("inform", "Answer common questions"), o("community", "Grow a community"), o("showcase", "Show off our work"), o("other", "Something else"), UNSURE,
        ], R),
        text("goalsOther", "Tell us the goal", { when: is("goals", "other") }),
        single("primaryAction", "What is the one thing visitors should do?", [
          o("call", "Call"), o("quote", "Ask for a quote"), o("book", "Book"), o("visit", "Visit in person"), o("shop", "Shop"),
          o("contact", "Send a message"), o("donate", "Donate"), o("view", "Look at our work"), UNSURE,
        ], R),
        area("homepagePriorities", "What matters most on the homepage?", { help: "Must-have content, sections, or the first thing people should see." }),
      ] },
      { title: "Your Evergreen demo", when: { ctx: "hasDemo" }, optional: true, fields: [
        area("demoLikes", "What did you like in the demo?"),
        area("demoChanges", "What would you change?"),
        area("demoMissing", "What was missing?"),
      ] },
      { title: "Pages and features", fields: [
        multi("pages", "Pages you want", [
          o("home", "Home"), o("about", "About"), o("offerings", "Services or products"), o("contact", "Contact"), o("gallery", "Gallery"),
          o("reviews", "Reviews"), o("faq", "FAQ"), o("booking", "Booking"), o("store", "Store"), o("events", "Events"),
          o("tradeins", "Trade-ins"), o("blog", "Blog or news"), o("team", "Team"), o("policies", "Policies"), o("custom", "Something else"),
        ], { help: "We'll check this against your plan. Choosing extra pages does not change your price." }),
        text("pagesCustom", "Which other pages?", { when: is("pages", "custom") }),
        area("aboutFacts", "For the About page: how did the business start, and what should people know?", { when: is("pages", "about") }),
        area("blogTopics", "For the blog: what would you write about, and who would write it?", { when: is("pages", "blog") }),
        multi("features", "Features you need", FEATURES, { help: "Pick any you want. Anything outside your plan goes to your project contact to talk through. It never adds a charge on its own." }),
      ] },
      { title: "Examples and inspiration", optional: true, fields: [
        list("references", "Websites you like, or competitors", "website", [
          url("url", "Website address", R),
          single("kind", "This is", [o("inspiration", "A site I like"), o("competitor", "A competitor")]),
          area("likes", "What do you like about it?"),
          area("dislikes", "What don't you like about it?"),
        ]),
        files("reference", "Upload screenshots or inspiration", { accept: "images" }),
        url("referenceLink", "Or share a private folder link", { ...PRIV, share: true }),
      ] },
      { title: "Search, timing and requirements", optional: true, fields: [
        area("searchTerms", "Services and cities you want to be found for"),
        text("languages", "Languages besides English"),
        area("accessNeeds", "Accessibility or industry rules we should know about"),
        { id: "launchDate", type: "date", label: "Target launch date", help: "We'll confirm what is realistic with you." },
        area("launchNotes", "Events or deadlines tied to the launch"),
      ] },
    ],
  },
  {
    id: "brand", title: "Brand and artwork", intro: "Send what you have. Missing pieces won't stop you from finishing.",
    groups: [
      { title: "Your logo", fields: [
        single("brandStatus", "Where is your brand today?", [
          o("complete", "Complete: logo, colors and fonts"), o("partial", "Partly there"), o("help", "I need help with it", { flag: true }), UNSURE,
        ], R),
        files("logo", "Upload your business logo", { big: true, kinds: ["Main", "Horizontal", "Stacked", "Square", "Light", "Dark", "Transparent", "Favicon"], help: "Add every version you have. A transparent PNG or a PDF works best." }),
        single("logoPlan", "How should we use your logo?", [
          o("keep", "Keep it exactly as it is"), o("alternate", "I'm sending another version"), o("help", "Help me decide", { flag: true }), o("none", "I don't have a logo", { flag: true }),
        ], R),
        url("originalsLink", "Link to original artwork (AI, EPS, SVG) or anything over 4 MB", { ...PRIV, share: true, help: "No need to convert your files. Share the folder with your project contact only, not the public." }),
      ] },
      { title: "Photos and brand files", fields: [
        files("photos", "Upload your photos", { big: true, accept: "images", kinds: ["Storefront", "Interior", "Team", "Products", "Services", "Work samples", "Main banner"], help: "Your own photos beat stock photos every time." }),
        files("brand", "Upload brand guides, palettes, fonts or graphics", { kinds: ["Brand guide", "Color palette", "Font license", "Graphics", "Partner logos"] }),
      ] },
      { title: "Words for your website", fields: [
        single("copyPlan", "Who will write the wording?", [
          o("client", "I'll provide it"), o("reuse", "Reuse my current website's wording"), o("evergreen", "Evergreen drafts it from my answers"),
          o("mix", "A mix"), UNSURE,
        ], R),
        multi("helpWanted", "I'd like help with", [o("logo", "Logo", { flag: true }), o("photos", "Photography", { flag: true }), o("copy", "Writing", { flag: true })]),
      ] },
      { title: "Colors, voice and story", optional: true, fields: [
        text("colors", "Brand colors", { placeholder: "#24563E, #F4F2E9" }),
        text("fonts", "Font names"),
        area("voice", "How should your business sound?", { help: "Friendly, expert, funny, calm." }),
        area("story", "Your story or mission"),
        area("wordsToAvoid", "Words or claims to avoid"),
        area("photoStyle", "Photo style you like"),
      ] },
      { title: "Team, testimonials and recognition", optional: true, fields: [
        list("team", "Team members to feature", "person", [text("name", "Name", { ...R, ...PUB }), text("role", "Role", PUB), area("bio", "Short bio", PUB)]),
        list("testimonials", "Testimonials", "testimonial", [
          area("quote", "What they said", { ...R, ...PUB }), text("name", "Who said it", PUB),
          { id: "permission", type: "check", label: "They agreed to have this published", flag: false },
        ], { help: "Real quotes only. We won't publish one without permission." }),
        area("awards", "Awards, certifications or partners we can verify", PUB),
      ] },
    ],
  },
  {
    id: "locations", title: "Locations and hours", intro: "Where and when customers can reach you.",
    groups: [
      { title: "How customers reach your business", fields: [
        multi("accessModel", "How do customers do business with you?", [
          o("storefront", "They visit us"), o("travel", "We go to them"), o("online", "Online only"), o("appointment", "By appointment only"), o("other", "Something else"),
        ], { ...R, help: "Choose all that apply." }),
        text("accessOther", "Tell us how it works", { ...R, when: is("accessModel", "other") }),
      ] },
      { title: "Your locations", when: is("accessModel", "storefront", "appointment"), fields: [
        list("locations", "Locations", "location", LOCATION_FIELDS, { req: true, start: 1 }),
      ] },
      { title: "Where you travel", when: is("accessModel", "travel"), fields: [
        area("serviceAreas", "Cities or ZIP codes you serve", { ...R, ...PUB, unsure: HELP }),
        text("travelLimits", "Travel radius or limits"),
        text("travelFees", "Travel charges", PUB),
        area("responseHours", "Working, dispatch or emergency hours", PUB),
      ] },
      { title: "Online availability", when: is("accessModel", "online"), fields: [
        area("onlineHours", "When are you available, and how fast do you reply?", PUB),
        single("onlineTimezone", "Time zone", TIMEZONES, { as: "select" }),
      ] },
      { title: "Other notes", optional: true, fields: [
        area("exclusions", "Areas or services you don't cover"),
        area("operatingNotes", "Seasonal changes, holidays or appointment rules"),
      ] },
    ],
  },
  {
    id: "offerings", title: "Products and services", intro: "What you sell, and what you want to be known for.",
    groups: [
      { title: "What you offer", fields: [
        area("offerings", "What do you offer?", { ...R, help: "List your main categories." }),
        area("topOfferings", "Which ones should stand out?", { ...R, unsure: HELP }),
        single("pricing", "How should prices appear?", [
          o("exact", "Exact prices"), o("starting", "\"Starting at\" prices"), o("quote", "Quote only"), o("none", "No prices on the site"), UNSURE,
        ], R),
      ] },
      { title: "Your list of items or services", optional: true, note: "Already have a menu, price list or spreadsheet? Upload or paste it instead of retyping.", fields: [
        files("catalog", "Upload a menu, price list or product spreadsheet", { accept: "docs", help: "Please leave out customer names and customer data." }),
        area("catalogPaste", "Or paste it here", { max: 20000 }),
        list("items", "Or add them one at a time", "item", [
          text("name", "Name", { ...R, ...PUB }), text("category", "Category", PUB), area("description", "Description", PUB),
          text("price", "Price", { ...PUB, placeholder: "$45, from $45, or free quote" }), text("duration", "How long it takes", PUB),
          text("where", "Where it's offered", PUB), text("photo", "Name of the photo to use"),
          { id: "featured", type: "check", label: "Feature this one", flag: false },
        ]),
      ] },
      { title: "Game store details", when: GAME, fields: [
        multi("gameCategories", "What do you carry?", [
          o("retro", "Retro games"), o("modern", "Current consoles"), o("cards", "Trading cards"), o("tabletop", "Board and tabletop games"),
          o("figures", "Figures and collectibles"), o("repair", "Repairs"), o("other", "Something else"),
        ]),
        area("tradeIns", "How do trade-ins or buybacks work?", { ...PUB, help: "What you accept, condition, cash or credit, ID needed." }),
        area("community", "Tournaments, game nights or community events", PUB),
      ] },
      { title: "Stock and pickup", when: SELLS, fields: [
        area("brandsCarried", "Brands or platforms you carry", PUB),
        single("stockDisplay", "Should the site show what's in stock?", YES_NO),
        multi("fulfillment", "How do customers get their items?", [o("instore", "In store"), o("pickup", "Pickup"), o("delivery", "Local delivery"), o("ship", "Shipping")]),
      ] },
      { title: "Salon details", when: is("industry", "salon"), fields: [
        area("salonMenu", "Services, times and prices", { ...PUB, help: "Skip this if you uploaded a menu." }),
        area("salonStaff", "Staff and their specialties", PUB),
        single("walkIns", "Do you take walk-ins?", YES_NO, PUB),
        area("salonPolicies", "Deposit and cancellation rules", PUB),
      ] },
      { title: "Trades and home services details", when: is("industry", "trades"), fields: [
        area("jobTypes", "Types of jobs you take, and any you don't", PUB),
        area("quoteProcess", "How do quotes or estimates work?", PUB),
        single("emergency", "Do you offer emergency service?", YES_NO, PUB),
        text("license", "License number to show, and insured or bonded status", { ...PUB, help: "We'll verify it before it goes live." }),
      ] },
      { title: "Restaurant details", when: is("industry", "restaurant"), fields: [
        area("menuNotes", "Menu sections and prices", { ...PUB, help: "Skip this if you uploaded a menu." }),
        area("dietary", "Dietary or allergen notes", { ...PUB, help: "We'll publish exactly what you provide." }),
        area("ordering", "Ordering, reservation or delivery links", PUB),
      ] },
      { title: "Nonprofit details", when: is("industry", "nonprofit"), fields: [
        area("mission", "Mission", PUB), area("programs", "Programs", PUB),
        area("volunteer", "How can people volunteer?", PUB), url("donateLink", "Donation page", PUB),
      ] },
      { title: "Why customers choose you", optional: true, fields: [
        area("customers", "Who are your best customers?"), area("different", "What sets you apart?"),
        text("yearsInBusiness", "Years in business", PUB), area("credentials", "Licenses, certifications or warranties", PUB),
        area("promotions", "Promotions or seasonal items, with dates", PUB),
        list("faqs", "Questions customers often ask", "question", [text("q", "Question", { ...R, ...PUB }), area("a", "Answer", { ...R, ...PUB })]),
      ] },
      { title: "Business policies", optional: true, note: "Tell us your rules. We won't make up legal terms for you.", fields: [
        area("returns", "Returns and refunds", PUB), area("shippingPolicy", "Shipping and delivery", PUB),
        area("bookingPolicy", "Booking and cancellation", PUB), text("ageRules", "Age restrictions", PUB),
      ] },
    ],
  },
  {
    id: "accounts", title: "Domain and features", intro: "Please don't type passwords or codes anywhere in this form. We'll set up access with you separately.",
    groups: [
      { title: "Your domain", fields: [
        single("domainPlan", "Do you have a domain name?", [o("have", "Yes, I own one"), o("new", "No, I need one"), UNSURE], R),
        { id: "domainName", type: "domain", label: "Domain name", ...R, when: is("domainPlan", "have"), placeholder: "yourbusiness.com" },
        text("registrar", "Where did you buy it?", { when: is("domainPlan", "have"), placeholder: "GoDaddy, Squarespace, Namecheap" }),
        text("domainContact", "Who can sign in to it?", { ...PRIV, when: is("domainPlan", "have"), help: "Just their name and email. No password." }),
        single("domainInvite", "Can that person invite us as a collaborator?", YES_NO, { when: is("domainPlan", "have") }),
        area("domainIdeas", "Names you'd like", { ...R, when: is("domainPlan", "new"), unsure: "Please suggest some" }),
        single("emailOnDomain", "Does your business email use this domain?", YES_NO, { when: is("domainPlan", "have"), help: "So we can keep your email working through the switch." }),
        text("emailProvider", "Email provider", { placeholder: "Google Workspace, Microsoft 365" }),
      ] },
      { title: "Moving from your current site", when: HAS_SITE, fields: [
        text("platform", "What is it built with or hosted on?", { placeholder: "Wix, Squarespace, WordPress" }),
        area("redirects", "Pages or links that must keep working"),
      ] },
      { title: "Contact and quote form", when: feature("contact_form"), fields: [
        area("formFields", "What should the form ask customers?"),
        text("formReply", "How soon do you reply?", PUB),
        area("formMessage", "Message customers see after sending", PUB),
        single("formUploads", "Should customers be able to attach files?", YES_NO),
        area("formConsent", "Privacy or consent wording you need"),
      ] },
      { title: "Booking", when: feature("booking"), fields: [
        text("bookingPlatform", "Booking system you use now, if any"), url("bookingLink", "Booking link", PUB),
        area("bookingServices", "What can people book, with whom, and for how long?"),
        area("bookingRules", "Breaks, time between appointments, and days off"),
        area("bookingDeposits", "Deposits, cancellations and reminders"),
      ] },
      { title: "Online store", when: feature("store"), fields: [
        text("posSystem", "Current POS or inventory system"), text("registers", "Stores and registers"),
        area("productSetup", "How are products organized?", { help: "Categories, SKUs, barcodes and options like size or condition." }),
        area("stockRules", "Stock tracking and low-stock needs"),
        text("paymentProvider", "Payment provider name", { ...PRIV, help: "Just the name. We'll set up payments with you separately." }),
        area("taxNotes", "Tax or price settings to confirm"),
        text("catalogOwner", "Who will keep products up to date?", PRIV),
      ] },
      { title: "Events", when: feature("events"), fields: [
        area("eventDetails", "Events you run and how often", PUB), url("eventFeed", "Calendar link", PUB),
        text("eventSignup", "How do people sign up?", PUB), text("eventOwner", "Who will update events?", PRIV),
      ] },
      { title: "Newsletter", when: feature("newsletter"), fields: [
        text("newsletterProvider", "Email tool you use now"), area("newsletterPlan", "Who is it for, and how do people opt in today?"),
      ] },
      { title: "Other software", when: feature("integration"), fields: [
        list("integrations", "Software to connect", "tool", [
          text("name", "Name", R), url("url", "Website"), area("need", "What should it do on your site?"), text("contact", "Who manages it?", PRIV),
        ]),
      ] },
      { title: "Social and business profiles", optional: true, fields: [
        url("googleProfile", "Google Business Profile", PUB), url("facebook", "Facebook", PUB), url("instagram", "Instagram", PUB), url("tiktok", "TikTok", PUB),
        url("linkedin", "LinkedIn", PUB), url("youtube", "YouTube", PUB), url("discord", "Discord", PUB), area("otherProfiles", "Other profiles", PUB),
      ] },
      { title: "Website stats", optional: true, fields: [
        multi("analytics", "Do you already use any of these?", [o("ga", "Google Analytics"), o("gsc", "Search Console"), o("ads", "Google or Meta ads"), o("none", "None", { alone: true }), UNSURE]),
        single("analyticsAccess", "Can you give us access to them?", YES_NO, { when: is("analytics", "ga", "gsc", "ads") }),
        text("measure", "What would you like to measure?"),
      ] },
      { title: "Privacy and legal pages", fields: [
        multi("legalPages", "Which of these do you already have?", [
          o("privacy", "Privacy policy"), o("terms", "Terms"), o("returns", "Returns policy"), o("other", "Other notices"),
          o("none", "None yet", { flag: true, alone: true }), UNSURE,
        ], { ...R, short: "Privacy and legal pages they already have:" }),
      ] },
    ],
  },
  {
    id: "materials", title: "Remaining materials", intro: "Here is what we have so far. Add anything that's left.",
    groups: [
      { title: "Already added", summary: "files", fields: [] },
      { title: "Anything else to upload", fields: [
        files("copy", "Website wording, FAQs or documents", { accept: "docs" }),
        files("legal", "Policies, licenses or award documents", { accept: "docs" }),
        files("banners", "Banners and other graphics"),
        area("videoLinks", "Video links"),
        url("sharedFolder", "Private shared folder link", { ...PRIV, share: true, help: "Good for large files. Share it with your project contact only. Please don't make it public." }),
      ] },
      { title: "Is that everything?", fields: [
        single("assetState", "Where do things stand?", [
          o("ready", "That's everything"), o("more", "I have more to send", { flag: true }), o("help", "I need help", { flag: true }), UNSURE,
        ], R),
        area("missing", "What's still coming, and when?", { when: is("assetState", "more", "help", "unsure") }),
        area("captions", "Captions or notes about your photos"),
        area("anythingElse", "Anything else we should know?"),
      ] },
    ],
  },
  {
    id: "review", title: "Review and send", intro: "Check your answers, then send them to your Evergreen team.",
    groups: [
      { title: "Your answers", summary: "answers", fields: [] },
      { title: "Before you send", fields: [
        { id: "confirmAccurate", type: "check", req: true, label: "My answers are true and accurate as far as I know." },
        { id: "confirmRights", type: "check", req: true, label: "I have permission to share these files and this information." },
        { id: "confirmUse", type: "check", req: true, label: "Evergreen may use the public details and materials for my website." },
        { id: "confirmPrivate", type: "check", req: true, label: "I understand that my private contact and access details are not for publication." },
      ] },
    ],
  },
];

/* ── Files. 4 MB keeps uploads under Vercel's request size limit. The server also checks the contents. ── */
export const FILE_MAX_BYTES = 4 * 1024 * 1024;
const IMAGES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic" };
const DOCS = {
  pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const FILE_EXT = { all: { ...IMAGES, ...DOCS }, images: { ...IMAGES, pdf: DOCS.pdf }, docs: { ...DOCS, ...IMAGES } };

export const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
export const DAY_STATES = [o("", "Choose"), o("open", "Open"), o("closed", "Closed"), o("appointment", "By appointment"), o("24h", "Open 24 hours"), o("unknown", "Not sure yet")];
