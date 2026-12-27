// Lipi Studio prompt builder.
// Shared by the browser (to show what would be sent) and by server/server.mjs
// (which sends it to the Claude API). Pure functions, no dependencies.
//
// Generation runs in three stages so each one can be checked on its own:
//   1. draft   - one call writes the English source items from the brief
//                (skipped for items the business pasted in itself)
//   2. localise - one call per language rewrites the English items for that
//                language and region, with notes and a confidence mark
//   3. back    - one call per language reads ONLY the target text and writes a
//                literal English reading. It never sees the English source, so a
//                drift in meaning shows up as a difference the reviewer can see.

export const LANGS = [
  { id: "te", label: "Telugu", script: "తెలుగు", region: "Andhra Pradesh and Telangana" },
  { id: "hi", label: "Hindi", script: "हिन्दी", region: "North and Central India, and Hindi speakers in the South" },
  { id: "ta", label: "Tamil", script: "தமிழ்", region: "Tamil Nadu, and Tamil speakers elsewhere" },
];

export const TYPES = [
  { id: "social", label: "Social posts", count: 2 },
  { id: "blog", label: "Short blog article", count: 1 },
  { id: "product", label: "Product descriptions", count: 3 },
  { id: "whatsapp", label: "WhatsApp messages", count: 2 },
];

export const TONES = [
  { id: "warm", label: "Warm and homely" },
  { id: "festive", label: "Festive" },
  { id: "plain", label: "Plain and clear" },
  { id: "premium", label: "Premium and calm" },
];

// Proposed prices, shown on the landing page. Not validated with customers.
// packs: content packs a client may generate per month (one pack = 2 posts, 1 blog,
// 3 product descriptions, 2 WhatsApp messages in each chosen language).
export const PLANS = [
  { id: "starter", name: "Starter", price: 1499, packs: 6, langs: 1 },
  { id: "studio", name: "Studio", price: 3999, packs: 10, langs: 3 },
  { id: "agency", name: "Agency", price: 9999, packs: 30, langs: 3, brands: 5 },
];

const LIMITS = {
  business: 60, city: 40, sells: 300, audience: 300, campaign: 400,
  facts: 600, keep_english: 200, avoid: 300, source: 4000,
};

// Normalise and bound a brief that came from a form or an HTTP body.
export function cleanBrief(raw = {}) {
  const pick = (k) => String(raw[k] ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, LIMITS[k] ?? 80);
  const ids = (list) => list.map((x) => x.id);
  const subset = (v, list) => {
    const allowed = ids(list);
    const got = Array.isArray(v) ? v.filter((x) => allowed.includes(x)) : [];
    return [...new Set(got)];
  };
  return {
    business: pick("business"),
    city: pick("city"),
    sells: pick("sells"),
    audience: pick("audience"),
    campaign: pick("campaign"),
    facts: pick("facts"),
    tone: ids(TONES).includes(raw.tone) ? raw.tone : "warm",
    keep_english: pick("keep_english"),
    avoid: pick("avoid"),
    languages: subset(raw.languages, LANGS),
    types: subset(raw.types, TYPES),
    source: pick("source"),
  };
}

export function briefProblems(b) {
  const out = [];
  if (!b.business) out.push("Add the business name.");
  if (!b.sells) out.push("Say what the business sells.");
  if (!b.campaign && !b.source) out.push("Describe the campaign, or paste English content to translate.");
  if (!b.languages.length) out.push("Pick at least one language.");
  if (!b.types.length) out.push("Pick at least one kind of content.");
  return out;
}

// ---------- JSON schemas (used as output_config.format) ----------
const str = { type: "string" };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

export const DRAFT_SCHEMA = obj({
  items: {
    type: "array",
    items: obj({
      id: str,
      kind: { type: "string", enum: TYPES.map((t) => t.id) },
      title: str,
      source_en: str,
    }),
  },
  pack_notes: { type: "array", items: str },
});

export const LOCALISE_SCHEMA = obj({
  items: {
    type: "array",
    items: obj({
      id: str,
      text: str,
      confidence: { type: "string", enum: ["good", "check"] },
      notes: { type: "array", items: str },
    }),
  },
  pack_notes: { type: "array", items: str },
});

export const BACK_SCHEMA = obj({
  items: { type: "array", items: obj({ id: str, back_en: str }) },
});

// ---------- System prompts ----------
export const DRAFT_SYSTEM = `You are Lipi Studio's copywriter. You write short English marketing content for small Indian businesses. That English is the source a translator will later localise into Indian languages, so write it plainly: short sentences, no wordplay or idioms that only work in English.

Rules:
- Use only facts in the brief: names, products, prices, dates, delivery areas. Never invent discounts, awards, reviews, testimonials, certifications or health claims.
- If something the content needs is missing (a phone number, a date), write a square-bracket placeholder such as [phone number].
- Follow the "avoid" list in the brief exactly.
- Social posts: 2 to 4 sentences. Blog article: a title line, then 3 short paragraphs, under 180 words. Product descriptions: 1 to 2 sentences ending with pack size and price. WhatsApp messages: under 40 words, one clear action.
- Give each item a short id in lower-case-with-dashes.
In pack_notes, list anything the owner should confirm before publishing.`;

