// Export a reviewed pack as Markdown, CSV or JSON.
// reviews: { "<itemId>:<lang>": { status: "draft"|"approved"|"flagged", text?: "<edited text>" } }
// Only approved items are exported unless includeAll is set.

import { LANGS } from "./prompts.js";

const label = (id) => LANGS.find((l) => l.id === id)?.label ?? id;

export function rows(pack, reviews = {}, { includeAll = false } = {}) {
  const out = [];
  for (const it of pack.items) {
    for (const lang of pack.languages) {
      const o = it.out[lang];
      if (!o) continue;
      const r = reviews[`${it.id}:${lang}`] || { status: "draft" };
      if (!includeAll && r.status !== "approved") continue;
      out.push({
        id: it.id,
        kind: it.kind,
        title: it.title,
        language: lang,
        status: r.status,
        edited: r.text != null && r.text !== o.text,
        text: r.text ?? o.text,
        back_en: o.back_en,
        source_en: it.source_en,
      });
    }
  }
  return out;
}

export function toMarkdown(pack, reviews, opts) {
  const list = rows(pack, reviews, opts);
  const lines = [`# ${pack.business}: content pack`, ""];
  for (const lang of pack.languages) {
    const mine = list.filter((r) => r.language === lang);
    if (!mine.length) continue;
    lines.push(`## ${label(lang)}`, "");
    for (const r of mine) {
      lines.push(`### ${r.title}${r.edited ? " (edited)" : ""}${r.status !== "approved" ? ` [${r.status}]` : ""}`, "", r.text, "", `> English reading: ${r.back_en.replace(/\n+/g, " ")}`, "");
    }
  }
  if (!list.length) lines.push("Nothing approved yet.");
  return lines.join("\n");
}

const csvCell = (v) => {
  let s = String(v ?? "");
  // Stop spreadsheet apps from running a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

export function toCSV(pack, reviews, opts) {
  const cols = ["id", "kind", "language", "status", "edited", "text", "back_en", "source_en"];
  const body = rows(pack, reviews, opts).map((r) => cols.map((c) => csvCell(r[c])).join(","));
  return "\uFEFF" + [cols.join(","), ...body].join("\r\n");
}

export function toJSON(pack, reviews, opts) {
  return JSON.stringify({ business: pack.business, pack: pack.id, exported: rows(pack, reviews, opts) }, null, 2);
}
