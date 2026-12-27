// Lipi Studio API, shared by the local Node server (server/server.mjs) and the
// Cloudflare Worker (worker/index.js). Plain ES module, Web APIs only.
//
// The browser runs the stages one request at a time, so each request is one
// Claude call and the screen shows real progress:
//   POST /api/draft          {brief}            -> {packId, items}
//   POST /api/localise       {packId, lang}     -> {lang, done}
//   POST /api/back           {packId, lang}     -> {lang, done}
//   GET  /api/pack?id=...                       -> {pack, reviews}
//   PUT  /api/reviews        {packId, reviews}  -> {saved}
//   GET  /api/packs                             -> {packs: [...]}
//   GET  /api/me                                -> {client, usage}
//   POST /api/admin/clients  {name, plan}       -> {client, code}   (ADMIN_TOKEN)
//
// Clients sign in with an access code that Surath gives them. Only a SHA-256
// hash of the code (with a server-side pepper) is stored.

import { cleanBrief, briefProblems, buildDraftRequest, buildLocaliseRequest, buildBackRequest, assemblePack, LANGS, PLANS } from "../app/lib/prompts.js";

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (s, m) => { throw new ApiError(s, m); };

const enc = new TextEncoder();
export async function hashCode(code, pepper) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(`${pepper}|${String(code).trim().toUpperCase()}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A readable one-time code, e.g. LIPI-7KQ2-M9XD. No 0/O/1/I.
export function newCode() {
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const r = crypto.getRandomValues(new Uint8Array(8));
  const s = [...r].map((x) => abc[x % abc.length]).join("");
  return `LIPI-${s.slice(0, 4)}-${s.slice(4)}`;
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

const month = (now) => now.toISOString().slice(0, 7);

// One Claude call that must return JSON matching the request's schema.
export async function callJSON(anthropic, req, stage) {
  const response = await anthropic.beta.messages.create({
    ...req,
    // If a safety classifier declines, the API retries on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  if (response.stop_reason === "refusal") bad(422, `The model declined the ${stage} step for this brief.`);
  if (response.stop_reason === "schema_enforcement_failed") bad(502, `The ${stage} reply did not match the expected format. Try again.`);
  if (response.stop_reason !== "end_turn") bad(502, `The ${stage} step stopped early (${response.stop_reason}). Try again.`);
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let data;
  try { data = JSON.parse(text); } catch { bad(502, `The ${stage} reply was not valid JSON. Try again.`); }
  return { data, usage: response.usage || {} };
}

/**
 * @param {object} o
 * @param {object|null} o.anthropic  Anthropic SDK client, or null for demo mode
 * @param {string} o.model
 * @param {object} o.store           see MemoryStore for the interface
 * @param {boolean} o.requireAuth    false only for local development
 * @param {string} [o.pepper]        secret mixed into access-code hashes
 * @param {string} [o.adminToken]
 * @param {() => Date} [o.now]
 */
export function createApi(o) {
  const now = o.now || (() => new Date());

  async function who(headers) {
    if (!o.requireAuth) return { id: "local", name: "Local", plan: "agency", active: 1 };
    const m = /^Bearer\s+(.+)$/i.exec(headers.authorization || "");
    if (!m) bad(401, "Enter your access code.");
    const c = await o.store.clientByHash(await hashCode(m[1], o.pepper || ""));
    if (!c || !c.active) bad(401, "That access code isn't valid. Check it, or ask for a new one.");
    return c;
  }

  const planOf = (c) => PLANS.find((p) => p.id === c.plan) || PLANS[0];

  async function addUsage(c, u, { pack = 0 } = {}) {
    await o.store.addUsage(c.id, month(now()), { packs: pack, calls: 1, input: u.input_tokens || 0, output: u.output_tokens || 0 });
  }

  async function ownPack(c, id) {
    const p = typeof id === "string" && id ? await o.store.getPack(id, c.id) : null;
    if (!p) bad(404, "That pack wasn't found.");
    return p;
  }

  function langOk(p, lang) {
    if (!p.brief.languages.includes(lang)) bad(400, "That language isn't in this pack.");
  }

  return async function handle({ method, path, query = {}, headers = {}, body = null }) {
    if (path === "/api/health") return { status: 200, body: { mode: o.anthropic ? "claude" : "demo", model: o.anthropic ? o.model : null, auth: !!o.requireAuth } };

    if (path === "/api/admin/clients" && method === "POST") {
      if (!o.adminToken || !safeEqual(String(headers.authorization || ""), `Bearer ${o.adminToken}`)) bad(403, "Admin token required.");
      const name = String(body?.name || "").trim().slice(0, 80);
      const plan = PLANS.some((p) => p.id === body?.plan) ? body.plan : "studio";
      if (!name) bad(400, "Give the client's business name.");
      const code = newCode();
      const client = { id: crypto.randomUUID(), name, plan, active: 1, created_at: now().toISOString() };
      await o.store.createClient({ ...client, code_hash: await hashCode(code, o.pepper || "") });
      return { status: 201, body: { client, code } };
    }

    const c = await who(headers);

    if (path === "/api/me" && method === "GET") {
      const u = await o.store.getUsage(c.id, month(now()));
      return { status: 200, body: { client: { name: c.name, plan: c.plan }, usage: { packs: u.packs, allowed: planOf(c).packs } } };
    }

    if (path === "/api/packs" && method === "GET") return { status: 200, body: { packs: await o.store.listPacks(c.id) } };

    if (!o.anthropic && ["/api/draft", "/api/localise", "/api/back"].includes(path)) bad(503, "Demo mode: no Claude credentials on the server.");

    if (path === "/api/draft" && method === "POST") {
      const brief = cleanBrief(body?.brief);
      const problems = briefProblems(brief);
      if (problems.length) bad(400, problems.join(" "));
      const plan = planOf(c);
      if (brief.languages.length > plan.langs) bad(403, `Your ${plan.name} plan includes ${plan.langs} language${plan.langs > 1 ? "s" : ""}.`);
      const used = await o.store.getUsage(c.id, month(now()));
      if (used.packs >= plan.packs) bad(429, `You've used all ${plan.packs} packs for this month.`);
      const r = await callJSON(o.anthropic, buildDraftRequest(brief, o.model), "English draft");
      await addUsage(c, r.usage, { pack: 1 });
      const id = crypto.randomUUID();
      await o.store.createPack({ id, client_id: c.id, brief, draft: r.data, stages: {}, created_at: now().toISOString() });
      return { status: 201, body: { packId: id, items: r.data.items } };
    }

    if (path === "/api/localise" && method === "POST") {
      const p = await ownPack(c, body?.packId);
      langOk(p, body.lang);
      const r = await callJSON(o.anthropic, buildLocaliseRequest(p.brief, body.lang, p.draft.items, o.model), `${body.lang} writing`);
      await addUsage(c, r.usage);
      await o.store.saveStage(p.id, body.lang, "localised", r.data);
      return { status: 200, body: { lang: body.lang, done: "localised" } };
    }

    if (path === "/api/back" && method === "POST") {
      const p = await ownPack(c, body?.packId);
      langOk(p, body.lang);
      const loc = p.stages[body.lang]?.localised;
      if (!loc) bad(409, "Write this language before reading it back.");
      const r = await callJSON(o.anthropic, buildBackRequest(body.lang, loc.items, o.model), `${body.lang} read-back`);
      await addUsage(c, r.usage);
      await o.store.saveStage(p.id, body.lang, "back", r.data);
      return { status: 200, body: { lang: body.lang, done: "back" } };
    }

    if (path === "/api/pack" && method === "GET") {
      const p = await ownPack(c, query.id);
      const ready = Object.fromEntries(p.brief.languages.filter((l) => p.stages[l]?.localised && p.stages[l]?.back).map((l) => [l, p.stages[l]]));
      if (!Object.keys(ready).length) bad(409, "This pack has no finished language yet.");
      const pack = { ...assemblePack(p.brief, p.draft, ready), id: p.id };
      return { status: 200, body: { pack, reviews: await o.store.getReviews(p.id) } };
    }

    if (path === "/api/reviews" && method === "PUT") {
      const p = await ownPack(c, body?.packId);
      const valid = new Set(p.draft.items.flatMap((it) => LANGS.map((l) => `${it.id}:${l.id}`)));
      const entries = Object.entries(body.reviews || {}).filter(([k, v]) => valid.has(k) && ["draft", "approved", "flagged"].includes(v?.status)).slice(0, 500);
      await o.store.saveReviews(p.id, entries.map(([k, v]) => [k, v.status, typeof v.text === "string" ? v.text.slice(0, 8000) : null]));
      return { status: 200, body: { saved: entries.length } };
    }

    bad(404, "Not found");
  };
}