export const LOCALISE_SYSTEM = `You are Lipi Studio's localiser for {LANG}. You rewrite English marketing content for {LANG} readers in {REGION}, the way a careful local copywriter would.

Rules:
- Localise, don't transliterate word by word. Use the everyday words local readers use for the products, the festival and the meal, and say in notes when you changed a name or an image (for example a festival that goes by another name in this region).
- Keep every fact exactly: prices, sizes, dates, delivery areas, product names. Keep words from the brief's keep_english list in English. Keep square-bracket placeholders unchanged.
- Write in {LANG} script, grammatical and natural. Prefer a plain sentence you are sure of over a clever one you are not. Never invent words.
- Add nothing the English doesn't say. No new claims, especially no health claims.
- Mark confidence "check" for any item where you are unsure of a word, a register or a cultural fit, and say exactly what to check in notes. Mark "good" only when you have no specific doubt. A native speaker reviews every item either way.
- If the content may not fit this audience (for example a delivery area that excludes their region), say so in pack_notes.`;

export const BACK_SYSTEM = `You read {LANG} marketing text and write a literal English reading of it, so that a business owner who doesn't read {LANG} can check what it says.

Rules:
- Translate what the text says, not what you think it meant to say. Keep its order and its claims.
- Where a phrase is idiomatic, give the plain meaning and the literal words in brackets, for example: home-cooked taste (literally 'taste of the hand').
- Keep prices, numbers, brand names, hashtags meaning and placeholders.
- Do not correct, improve or comment.`;

const fill = (s, lang) => s.replaceAll("{LANG}", lang.label).replaceAll("{REGION}", lang.region);
const langOf = (id) => LANGS.find((l) => l.id === id);

// The brief goes in as data, wrapped in tags, so the model treats it as data.
const briefBlock = (b) => `<brief>\n${JSON.stringify({ ...b, source: undefined }, null, 2)}\n</brief>`;

function wanted(b) {
  return b.types.map((id) => {
    const t = TYPES.find((x) => x.id === id);
    return `${t.count} × ${t.label.toLowerCase()} (kind "${t.id}")`;
  }).join("\n");
}

export function buildDraftRequest(b, model) {
  const pasted = b.source
    ? `\n\nThe business pasted this English content. Use it as the source for the matching items, lightly edited for length, and write the rest from the brief:\n<pasted_content>\n${b.source}\n</pasted_content>`
    : "";
  return {
    model,
    max_tokens: 4000,
    system: DRAFT_SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: DRAFT_SCHEMA } },
    messages: [{ role: "user", content: `Write the English source content for this business.\n\n${briefBlock(b)}${pasted}\n\nItems wanted:\n${wanted(b)}` }],
  };
}

export function buildLocaliseRequest(b, langId, items, model) {
  const lang = langOf(langId);
  return {
    model,
    max_tokens: 8000,
    system: fill(LOCALISE_SYSTEM, lang),
    output_config: { effort: "high", format: { type: "json_schema", schema: LOCALISE_SCHEMA } },
    messages: [{
      role: "user",
      content: `Localise these items into ${lang.label}. Return one entry per id.\n\n${briefBlock(b)}\n\n<items>\n${JSON.stringify(items.map(({ id, kind, source_en }) => ({ id, kind, source_en })), null, 2)}\n</items>`,
    }],
  };
}

export function buildBackRequest(langId, localised, model) {
  const lang = langOf(langId);
  return {
    model,
    max_tokens: 6000,
    system: fill(BACK_SYSTEM, lang),
    output_config: { effort: "medium", format: { type: "json_schema", schema: BACK_SCHEMA } },
    messages: [{
      role: "user",
      content: `Write a literal English reading of each item. Return one entry per id.\n\n<items>\n${JSON.stringify(localised.map(({ id, text }) => ({ id, text })), null, 2)}\n</items>`,
    }],
  };
}

// Merge the three stages into the pack shape the review screen uses.
export function assemblePack(b, draft, perLang) {
  const items = draft.items.map((it) => {
    const out = {};
    for (const [lang, { localised, back }] of Object.entries(perLang)) {
      const l = localised.items.find((x) => x.id === it.id);
      const r = back.items.find((x) => x.id === it.id);
      if (l) out[lang] = { text: l.text, back_en: r?.back_en ?? "", confidence: l.confidence, notes: l.notes };
    }
    return { ...it, out };
  });
  const notes = [...draft.pack_notes, ...Object.entries(perLang).flatMap(([lang, v]) => v.localised.pack_notes.map((n) => `${langOf(lang).label}: ${n}`))];
  return { id: `${b.business.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`, business: b.business, written_by: "claude", languages: Object.keys(perLang), pack_notes: notes, items };
}
