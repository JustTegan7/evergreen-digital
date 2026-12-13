/**
 * story.js, section progress dots and sticky CTA
 * Evergreen Digital · evergreendigitalco.com
 */

"use strict";

function initDots() {
  const nav = document.querySelector("[data-dots]");
  if (!nav) return;
  const items = [
    ["how", "How it works"],
    ["audit", "Free site check"],
    ["work", "Our work"],
    ["specialties", "Specialties"],
    ["pricing-calc", "Price it"],
    ["services", "Plans"],
    ["addons", "Add-ons"],
    ["community", "Community"],
    ["about", "About"],
    ["contact", "Contact"],
  ].filter(([id]) => document.getElementById(id));

  nav.innerHTML = items
    .map(([id, label]) => `<a href="#${id}" class="dots__dot" data-dot="${id}" aria-label="${label}"><span>${label}</span></a>`)
    .join("");

  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.isIntersecting) {
        nav.querySelectorAll(".dots__dot").forEach((d) => d.classList.toggle("is-on", d.dataset.dot === e.target.id));
      }
    }),
    { rootMargin: "-45% 0px -50% 0px" }
  );
  items.forEach(([id]) => io.observe(document.getElementById(id)));
}

function initStickyCta() {
  const bar = document.querySelector("[data-sticky-cta]");
  const hero = document.querySelector(".hero");
  const contact = document.getElementById("contact");
  if (!bar || !hero) return;
  const btn = bar.querySelector("button");
  let pastHero = false;
  let atContact = false;
  let overBtn = false;
  const apply = () => {
    const show = pastHero && !atContact && !overBtn;
    bar.classList.toggle("is-on", show);
    bar.setAttribute("aria-hidden", String(!show));
    if (btn) btn.tabIndex = show ? 0 : -1;
  };
  new IntersectionObserver(([e]) => { pastHero = !e.isIntersecting; apply(); }).observe(hero);
  if (contact) new IntersectionObserver(([e]) => { atContact = e.isIntersecting; apply(); }, { threshold: 0.15 }).observe(contact);

  // Step aside while a plan or pricing button is near the bottom of the screen,
  // so the bar never covers a button the visitor is about to tap.
  const SELECTOR = ".sc-plan__cta, .pkg-card__cta, [data-builder-summary] a, [data-builder-summary] button";
  let ticking = false;
  const check = () => {
    ticking = false;
    const zone = window.innerHeight - 120;
    const next = [...document.querySelectorAll(SELECTOR)].some((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > zone && r.top < window.innerHeight;
    });
    if (next !== overBtn) { overBtn = next; apply(); }
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(check); } };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
}

export function initStory() {
  initDots();
  initStickyCta();
}
