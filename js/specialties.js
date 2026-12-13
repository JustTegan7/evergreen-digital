/**
 * specialties.js, "Our Specialties" scroll section.
 * Desktop: text scrolls on the left, a sticky image panel on the right swaps
 * to match the active text. Mobile: stacked sections, no pinning (CSS hides
 * the panel and shows each inline figure). Native scrolling is never touched.
 */
export function initSpecialties() {
  const root = document.querySelector("[data-specialties]");
  if (!root) return;
  const items = [...root.querySelectorAll("[data-spec-item]")];
  const slides = [...root.querySelectorAll("[data-spec-slide]")];
  const counter = root.querySelector("[data-spec-count]");
  const fill = root.querySelector("[data-spec-fill]");
  if (!items.length) return;

  const setActive = (i) => {
    items.forEach((el, n) => el.classList.toggle("is-active", n === i));
    slides.forEach((el, n) => el.classList.toggle("is-active", n === i));
    if (counter) counter.textContent = String(i + 1).padStart(2, "0") + " / " + String(items.length).padStart(2, "0");
  };
  setActive(0);

  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(items.indexOf(e.target)); }),
    { rootMargin: "-45% 0px -45% 0px" }
  );
  items.forEach((el) => io.observe(el));

  // Thin progress line: scroll position through the section, only while visible.
  if (fill) {
    let ticking = false, visible = false;
    const update = () => {
      ticking = false;
      const r = root.getBoundingClientRect();
      const total = r.height - window.innerHeight * 0.5;
      const p = Math.min(1, Math.max(0, (window.innerHeight * 0.5 - r.top) / total));
      fill.style.transform = "scaleY(" + p.toFixed(3) + ")";
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    new IntersectionObserver((en) => {
      visible = en[0].isIntersecting;
      if (visible) { window.addEventListener("scroll", onScroll, { passive: true }); update(); }
      else window.removeEventListener("scroll", onScroll);
    }).observe(root);
  }
}
