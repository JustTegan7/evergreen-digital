/* fields.js, turns one question from schema.js into accessible controls.
   Everything is built with DOM methods and textContent, so answers can never become markup. */

import { DAYS, DAY_STATES, FILE_EXT, MAX } from "./schema.js";
import { fieldError, fileError, hoursErrors, isUnknown, visible } from "./validate.js";

let uid = 0;

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && !k.startsWith("aria") && typeof v !== "string") el[k] = v;
    else el.setAttribute(k === "className" ? "class" : k, v === true ? "" : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const bytes = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export const time12 = (t) => {
  if (!t) return "?";
  const [hh, mm] = t.split(":").map(Number);
  return `${hh % 12 || 12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${hh < 12 ? "AM" : "PM"}`;
};

const caption = (field) => [
  field.label,
  field.req && h("span", { class: "req", "aria-hidden": "true" }, " *"),
  field.req && h("span", { class: "sr-only" }, " (required)"),
  field.pub && h("span", { class: "tag" }, field.pub === "public" ? "Public" : "Private"),
];

/**
 * One question. `get` and `set` read and write its value.
 * Returns { el, path, error(message), focus(), find(path), refresh() }.
 */
export function fieldView(field, path, get, set, env) {
  const id = `f${++uid}`;
  const hint = field.help && h("p", { class: "hint", id: id + "h" }, field.help);
  const err = h("p", { class: "error", id: id + "e", hidden: true });
  const described = [field.help && id + "h", id + "e"].filter(Boolean).join(" ");
  let focusEl, extra = {};

  const error = (message) => {
    err.textContent = message; err.hidden = !message;
    el.classList.toggle("has-error", !!message);
    for (const c of controls()) message ? c.setAttribute("aria-invalid", "true") : c.removeAttribute("aria-invalid");
  };
  const change = (v) => { set(v); if (!err.hidden) error(fieldError(field, v)); };
  // On leaving a field, only point out a bad format. Missing answers wait until Continue.
  const blur = () => { const v = get(); if (v && !isUnknown(v)) error(fieldError({ ...field, req: false }, v)); };
  const group = (...body) => h("fieldset", { class: "field", "aria-describedby": described }, h("legend", {}, caption(field)), hint, ...body, err);
  const controls = () => (["text", "textarea", "email", "emails", "tel", "url", "domain", "date"].includes(field.type) || field.as === "select" || field.type === "check" ? [focusEl] : []);

  const build = {
    check() {
      focusEl = h("input", { type: "checkbox", id, checked: get() === true, "aria-describedby": described, required: !!field.req, onchange: (e) => change(e.target.checked) });
      return h("div", { class: "field" }, h("label", { class: "choice", for: id }, focusEl, h("span", {}, field.label, field.req && h("span", { class: "sr-only" }, " (required)"))), hint, err);
    },
    single() {
      if (field.as === "select") {
        focusEl = h("select", { id, "aria-describedby": described, required: !!field.req, onchange: (e) => change(e.target.value) },
          h("option", { value: "" }, "Choose one"), field.options.map((x) => h("option", { value: x.value }, x.label)));
        focusEl.value = get() ?? "";
        return h("div", { class: "field" }, h("label", { for: id }, caption(field)), hint, focusEl, err);
      }
      return choices("radio");
    },
    multi: () => choices("checkbox"),
    list, hours, files,
  };

  function choices(type) {
    const picked = () => [].concat(get() ?? []);
    const inputs = field.options.map((x) => h("input", {
      type, name: id, value: x.value, checked: picked().includes(x.value),
      onchange: () => {
        if (type === "radio") return change(x.value);
        const now = inputs.find((i) => i.value === x.value).checked;
        // "Not sure" and "None" replace other picks, and other picks replace them.
        if (now) for (const [i, y] of field.options.entries()) if (y.value !== x.value && (x.alone || y.alone)) inputs[i].checked = false;
        change(inputs.filter((i) => i.checked).map((i) => i.value));
      },
    }));
    focusEl = inputs.find((i) => i.checked) ?? inputs[0];
    return group(h("div", { class: "choices" }, field.options.map((x, i) => h("label", { class: "choice" }, inputs[i], h("span", {}, x.label)))));
  }

  function input() {
    const start = get();
    const area = field.type === "textarea";
    focusEl = h(area ? "textarea" : "input", {
      id, "aria-describedby": described, required: !!field.req, placeholder: field.placeholder, autocomplete: field.autocomplete ?? "off",
      ...(area ? { rows: 3 } : {
        type: { email: "email", tel: "tel", date: "date" }[field.type] ?? "text",
        inputmode: { url: "url", domain: "url", emails: "email" }[field.type],
        ...(["url", "domain", "emails"].includes(field.type) && { autocapitalize: "none", spellcheck: "false" }),
      }),
      oninput: (e) => change(e.target.value), onblur: blur,
    });
    if (typeof start === "string") focusEl.value = start;
    let unsure;
    if (field.unsure) {
      const box = h("input", { type: "checkbox", checked: isUnknown(start), onchange: () => { focusEl.disabled = box.checked; change(box.checked ? { unknown: true } : focusEl.value); } });
      focusEl.disabled = isUnknown(start);
      unsure = h("label", { class: "unsure" }, box, h("span", {}, field.unsure));
      extra.focus = () => (focusEl.disabled ? box : focusEl).focus();
    }
    return h("div", { class: "field" }, h("label", { for: id }, caption(field)), hint, focusEl, unsure, err);
  }

  /* ── Repeating entries, such as locations ── */
  function list() {
    const Name = field.itemName[0].toUpperCase() + field.itemName.slice(1);
    const rows = h("div", { class: "rows" });
    const undo = h("p", { class: "undo", role: "status" });
    let views = [];
    const read = () => (Array.isArray(get()) ? get() : []);
    if (field.start && !read().length) set([{}], true);

    const draw = () => {
      views = read().map((_, i) => {
        const row = () => read()[i] ?? {};
        const subs = field.fields.map((sub) => fieldView(sub, `${path}.${i}.${sub.id}`, () => row()[sub.id], (v) => {
          set(read().map((r, n) => (n === i ? { ...r, [sub.id]: v } : r))); show();
        }, env));
        const show = () => {
          const kept = {};
          field.fields.forEach((sub, n) => { const on = visible(sub.when, kept, env.ctx); subs[n].el.hidden = !on; if (on) kept[sub.id] = row()[sub.id]; });
        };
        show();
        const box = h("fieldset", { class: "row" }, h("legend", {}, `${Name} ${i + 1}`), subs.map((s) => s.el),
          h("button", { type: "button", class: "link", onclick: () => remove(i) }, `Remove ${field.itemName} ${i + 1}`));
        return { subs, box };
      });
      rows.replaceChildren(...views.map((v) => v.box));
      add.textContent = read().length ? `Add another ${field.itemName}` : `Add a ${field.itemName}`;
      add.hidden = read().length >= MAX.list;
    };
    const remove = (i) => {
      const before = read();
      change(before.filter((_, n) => n !== i)); draw();
      undo.replaceChildren(`${Name} ${i + 1} removed. `, h("button", { type: "button", class: "link", onclick: () => { change(before); draw(); undo.replaceChildren(); views[i]?.subs[0].focus(); } }, "Undo"));
      add.focus();
    };
    const add = h("button", { type: "button", class: "btn btn--quiet", onclick: () => { undo.replaceChildren(); change([...read(), {}]); draw(); views.at(-1).subs[0].focus(); } });
    draw();
    focusEl = add;
    extra.find = (p) => views.flatMap((v) => v.subs).map((s) => s.find(p)).find(Boolean);
    return group(rows, undo, add);
  }

  /* ── Weekly hours ── */
  function hours() {
    const read = () => get() ?? {};
    const body = h("div", { class: "hours" });
    const put = (day, value) => { set({ ...read(), [day]: value }); };
    const check = () => { if (!err.hidden) error(Object.values(hoursErrors(read()))[0] ?? ""); };
    const redraw = (focus) => { draw(); check(); if (focus) body.querySelector(focus)?.focus(); };
    const draw = () => body.replaceChildren(...DAYS.map(([day, name]) => {
      const d = read()[day] ?? { state: "" };
      const ranges = d.ranges ?? [];
      const edit = (i, patch) => { const now = read()[day]; put(day, { ...now, ranges: now.ranges.map((r, n) => (n === i ? { ...r, ...patch } : r)) }); check(); };
      return h("div", { class: "day", role: "group", "aria-label": name },
        h("span", { class: "day__name", "aria-hidden": "true" }, name),
        (() => {
          const s = h("select", { "aria-label": `${name} hours`, "data-day": day, onchange: (e) => {
            const state = e.target.value;
            put(day, state === "open" ? { state, ranges: ranges.length ? ranges : [{ open: "09:00", close: "17:00" }] } : { state }); redraw(`select[data-day=${day}]`);
          } }, DAY_STATES.map((x) => h("option", { value: x.value }, x.label)));
          s.value = d.state; return s;
        })(),
        d.state === "open" && h("div", { class: "ranges" }, ranges.map((r, i) => h("div", { class: "range" },
          h("input", { type: "time", value: r.open ?? "", "aria-label": `${name} opens${i ? ", shift " + (i + 1) : ""}`, oninput: (e) => edit(i, { open: e.target.value }) }),
          h("span", {}, "to"),
          h("input", { type: "time", value: r.close ?? "", "aria-label": `${name} closes${i ? ", shift " + (i + 1) : ""}`, oninput: (e) => edit(i, { close: e.target.value }) }),
          h("label", { class: "unsure" }, h("input", { type: "checkbox", checked: !!r.overnight, onchange: (e) => edit(i, { overnight: e.target.checked }) }), h("span", {}, "Closes the next day")),
          ranges.length > 1 && h("button", { type: "button", class: "link", "aria-label": `Remove ${name} shift ${i + 1}`, onclick: () => { put(day, { ...d, ranges: read()[day].ranges.filter((_, n) => n !== i) }); redraw(`select[data-day=${day}]`); } }, "Remove"))),
          ranges.length < 4 && h("button", { type: "button", class: "link", "aria-label": `Add another shift on ${name}`, onclick: () => { put(day, { ...read()[day], ranges: [...read()[day].ranges, { open: "", close: "" }] }); redraw(`select[data-day=${day}]`); } }, "Add another shift")));
    }));
    draw();
    const copy = h("button", { type: "button", class: "btn btn--quiet", onclick: () => {
      const mon = read().mon; if (!mon?.state) return;
      set({ ...read(), ...Object.fromEntries(["tue", "wed", "thu", "fri"].map((d) => [d, structuredClone(mon)])) }); redraw();
    } }, "Copy Monday to Tuesday through Friday");
    extra.focus = () => body.querySelector("select").focus();
    return group(body, copy);
  }

  /* ── Uploads ── */
  function files() {
    const exts = Object.keys(FILE_EXT[field.accept ?? "all"]);
    const items = h("ul", { class: "files" });
    const note = h("p", { class: "sr-only", role: "status" });
    focusEl = h("input", { type: "file", id, multiple: true, class: "sr-only", accept: exts.map((e) => "." + e).join(","), "aria-describedby": `${described} ${id}t`, onchange: () => { take(focusEl.files); focusEl.value = ""; } });
    const take = (picked) => { for (const file of picked) env.files.add(field, file, fileError(field, file)); };
    const zone = h("label", { class: "drop" + (field.big ? " drop--big" : ""), for: id,
      ondragover: (e) => { e.preventDefault(); zone.classList.add("is-over"); },
      ondragleave: (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove("is-over"); },
      ondrop: (e) => { e.preventDefault(); zone.classList.remove("is-over"); take(e.dataTransfer.files); },
    }, h("strong", {}, "Choose files"), h("span", { class: "drop__or" }, " or drop them here"),
    h("span", { class: "drop__types", id: id + "t" }, `${field.accept === "images" ? "JPG, PNG, WebP, GIF, HEIC or PDF" : "Images, PDF, Word, Excel, PowerPoint, CSV or text"}. Up to 4 MB each.`));

    const nodes = new Map();
    const node = (f) => {
      const state = h("span", { class: "file__state" });
      const bar = h("progress", { max: 100, value: 0, "aria-label": `Uploading ${f.name}` });
      const retry = h("button", { type: "button", class: "link", "aria-label": `Try ${f.name} again`, onclick: () => env.files.retry(f) }, "Try again");
      const li = h("li", { class: "file" },
        f.preview ? h("img", { src: f.preview, alt: "", width: "48", height: "48" }) : h("span", { class: "file__ext", "aria-hidden": "true" }, (f.name.split(".").pop() || "file").slice(0, 4)),
        h("div", { class: "file__main" }, h("span", { class: "file__name" }, f.name), state, bar),
        field.kinds && (() => {
          const s = h("select", { "aria-label": `What is ${f.name}?`, onchange: (e) => env.files.setKind(f, e.target.value) }, h("option", { value: "" }, "What is this?"), field.kinds.map((k) => h("option", { value: k }, k)));
          s.value = f.kind ?? ""; return s;
        })(),
        retry,
        h("button", { type: "button", class: "link", "aria-label": `Remove ${f.name}`, onclick: () => { env.files.remove(f); focusEl.focus(); } }, "Remove"));
      return { li, update() {
        li.dataset.status = f.status;
        bar.hidden = f.status !== "uploading"; bar.value = f.progress; retry.hidden = f.status !== "failed";
        const kind = li.querySelector("select"); if (kind) kind.hidden = f.status !== "done";
        const words = { uploading: "Uploading", done: `${bytes(f.size)}, added`, failed: f.message || "This didn't upload.", rejected: f.message }[f.status];
        if (state.textContent !== words) { state.textContent = words; if (f.status !== "uploading") note.textContent = `${f.name}: ${words}`; }
      } };
    };
    const draw = () => {
      const now = env.files.list(field.category);
      for (const [f, n] of nodes) if (!now.includes(f)) { n.li.remove(); nodes.delete(f); }
      for (const f of now) { if (!nodes.has(f)) { nodes.set(f, node(f)); items.append(nodes.get(f).li); } nodes.get(f).update(); }
      items.hidden = !now.length;
    };
    env.files.watch(draw); draw();
    return h("div", { class: "field field--files", role: "group", "aria-labelledby": id + "l" }, h("p", { class: "label", id: id + "l" }, caption(field)), hint, focusEl, zone, items, note, err);
  }

  const el = (build[field.type] ?? input)();
  el.dataset.path = path;
  return {
    el, path, field, error,
    focus: extra.focus ?? (() => focusEl.focus()),
    find: (p) => (p === path ? view() : extra.find?.(p)),
  };
  function view() { return { error, focus: extra.focus ?? (() => focusEl.focus()), el }; }
}

/** An answer in words, for the review step. Returns text or DOM nodes. */
export function readable(field, v, ctx) {
  if (isUnknown(v)) return h("em", {}, field.unsure);
  const label = (x) => field.options.find((y) => y.value === x)?.label ?? x;
  switch (field.type) {
    case "check": return "Yes";
    case "single": return label(v);
    case "multi": return v.map(label).join(", ");
    case "hours": return h("ul", {}, DAYS.filter(([d]) => v[d]?.state).map(([d, name]) => h("li", {}, `${name}: ` + (v[d].state === "open"
      ? v[d].ranges.map((r) => `${time12(r.open)} to ${time12(r.close)}${r.overnight ? " the next day" : ""}`).join(", ")
      : DAY_STATES.find((s) => s.value === v[d].state).label))));
    case "list": return h("div", { class: "answers__rows" }, v.map((row, i) => h("div", {},
      h("strong", {}, `${field.itemName[0].toUpperCase() + field.itemName.slice(1)} ${i + 1}`),
      h("dl", {}, field.fields.filter((s) => row[s.id] !== undefined).map((s) => [h("dt", {}, s.label), h("dd", {}, readable(s, row[s.id], ctx))])))));
    default: return String(v);
  }
}
