/* textkit.js, missed-call text generator on /trades/.
   Owner enters their details and gets three ready-to-send texts.
   GA4: tool_used (tool: text_generator) once per view; generate_lead on CTA. */

const JOBS = {
  painting: { job: "painting project", ask: "a few photos of the rooms or walls" },
  handyman: { job: "project", ask: "a few photos of what needs fixing" },
  landscaping: { job: "yard project", ask: "a few photos of the yard" },
  "pressure-washing": { job: "pressure washing job", ask: "a photo of the area and rough square footage" },
  cleaning: { job: "cleaning", ask: "the size of your home and how often you'd like service" },
  fencing: { job: "fence project", ask: "a photo of the area and roughly how many feet of fence" },
  other: { job: "project", ask: "a few photos and details" },
};

const track = (name, params = {}) => {
  if (typeof gtag === "function") gtag("event", name, params);
};

function messages({ biz, name, trade, when }) {
  const t = JOBS[trade] || JOBS.other;
  const b = biz || "[Your Business]";
  const n = name || "[Your Name]";
  const w = when || "within the hour";
  return {
    missed: `Hi, this is ${n} with ${b}. Sorry I missed your call, I'm on a job right now. I'll call you back ${w}. If it's easier, text me what you need and ${t.ask}, and I can get you a quote faster.`,
    followup: `Hi, ${n} with ${b} here. Just following up on the quote for your ${t.job}. Any questions I can answer? I have openings coming up and would be happy to get you on the schedule.`,
    review: `Hi, it's ${n} with ${b}. Thank you for choosing us for your ${t.job}! If you were happy with the work, a quick Google review would mean a lot to a small local business like ours: [your review link]`,
  };
}

export function initTextKits() {
  document.querySelectorAll("[data-text-kit]").forEach((form) => {
    let used = false;
    const update = () => {
      const m = messages({
        biz: form.elements.biz.value.trim(),
        name: form.elements.owner.value.trim(),
        trade: form.elements.trade.value,
        when: form.elements.when.value,
      });
      for (const k of Object.keys(m)) form.querySelector(`[data-msg="${k}"]`).value = m[k];
    };
    form.addEventListener("input", () => {
      update();
      if (!used) { used = true; track("tool_used", { tool: "text_generator", page: location.pathname }); }
    });
    form.addEventListener("submit", (e) => e.preventDefault());
    form.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const box = form.querySelector(`[data-msg="${btn.dataset.copy}"]`);
        try { await navigator.clipboard.writeText(box.value); }
        catch { box.select(); document.execCommand("copy"); }
        const old = btn.textContent;
        btn.textContent = "Copied ✓";
        setTimeout(() => (btn.textContent = old), 1600);
        track("tool_copy", { tool: "text_generator", message: btn.dataset.copy });
      });
    });
    form.querySelector("[data-kit-cta]")?.addEventListener("click", () =>
      track("generate_lead", { lead_source: "text_generator", page: location.pathname }));
    update();
  });
}
