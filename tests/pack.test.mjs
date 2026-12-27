import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_BRIEF, SAMPLE_PACK } from "../app/lib/sample-pack.js";
import { cleanBrief, briefProblems, buildDraftRequest, buildLocaliseRequest, buildBackRequest, assemblePack, LANGS, TYPES } from "../app/lib/prompts.js";
import { rows, toCSV, toMarkdown, toJSON } from "../app/lib/export.js";

const SCRIPT = { te: /[\u0C00-\u0C7F]/, hi: /[\u0900-\u097F]/, ta: /[\u0B80-\u0BFF]/ };
const PRICES = ["₹799", "₹349", "₹149", "₹199"];

test("sample brief is valid", () => {
  assert.deepEqual(briefProblems(cleanBrief(SAMPLE_BRIEF)), []);
});

test("every sample item has all three languages, in the right script, with a reading", () => {
  for (const it of SAMPLE_PACK.items) {
    assert.ok(TYPES.some((t) => t.id === it.kind), it.id);
    for (const l of SAMPLE_PACK.languages) {
      const o = it.out[l];
      assert.ok(o, `${it.id} ${l}`);
      assert.match(o.text, SCRIPT[l], `${it.id} ${l} script`);
      assert.ok(o.back_en.length > 10, `${it.id} ${l} reading`);
      assert.ok(["good", "check"].includes(o.confidence));
      if (o.confidence === "check") assert.ok(o.notes.length, `${it.id} ${l} check needs a reason`);
    }
  }
});

test("prices and placeholders in the English survive in every language", () => {
  for (const it of SAMPLE_PACK.items) {
    const keep = [...PRICES.filter((p) => it.source_en.includes(p)), ...(it.source_en.match(/\[[a-z ]+\]/g) || [])];
    for (const l of SAMPLE_PACK.languages) for (const k of keep) assert.ok(it.out[l].text.includes(k), `${it.id} ${l} keeps ${k}`);
  }
});

test("cleanBrief bounds and filters input", () => {
  const b = cleanBrief({ business: "x".repeat(500), languages: ["te", "fr", "te"], types: ["blog", "nope"], tone: "shouty" });
  assert.equal(b.business.length, 60);
  assert.deepEqual(b.languages, ["te"]);
  assert.deepEqual(b.types, ["blog"]);
  assert.equal(b.tone, "warm");
  assert.ok(briefProblems(cleanBrief({})).length >= 4);
});

test("requests are well formed and keep the brief as data", () => {
  const b = cleanBrief(SAMPLE_BRIEF);
  const d = buildDraftRequest(b, "m");
  assert.equal(d.output_config.format.type, "json_schema");
  assert.match(d.messages[0].content, /<brief>/);
  for (const l of LANGS) {
    const r = buildLocaliseRequest(b, l.id, [{ id: "a", kind: "social", source_en: "Hi" }], "m");
    assert.match(r.system, new RegExp(l.label));
    assert.ok(!r.system.includes("{LANG}"));
  }
  const back = buildBackRequest("te", [{ id: "a", text: "నమస్కారం" }], "m");
  assert.ok(!back.messages[0].content.includes("source_en"), "read-back must not see the English source");
});

test("assemblePack merges the three stages", () => {
  const b = cleanBrief({ ...SAMPLE_BRIEF, languages: ["te"] });
  const draft = { items: [{ id: "p1", kind: "social", title: "Post", source_en: "Hello" }], pack_notes: ["n"] };
  const pack = assemblePack(b, draft, { te: { localised: { items: [{ id: "p1", text: "హలో", confidence: "good", notes: [] }], pack_notes: ["x"] }, back: { items: [{ id: "p1", back_en: "Hello" }] } } });
  assert.equal(pack.items[0].out.te.back_en, "Hello");
  assert.deepEqual(pack.pack_notes, ["n", "Telugu: x"]);
});

test("export includes only approved lines and uses edits", () => {
  const reviews = { "post-laddu:te": { status: "approved", text: "edited" }, "post-laddu:hi": { status: "flagged" } };
  const r = rows(SAMPLE_PACK, reviews);
  assert.equal(r.length, 1);
  assert.equal(r[0].text, "edited");
  assert.equal(r[0].edited, true);
  assert.equal(rows(SAMPLE_PACK, reviews, { includeAll: true }).length, SAMPLE_PACK.items.length * 3);
  assert.match(toMarkdown(SAMPLE_PACK, reviews), /## Telugu/);
  assert.ok(toCSV(SAMPLE_PACK, reviews).startsWith("\uFEFFid,"));
  assert.equal(JSON.parse(toJSON(SAMPLE_PACK, reviews)).exported.length, 1);
});

test("CSV cells cannot start a formula", () => {
  const pack = { ...SAMPLE_PACK, languages: ["te"], items: [{ ...SAMPLE_PACK.items[0], out: { te: { ...SAMPLE_PACK.items[0].out.te, text: "=HYPERLINK(1)" } } }] };
  assert.match(toCSV(pack, {}, { includeAll: true }), /"'=HYPERLINK/);
});
