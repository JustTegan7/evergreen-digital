/**
 * demo-modal.js, Free Demo popup
 * Any element with [data-demo-trigger] opens #demo-modal. The form posts straight
 * to Formspree (same endpoint as the contact form) and lands on thank-you.html,
 * so no extra network permissions are needed.
 */
"use strict";

export const initDemoModal = () => {
  const overlay = document.getElementById("demo-modal");
  if (!overlay) return;
  const closeBtn = overlay.querySelector(".modal__close");
  let lastTrigger = null;

  const open = (trigger) => {
    lastTrigger = trigger;
    overlay.hidden = false;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => overlay.classList.add("is-open"));
    setTimeout(() => overlay.querySelector("input:not([type=hidden])")?.focus(), 300);
  };

  const close = () => {
    overlay.classList.remove("is-open");
    document.body.style.overflow = "";
    overlay.addEventListener("transitionend", () => { overlay.hidden = true; }, { once: true });
    lastTrigger?.focus?.();
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-demo-trigger]");
    if (t) open(t);
  });
  closeBtn?.addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !overlay.hidden) close();
  });

  // Light GA4 hook, same event name as the other lead paths
  overlay.querySelector("form")?.addEventListener("submit", () => {
    if (typeof gtag === "function") {
      gtag("event", "generate_lead", { event_category: "lead", lead_source: "free_demo_modal", value: 1 });
    }
  });
};
