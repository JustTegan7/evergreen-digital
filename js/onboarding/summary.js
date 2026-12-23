/* summary.js, answers in words, grouped by step. Used by the client's review step and the team's page. */
import { STEPS } from "./schema.js";
import { activeFields, cleanAnswers } from "./validate.js";
import { bytes, h, readable } from "./fields.js";

/**
 * options.files     files to list beside their question
 * options.errors    problems to show in place
 * options.action    (step) => node beside each heading
 * options.fileItem  (file) => node, when a file should be more than its name
 * options.tags      show which answers are private
 */
export function answerSections(answers, ctx, { files = [], errors = [], action, fileItem, tags } = {}) {
  const clean = cleanAnswers(answers, ctx);
  return h("div", {}, STEPS.filter((s) => s.id !== "review").map((s) => {
    const rows = activeFields(answers, ctx, s.id).flatMap(({ field }) => {
      if (field.type === "files") {
        const mine = files.filter((f) => f.category === field.category);
        return mine.length ? [h("dt", {}, field.label.replace(/^Upload (your |a )?/, "").replace(/^./, (c) => c.toUpperCase())), h("dd", {}, h("ul", {}, mine.map((f) => h("li", {}, fileItem ? fileItem(f) : `${f.name} (${bytes(f.size)}${f.kind ? ", " + f.kind.toLowerCase() : ""})`))))] : [];
      }
      const problem = errors.find((e) => e.path === field.id || e.path.startsWith(field.id + "."));
      const v = clean[field.id];
      if (v === undefined && !problem) return [];
      return [h("dt", {}, field.label, tags && field.pub === "private" && h("span", { class: "tag" }, "Private")), h("dd", {}, v !== undefined && readable(field, v, ctx), problem && h("p", { class: "error" }, problem.path === field.id ? problem.message : `${problem.label}: ${problem.message}`))];
    });
    if (!rows.length && !action) return null;
    return h("section", { class: "answers" }, h("div", { class: "answers__head" }, h("h3", {}, s.title), action?.(s)), h("dl", {}, rows));
  }));
}
