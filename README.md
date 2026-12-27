# Lipi Studio — AI regional language content studio (MVP)

A small business fills in one English brief and gets, in Telugu, Hindi and Tamil:

- 2 social posts (Instagram / Facebook) with hashtags
- 1 short blog article
- 3 product descriptions
- 2 WhatsApp messages (a broadcast and an order confirmation)

Every line sits beside an **English reading** of what it actually says. The owner approves it, edits it, or sends it for native-speaker review. Only approved lines export (Markdown, CSV or JSON).

Target plan from the business list: **Studio, ₹3,999 a month × 10 clients**. Starter ₹1,499 and Agency ₹9,999 are shown too. All prices are proposals, not tested with customers.

The sample pack is for **Ammamma's Millet Kitchen, Vijayawada**, a fictional millet snack maker with a Sankranti gift box.

## Language quality: read this first

- The sample pack was **written by hand for this demo**, not by a model. It is careful but not native-checked. Lines with a specific doubt are marked `check` with the reason: 5 of the 24 lines (4 Tamil, 1 Hindi).
- Tamil is the language I am least sure of. Several Tamil lines are marked `check` (for example ragi as கேழ்வரகு vs ராகி, and சோளம் meaning jowar vs maize in some areas).
- **Before selling, get a native speaker of each language to review the sample pack** and the first month of client work. Budget for this as a real cost per piece.
- The pack also shows the kind of thing a good localiser catches: Tamil copy says Pongal instead of Sankranti, and the Tamil posts warn that delivery doesn't reach Tamil Nadu.

## How generation works (with an API key)

`app/lib/prompts.js` builds three kinds of request, each with a JSON schema in `output_config.format` so the reply always renders:

1. **Draft** — one call writes the English source items from the brief (or tidies English the business pasted in).
2. **Localise** — one call per language, in parallel, rewrites the items for that language and region, with `confidence` (`good` / `check`) and notes.
3. **Read back** — one call per language reads **only the target text** and writes a literal English reading. It never sees the English source, so a drift in meaning shows up as a visible difference.

The brief is passed inside `<brief>` tags and treated as data. Facts, prices, placeholders like `[name]` and the keep-in-English list must survive unchanged; the tests check this on the sample pack.

## Layout

```
app/                     static studio + landing page (no build step)
  index.html styles.css app.js
  lib/prompts.js         languages, plans, brief cleaning, system prompts, schemas, request builders
  lib/sample-pack.js     the hand-written sample brief and pack
  lib/export.js          Markdown / CSV / JSON export of approved lines
server/core.js           the API, shared by both servers: stages, sign-in by access code, monthly quota, reviews
server/server.mjs        local Node 22 server, in-memory store, no sign-in
worker/index.js          Cloudflare Worker entry: static assets + /api/*
worker/d1-store.js       the same store on Cloudflare D1
db/schema.sql            D1 tables: clients, usage, packs, reviews
wrangler.toml            Worker config (secrets are set in the Cloudflare dashboard)
HOSTING-PLAN.md          accounts, costs and deploy steps
scripts/write-sample-pack.mjs  writes sample-pack/ (JSON, Markdown for a reviewer, CSV)
sample-pack/             ammammas-sankranti-2027.{json,md,csv}
tests/                   node --test: sample pack checks, API flow on memory and D1 (node:sqlite), Worker routing
```

## Run it

```bash
npm install
ant auth login        # or set ANTHROPIC_API_KEY
npm start             # http://localhost:8788
npm test
npm run sample        # regenerate sample-pack/
```

Without credentials (or with `LIPI_DEMO=1`) the server runs in demo mode: the sample brief produces the sample pack, and any other brief shows the exact requests that would be sent.

The browser runs a pack as separate requests (`/api/draft`, then `/api/localise` and `/api/back` per language), so each request is one Claude call. See `server/core.js` for the full list of endpoints.

Settings: `LIPI_MODEL` (default `claude-opus-5-6`; under zero data retention use `claude-opus-5-5`), `PORT` (default 8788). Hosted, each client has a monthly pack limit from their plan.

Cost note: one pack is 1 + 2 × (number of languages) calls, so 7 calls for three languages. Measure real token use on a few briefs before fixing prices.

## Needed to go live

See `HOSTING-PLAN.md` for the accounts, costs and deploy steps. In short:

1. Native-speaker reviewers for Telugu, Hindi and Tamil (review the sample, then paid per piece).
2. A Claude Console account with an API key in a workspace that has a monthly spend limit.
3. The GitHub, Cloudflare and Razorpay accounts PelliVerse also needs, plus a domain.
4. Terms, privacy and refund pages.
5. Check the name "Lipi Studio" is free to use as a brand.

None of these accounts were created for this demo, and nothing was deployed outside the private demo page.