// In-memory store for local development and tests. D1Store (worker/d1-store.js)
// implements the same methods on Cloudflare D1.
export class MemoryStore {
  constructor() { this.clients = []; this.usage = new Map(); this.packs = new Map(); this.reviews = new Map(); }
  async createClient(c) { this.clients.push(c); }
  async clientByHash(h) { return this.clients.find((c) => c.code_hash === h) || null; }
  async getUsage(id, m) { return this.usage.get(`${id}|${m}`) || { packs: 0, calls: 0, input: 0, output: 0 }; }
  async addUsage(id, m, d) {
    const u = await this.getUsage(id, m);
    this.usage.set(`${id}|${m}`, { packs: u.packs + d.packs, calls: u.calls + d.calls, input: u.input + d.input, output: u.output + d.output });
  }
  async createPack(p) { this.packs.set(p.id, structuredClone(p)); }
  async getPack(id, clientId) { const p = this.packs.get(id); return p && p.client_id === clientId ? structuredClone(p) : null; }
  async saveStage(id, lang, kind, data) { const p = this.packs.get(id); (p.stages[lang] ||= {})[kind] = data; }
  async listPacks(clientId) {
    return [...this.packs.values()].filter((p) => p.client_id === clientId).map((p) => ({ id: p.id, business: p.brief.business, created_at: p.created_at })).reverse();
  }
  async getReviews(id) { return Object.fromEntries(this.reviews.get(id) || []); }
  async saveReviews(id, rows) {
    const m = this.reviews.get(id) || new Map();
    for (const [k, status, text] of rows) m.set(k, text == null ? { status } : { status, text });
    this.reviews.set(id, m);
  }
}
