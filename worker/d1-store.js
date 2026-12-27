// The MemoryStore interface (server/core.js) on Cloudflare D1. Schema: db/schema.sql.
const J = (v) => JSON.stringify(v);
const P = (s) => (s == null ? null : JSON.parse(s));

export class D1Store {
  constructor(db) { this.db = db; }
  async createClient(c) {
    await this.db.prepare("INSERT INTO clients (id, name, plan, code_hash, active, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(c.id, c.name, c.plan, c.code_hash, c.active, c.created_at).run();
  }
  async clientByHash(h) {
    return (await this.db.prepare("SELECT id, name, plan, active FROM clients WHERE code_hash = ?").bind(h).first()) || null;
  }
  async getUsage(id, m) {
    const r = await this.db.prepare("SELECT packs, calls, input_tokens AS input, output_tokens AS output FROM usage WHERE client_id = ? AND month = ?").bind(id, m).first();
    return r || { packs: 0, calls: 0, input: 0, output: 0 };
  }
  async addUsage(id, m, d) {
    await this.db.prepare(
      `INSERT INTO usage (client_id, month, packs, calls, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (client_id, month) DO UPDATE SET packs = packs + excluded.packs, calls = calls + excluded.calls,
         input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens`,
    ).bind(id, m, d.packs, d.calls, d.input, d.output).run();
  }
  async createPack(p) {
    await this.db.prepare("INSERT INTO packs (id, client_id, brief, draft, stages, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(p.id, p.client_id, J(p.brief), J(p.draft), J(p.stages), p.created_at).run();
  }
  async getPack(id, clientId) {
    const r = await this.db.prepare("SELECT * FROM packs WHERE id = ? AND client_id = ?").bind(id, clientId).first();
    return r ? { ...r, brief: P(r.brief), draft: P(r.draft), stages: P(r.stages) || {} } : null;
  }
  async saveStage(id, lang, kind, data) {
    // json_set keeps the other languages' stages, even when two run at once.
    await this.db.prepare("UPDATE packs SET stages = json_set(COALESCE(stages, '{}'), ?, json(?)) WHERE id = ?")
      .bind(`$.${lang}.${kind}`, J(data), id).run();
  }
  async listPacks(clientId) {
    const { results } = await this.db.prepare("SELECT id, json_extract(brief, '$.business') AS business, created_at FROM packs WHERE client_id = ? ORDER BY created_at DESC LIMIT 50").bind(clientId).all();
    return results;
  }
  async getReviews(id) {
    const { results } = await this.db.prepare("SELECT item_key, status, text FROM reviews WHERE pack_id = ?").bind(id).all();
    return Object.fromEntries(results.map((r) => [r.item_key, r.text == null ? { status: r.status } : { status: r.status, text: r.text }]));
  }
  async saveReviews(id, rows) {
    if (!rows.length) return;
    const now = new Date().toISOString();
    const st = this.db.prepare(
      `INSERT INTO reviews (pack_id, item_key, status, text, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (pack_id, item_key) DO UPDATE SET status = excluded.status, text = excluded.text, updated_at = excluded.updated_at`,
    );
    await this.db.batch(rows.map(([k, s, t]) => st.bind(id, k, s, t, now)));
  }
}
