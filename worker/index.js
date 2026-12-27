// Lipi Studio on Cloudflare Workers.
// Static files in app/ are served by Workers static assets; this Worker answers /api/*.
//
// Bindings (wrangler.toml): ASSETS (static assets), DB (D1 database).
// Vars: LIPI_MODEL.
// Secrets (set in the Cloudflare dashboard, never in files or chat):
//   ANTHROPIC_API_KEY, CODE_PEPPER, ADMIN_TOKEN
import { createApi, ApiError } from "../server/core.js";
import { D1Store } from "./d1-store.js";

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });

export async function handleRequest(req, env, deps = {}) {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
  try {
    // Only this site may call the API from a browser.
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) throw new ApiError(403, "This request came from another site.");
    let body = null;
    if (req.method === "POST" || req.method === "PUT") {
      const text = await req.text();
      if (text.length > 64 * 1024) throw new ApiError(413, "The request is too large.");
      try { body = text ? JSON.parse(text) : null; } catch { throw new ApiError(400, "The request was not valid JSON."); }
    }
    let anthropic = deps.anthropic;
    if (anthropic === undefined) {
      anthropic = null;
      if (env.ANTHROPIC_API_KEY) {
        const { default: Anthropic } = await import("@anthropic-ai/sdk");
        anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
      }
    }
    const api = createApi({
      anthropic,
      model: env.LIPI_MODEL || "claude-opus-5-6",
      store: deps.store || new D1Store(env.DB),
      requireAuth: true,
      pepper: env.CODE_PEPPER,
      adminToken: env.ADMIN_TOKEN,
    });
    const r = await api({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: { authorization: req.headers.get("authorization") || "" }, body });
    return json(r.status, r.body);
  } catch (err) {
    if (err instanceof ApiError) return json(err.status, { error: err.message });
    console.error("unhandled", err?.stack || err);
    return json(500, { error: "Something went wrong. Try again." });
  }
}

export default { fetch: (req, env) => handleRequest(req, env) };
