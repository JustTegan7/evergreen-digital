/**
 * main.js — Application Entry Point
 * Evergreen Digital · evergreendigitalco.com
 *
 * This file is the single entry point for all JavaScript.
 * It imports and initialises each module in the correct order.
 *
 * Module map
 * ──────────
 *   nav.js         → Navigation scroll shadow
 *   animations.js  → Scroll reveal + animated counters
 *   modal.js       → 2-step booking modal (lead form + Calendly embed)
 *   audit.js       → Free website check widget ([data-audit-widget])
 *   specialties.js → Our Specialties scroll section
 *
 * Why ES modules?
 * ───────────────
 * Using `type="module"` in the <script> tag gives us:
 *   - Native import/export without a bundler
 *   - Deferred execution by default (no need for DOMContentLoaded wrapper)
 *   - Strict mode in all modules automatically
 *   - Scoped variables (no global namespace pollution)
 *
 * This file is loaded in index.html as:
 *   <script type="module" src="js/main.js"></script>
 */

import { initNavShadow, initNavToggle } from './nav.js';
import { initScrollReveal, initCounters } from './animations.js';
import { initBookingModal }            from './modal.js';
import { initDemoModal }               from './demo-modal.js';
import { initAuditWidgets }            from './audit.js';
import { initSpecialties }            from './specialties.js';
import './campaign.js';
import { initStory }                   from './story.js';
import { initPlanBuilder }             from './planbuilder.js';
import { initLeadForms }               from './lead.js';

// ─── Initialise all modules ───────────────────────────────────────────────────
// Modules execute after DOM parsing is complete (ES module default behaviour).

initNavShadow();      // Attach nav scroll shadow listener
initNavToggle();      // Mobile menu button
initScrollReveal();   // Observe + reveal elements as they enter viewport
initCounters();       // Animate numeric stats on first viewport entry
initBookingModal();   // Wire up the 2-step booking modal funnel
initDemoModal();      // Free demo popup (website or business page + email)
initAuditWidgets();   // Free website check (homepage + landing pages)
initSpecialties();    // Our Specialties scroll section
initStory();         // Section progress dots, sticky call-to-action
initPlanBuilder();   // Interactive plan and add-on price builder
initLeadForms();     // Lead forms -> /api/lead (Grove + auto-reply)
