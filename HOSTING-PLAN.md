# Lipi Studio hosting plan (Dec 27, 2026)

Short version: run Lipi Studio as one Cloudflare Worker with a D1 database, on the same GitHub, Cloudflare and Razorpay accounts PelliVerse needs. The only new account is a Claude Console account for the API key. The code for this is written and tested (`worker/`, `db/schema.sql`, `wrangler.toml`).

Prices: Cloudflare Workers and D1 limits read on Cloudflare's docs on Dec 27, 2026. Claude API prices from Anthropic's model list (cached Dec 10, 2026). Domain and Razorpay figures come from the PelliVerse plan (read Dec 26). USD to INR taken as about ₹88; check the day's rate.

## Stack

| Part | Service | Why |
|---|---|---|
| Studio page (app/) | Cloudflare Workers static assets | Free on every plan; HTTPS and DNS included |
| API (/api/*) | Same Worker (`worker/index.js`) | A request may wait on Claude as long as the browser stays connected; only CPU time is limited, and waiting doesn't count |
| Database | Cloudflare D1 | Clients, monthly usage, packs and reviews. Free plan: 5 GB, 5 million rows read and 100,000 written a day, far above 10 clients. One vendor, and it doesn't pause when idle |
| Writing | Claude API, `claude-opus-5-6` | Set with the `LIPI_MODEL` variable |
| Payments | Razorpay | Start with a monthly payment link per client; automate with Razorpay Subscriptions once there are more than 10 clients |

How a pack runs: the browser calls one endpoint per stage (English draft, then each language's writing and read-back in parallel), so each request is one Claude call and the screen shows real progress. If one language fails, the others still finish and can be reviewed.

How clients sign in: you add a client with the admin endpoint and get a one-time access code like `LIPI-7KQ2-M9XD` to give them. Only a hash of the code is stored. Set `active = 0` in the `clients` table to switch off a client who stops paying. Each plan has a monthly pack limit (Starter 6 packs in 1 language, Studio 10, Agency 30); a pack counts when its English draft is written.

## Monthly cost

Claude cost per pack is an estimate from the sample pack's length, not measured yet. A pack is 7 calls for three languages: about 18,000 input and 36,000 output tokens, counting the model's thinking. Indian scripts use more tokens per word than English, so measure real packs before fixing prices.

| Model | Price per million tokens (input / output) | One 3-language pack | 10 Studio clients, 10 packs each, plus 50% re-runs |
|---|---|---|---|
| Claude Opus 5.6 (as built) | $4 / $20 | about $0.80 (~₹70) | about ₹10,500 |
| Claude Sonnet 5.6 | $2 / $10 | about $0.40 (~₹35) | about ₹5,300 |
| Claude Haiku 5.5 | $0.10 / $0.50 | about $0.02 (~₹2) | about ₹300 |

Only switch models after a native speaker compares the same briefs written by each. Language quality is what clients pay for, so I haven't changed the model.

| Item | At launch | 10 Studio clients |
|---|---|---|
| Revenue (₹3,999 × clients) | ₹0 | ₹39,990 |
| Claude API (Opus 5.6) | a few hundred rupees of tests | ~₹10,500 |
| Cloudflare Workers Paid ($5) | ₹0 on the free plan | ~₹440 |
| Domain (.in, ~₹616 + GST a year) | ~₹60 | ~₹60 |
| Razorpay (2% + 18% GST on the fee, ~₹94 per ₹3,999) | ₹0 | ~₹940 |
| Native-speaker review | get quotes | not yet known; likely the largest cost after Claude |
| Total before review | ~₹60 | ~₹12,000 |

I suggest moving to Workers Paid ($5) before the first paying client. The free plan allows 10 ms of CPU per request, and reading a long Claude reply can come close to that.

## Accounts, in this order (you open them)

1. **Claude Console** at platform.claude.com: add credits, create a workspace for Lipi Studio with a monthly spend limit (about $150 to start), then create an API key in that workspace. Claude Opus 5.6 needs the organization on the standard 30-day data retention.
2. **Domain**: check that lipistudio.in (or your choice) is free, and search the trademark first. Buy it at a registrar, or through Cloudflare.
3. **GitHub**: a new private repository `lipi-studio` on the account you're opening for PelliVerse, connected to Claude so I can push the code.
4. **Cloudflare**: the same account as PelliVerse. Add the domain there.
5. **Razorpay**: the same account as PelliVerse, once its KYC is approved. Lipi Studio needs its own terms, privacy and refund pages on the site.

Secrets go into the Cloudflare dashboard (Worker, then Settings, then Variables and secrets), entered by you, never sent in chat: `ANTHROPIC_API_KEY`, `CODE_PEPPER` and `ADMIN_TOKEN` (two long random strings).

## Deploy steps once the accounts exist (each waits for your yes)

1. Push the source to the private GitHub repository.
2. Create the database: `npx wrangler d1 create lipi-studio`, put its id in `wrangler.toml`, then `npx wrangler d1 execute lipi-studio --remote --file db/schema.sql`.
3. In Cloudflare, connect the GitHub repository to a new Worker with Cloudflare's Git integration. Each push to main then deploys.
4. Add the three secrets, then the custom domain. HTTPS is automatic.
5. Add yourself as the first client:
   ```bash
   curl -X POST https://lipistudio.in/api/admin/clients \
     -H "authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
     -d '{"name":"Test","plan":"studio"}'
   ```
   The reply holds the access code. It's shown once.
6. Smoke test on a phone: sign in with the code, run the sample brief, approve a few lines, export, and check the cost of that pack in the Console's usage page.
7. Have native speakers review that first live pack beside the hand-written sample before you offer the service.
8. Add terms, privacy and refund pages, then send the first client their code and a Razorpay payment link.

## Known limits

- One access code per client business; no staff accounts yet.
- After an owner edits a line, its English reading is still of the first draft. Re-reading edited lines is a small next step.
- The admin task (adding or switching off clients) is a command, not a screen. A small admin page can come once there are more than a handful of clients.
