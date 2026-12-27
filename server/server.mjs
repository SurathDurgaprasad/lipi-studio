// Lipi Studio local server: serves the studio (app/) and the same API as the
// Cloudflare Worker, with an in-memory store and no sign-in. For development.
//
//   npm install && npm start            -> http://localhost:8788
//
// Credentials: `ant auth login` or ANTHROPIC_API_KEY. Without credentials the
// server runs in demo mode and the browser shows the hand-written sample pack.

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi, MemoryStore, ApiError } from "./core.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(here, "../app");
const PORT = Number(process.env.PORT || 8788);
const MODEL = process.env.LIPI_MODEL || "claude-opus-5-6";
const DEMO = process.env.LIPI_DEMO === "1";

let anthropic = null;
if (!DEMO) {
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    anthropic = new Anthropic(); // resolves ANTHROPIC_API_KEY or an `ant auth login` profile
  } catch (err) {
    console.warn("Claude not available, running in demo mode:", err.message);
  }
}

const api = createApi({ anthropic, model: MODEL, store: new MemoryStore(), requireAuth: false });

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readJson(req, limit = 64 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new ApiError(413, "The request is too large.");
    chunks.push(c);
  }
  if (!chunks.length) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ApiError(400, "The request was not valid JSON."); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      const body = ["POST", "PUT"].includes(req.method) ? await readJson(req) : null;
      const r = await api({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body });
      return send(res, r.status, r.body);
    }
    if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
    const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = path.resolve(APP_DIR, "." + rel);
    if (!file.startsWith(APP_DIR + path.sep)) return send(res, 403, { error: "Forbidden" });
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return send(res, 404, { error: "Not found" });
    return send(res, 200, await readFile(file), TYPES[path.extname(file)] || "application/octet-stream");
  } catch (err) {
    if (!(err instanceof ApiError)) console.error(err);
    return send(res, err.status || 500, { error: err instanceof ApiError ? err.message : "Something went wrong. Try again." });
  }
});

server.listen(PORT, () => console.log(`Lipi Studio on http://localhost:${PORT} (${anthropic ? "Claude: " + MODEL : "demo mode"})`));
