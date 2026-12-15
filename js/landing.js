/* landing.js, entry point for niche/city landing pages in /websites/.
   Lighter than main.js: no booking modal here. CTAs link back to the homepage (/#contact). */
import "./campaign.js";
import { initLeadForms } from "./lead.js";
import { initNavShadow } from "./nav.js";
import { initAuditWidgets } from "./audit.js";

initNavShadow();
initAuditWidgets();
import { initCostCalculators } from "./calc.js";
initCostCalculators();
import { initTextKits } from "./textkit.js";
initTextKits();
initLeadForms();
