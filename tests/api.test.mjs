import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createApi, MemoryStore, hashCode } from "../server/core.js";
import { D1Store } from "../worker/d1-store.js";
import { handleRequest } from "../worker/index.js";
import { SAMPLE_BRIEF } from "../app/lib/sample-pack.js";

// A fake Claude client: answers each stage by looking at the request's schema.
function fakeClaude(log = []) {
  return {
    beta: { messages: { async create(req) {
      log.push(req);
      const props = Object.keys(req.output_config.format.schema.properties);
      const items = JSON.parse(req.messages[0].content.match(/<items>\n([\s\S]*)\n<\/items>/)?.[1] || "[]");
      let data;
      if (props.includes("pack_notes") && !items.length) data = { items: [{ id: "post-1", kind: "social", title: "Post", source_en: "Order by 10 January. ₹799." }], pack_notes: ["Check the date."] };
      else if (props.includes("pack_notes")) data = { items: items.map((i) => ({ id: i.id, text: "జనవరి 10 లోపు ఆర్డర్ చేయండి. ₹799.", confidence: "good", notes: [] })), pack_notes: [] };
      else data = { items: items.map((i) => ({ id: i.id, back_en: "Order before 10 January. ₹799." })) };
      return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(data) }], usage: { input_tokens: 100, output_tokens: 50 } };
    } } },
  };
}

// D1's prepare/bind/first/all/run/batch on node:sqlite, enough for D1Store.
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

const brief = { ...SAMPLE_BRIEF, languages: ["te", "ta"] };

for (const [name, makeStore] of [["memory", () => new MemoryStore()], ["d1", () => new D1Store(fakeD1())]]) {
  test(`${name}: full pack flow with sign-in, quota and reviews`, async () => {
    const store = makeStore();
    const log = [];
    const api = createApi({ anthropic: fakeClaude(log), model: "m", store, requireAuth: true, pepper: "p", adminToken: "admin" });

    await assert.rejects(api({ method: "GET", path: "/api/me" }), /access code/);
    const made = await api({ method: "POST", path: "/api/admin/clients", headers: { authorization: "Bearer admin" }, body: { name: "Ammamma's", plan: "studio" } });
    assert.equal(made.status, 201);
    assert.match(made.body.code, /^LIPI-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const auth = { authorization: `Bearer ${made.body.code.toLowerCase()}` }; // codes are case-insensitive

    const d = await api({ method: "POST", path: "/api/draft", headers: auth, body: { brief } });
    for (const lang of brief.languages) {
      await assert.rejects(api({ method: "POST", path: "/api/back", headers: auth, body: { packId: d.body.packId, lang } }), /before reading it back/);
    }
    await Promise.all(brief.languages.map(async (lang) => {
      await api({ method: "POST", path: "/api/localise", headers: auth, body: { packId: d.body.packId, lang } });
      await api({ method: "POST", path: "/api/back", headers: auth, body: { packId: d.body.packId, lang } });
    }));
    const back = log.filter((r) => /literal English reading/.test(r.system));
    assert.equal(back.length, 2);
    assert.ok(back.every((r) => !r.messages[0].content.includes("Order by 10 January")), "read-back never sees the English source");

    const got = await api({ method: "GET", path: "/api/pack", query: { id: d.body.packId }, headers: auth });
    assert.deepEqual(Object.keys(got.body.pack.items[0].out).sort(), ["ta", "te"]);
    assert.equal(got.body.pack.items[0].out.te.back_en, "Order before 10 January. ₹799.");

    await api({ method: "PUT", path: "/api/reviews", headers: auth, body: { packId: d.body.packId, reviews: { "post-1:te": { status: "approved", text: "edited" }, "bogus:te": { status: "approved" } } } });
    const again = await api({ method: "GET", path: "/api/pack", query: { id: d.body.packId }, headers: auth });
    assert.deepEqual(again.body.reviews, { "post-1:te": { status: "approved", text: "edited" } });

    const me = await api({ method: "GET", path: "/api/me", headers: auth });
    assert.deepEqual(me.body.usage, { packs: 1, allowed: 10 });
    assert.equal((await api({ method: "GET", path: "/api/packs", headers: auth })).body.packs.length, 1);

    // Another client can't see this pack.
    const other = await api({ method: "POST", path: "/api/admin/clients", headers: { authorization: "Bearer admin" }, body: { name: "Other", plan: "starter" } });
    await assert.rejects(api({ method: "GET", path: "/api/pack", query: { id: d.body.packId }, headers: { authorization: `Bearer ${other.body.code}` } }), /wasn't found/);
    // The starter plan has one language.
    await assert.rejects(api({ method: "POST", path: "/api/draft", headers: { authorization: `Bearer ${other.body.code}` }, body: { brief } }), /1 language/);
  });
}

test("monthly pack quota is enforced", async () => {
  const store = new MemoryStore();
  await store.createClient({ id: "c1", name: "x", plan: "starter", active: 1, code_hash: await hashCode("K", "p") });
  const api = createApi({ anthropic: fakeClaude(), model: "m", store, requireAuth: true, pepper: "p", now: () => new Date("2027-01-15") });
  const h = { authorization: "Bearer K" };
  for (let i = 0; i < 6; i++) await api({ method: "POST", path: "/api/draft", headers: h, body: { brief: { ...brief, languages: ["te"] } } });
  await assert.rejects(api({ method: "POST", path: "/api/draft", headers: h, body: { brief: { ...brief, languages: ["te"] } } }), /all 6 packs/);
});

test("admin endpoint needs the token, inactive clients are refused", async () => {
  const store = new MemoryStore();
  const api = createApi({ anthropic: null, model: "m", store, requireAuth: true, pepper: "p", adminToken: "admin" });
  await assert.rejects(api({ method: "POST", path: "/api/admin/clients", headers: { authorization: "Bearer nope" }, body: { name: "x" } }), /Admin token/);
  await store.createClient({ id: "c1", name: "x", plan: "studio", active: 0, code_hash: await hashCode("K", "p") });
  await assert.rejects(api({ method: "GET", path: "/api/me", headers: { authorization: "Bearer K" } }), /isn't valid/);
});

test("worker: serves assets, blocks other origins, maps errors to JSON", async () => {
  const env = { ASSETS: { fetch: async () => new Response("static") }, CODE_PEPPER: "p", ADMIN_TOKEN: "admin" };
  const deps = { anthropic: null, store: new MemoryStore() };
  assert.equal(await (await handleRequest(new Request("https://lipi.example/"), env, deps)).text(), "static");
  const h = await handleRequest(new Request("https://lipi.example/api/health"), env, deps);
  assert.deepEqual(await h.json(), { mode: "demo", model: null, auth: true });
  const x = await handleRequest(new Request("https://lipi.example/api/me", { headers: { origin: "https://evil.example" } }), env, deps);
  assert.equal(x.status, 403);
  const u = await handleRequest(new Request("https://lipi.example/api/me"), env, deps);
  assert.equal(u.status, 401);
});
