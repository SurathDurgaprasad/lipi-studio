// Writes the sample pack to sample-pack/ as JSON, Markdown and CSV.
//   node scripts/write-sample-pack.mjs
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_BRIEF, SAMPLE_PACK } from "../app/lib/sample-pack.js";
import { toMarkdown, toCSV } from "../app/lib/export.js";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../sample-pack");
await mkdir(out, { recursive: true });
const name = SAMPLE_PACK.id;
await writeFile(path.join(out, `${name}.json`), JSON.stringify({ brief: SAMPLE_BRIEF, pack: SAMPLE_PACK }, null, 2) + "\n");

// The Markdown copy shows every draft with its notes, for a native-speaker reviewer.
const lines = [`# ${SAMPLE_PACK.business}: sample content pack`, "", "Hand-written for the Lipi Studio demo. Every line needs a native speaker's read before publishing. Lines marked **Check** name a specific doubt.", "", "## Before you publish", "", ...SAMPLE_PACK.pack_notes.map((n) => `- ${n}`), ""];
const label = { te: "Telugu", hi: "Hindi", ta: "Tamil" };
for (const it of SAMPLE_PACK.items) {
  lines.push(`## ${it.title}`, "", "**English source**", "", it.source_en, "");
  for (const l of SAMPLE_PACK.languages) {
    const o = it.out[l];
    lines.push(`### ${label[l]}${o.confidence === "check" ? " (Check)" : ""}`, "", o.text, "", `> English reading: ${o.back_en.replace(/\n+/g, " ")}`, "");
    for (const n of o.notes) lines.push(`- ${n}`);
    if (o.notes.length) lines.push("");
  }
}
await writeFile(path.join(out, `${name}.md`), lines.join("\n"));
await writeFile(path.join(out, `${name}.csv`), toCSV(SAMPLE_PACK, {}, { includeAll: true }));
console.log("Wrote", out);
