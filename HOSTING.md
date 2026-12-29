# Hosting Regional Content (Lipi Studio)

Adapted from the cloud build's `HOSTING-PLAN.md` (27 Dec 2026). That build ran as a Cloudflare Worker with D1; this build is a Python/Flask app, so it runs as one Docker container with a small persistent disk. Nothing has been deployed. Every account below is for the owner to open.

## What runs

| Part | Where | Notes |
|---|---|---|
| Review desk (`/`), pricing page (`/pricing`), JSON API | `Dockerfile`: gunicorn, 1 worker, 8 threads | One worker because the JSON store is one file guarded by an in-process lock |
| Data | `/data/store.json` on a persistent disk | Projects, review logs and client records (hashes of access codes only) |
| Writing | Claude API through the `anthropic` provider | `REGIONAL_CONTENT_MODEL` (default `claude-opus-5-5`), `REGIONAL_CONTENT_READBACK=blind` for the blind read-back |
| Payments | Razorpay payment link per client, by hand at first | Not built into the app |

## Hosted mode

`LIPI_HOSTED=1` turns on sign-in. Every API call except `/api/health`, `/api/meta`, `/api/plans` and `/api/sample-brief` then needs `Authorization: Bearer <access code>`; the review page asks for the code and keeps it for that browser tab. Each client sees only its own projects. Plans (from `regional_content/accounts.py`, proposals not tested with customers):

| Plan | Price (INR / month, before GST) | Projects a month | Languages |
|---|---|---|---|
| Starter | 1,499 | 6 | 1 |
| Studio | 3,999 | 10 | 3 |
| Agency | 9,999 | 30 | 3 |

A project counts when it is generated. Add a client and get its one-time access code:

```bash
# on the server (Render: Shell tab), or locally against the same store file
LIPI_CODE_PEPPER=... python -m regional_content add-client --name "Ammamma Foods" --plan studio
python -m regional_content clients                 # list clients and this month's use
python -m regional_content set-active <id> off     # switch off a client who stops paying
```

```powershell
# Windows PowerShell, locally
$env:LIPI_CODE_PEPPER="..."; .venv\Scripts\python -m regional_content add-client --name "Ammamma Foods" --plan studio
```

Or over HTTPS with the admin token: `POST /api/admin/clients` `{"name": "...", "plan": "studio"}` and `POST /api/admin/clients/<id>/active` `{"active": false}`, both with `Authorization: Bearer $LIPI_ADMIN_TOKEN`. Only a SHA-256 hash of each code (with `LIPI_CODE_PEPPER`) is stored, so a lost code is replaced by adding the client again.

## Settings

| Variable | Needed | Meaning |
|---|---|---|
| `LIPI_HOSTED` | hosted | `1` turns on access codes and plan limits |
| `LIPI_CODE_PEPPER` | hosted | 16+ random characters; the server refuses to start in hosted mode without it |
| `LIPI_ADMIN_TOKEN` | for the admin endpoints | long random string; without it the endpoints answer 403 |
| `ANTHROPIC_API_KEY` | for Claude | without it, only the demo provider works |
| `REGIONAL_CONTENT_STORE` | | `/data/store.json` in the image |
| `REGIONAL_CONTENT_MODEL`, `REGIONAL_CONTENT_READBACK` | | see README.md |
| `PORT` | | 8000 in the image |

## Run the image locally

```bash
docker build -t regional-content .
docker run --rm -p 8000:8000 -v rc-data:/data -e LIPI_HOSTED=1 -e LIPI_CODE_PEPPER=change-me-0123456789 regional-content
```

Without `LIPI_HOSTED` the container runs the open local desk: do not expose that on the internet.

## Render

`render.yaml` is a Render Blueprint: a Docker web service in Singapore with a 1 GB disk at `/data`, `/api/health` as the health check, and deploys that wait for the GitHub checks. A persistent disk needs a paid instance type (`starter` in the file; check Render's current price). Secrets (`ANTHROPIC_API_KEY`, `LIPI_CODE_PEPPER`, `LIPI_ADMIN_TOKEN`) are marked `sync: false`, so Render asks for them when the Blueprint is created; the owner types them into the dashboard.

1. In Render, choose New > Blueprint and pick the GitHub repository.
2. Enter the three secrets when asked.
3. Open the Shell tab and add yourself as the first client (command above).
4. Smoke test on a phone: open the site, enter the code, generate from the sample brief, approve a few lines, export, and check that pack's cost on the Claude Console's usage page.

## Monthly cost (estimates carried over from the cloud build's plan)

The Claude figures are estimates from that build's sample pack, not measured on this app. Measure real projects before fixing prices; Indian scripts use more tokens per word than English. With `REGIONAL_CONTENT_READBACK=blind`, a project is 1 + (number of languages) calls.

| Item | At launch | 10 Studio clients |
|---|---|---|
| Revenue (₹3,999 × clients) | ₹0 | ₹39,990 |
| Claude API | a few hundred rupees of tests | measure first; the cloud plan estimated about ₹10,500 on Opus 5.6 for 10 × 10 packs plus re-runs |
| Render web service + 1 GB disk | check Render's price list | same |
| Domain (.in, about ₹616 + GST a year) | about ₹60 a month | about ₹60 a month |
| Razorpay (about 2% + 18% GST on the fee) | ₹0 | about ₹940 |
| Native-speaker review | get quotes | likely the largest cost after Claude |

## Accounts, in this order (owner)

1. **Claude Console**: add credits, create a workspace with a monthly spend limit, create an API key there.
2. **Domain**: check the name and the trademark first.
3. **Render**: connect the GitHub account that holds this repository.
4. **Razorpay**: payment links per client once KYC is approved. The site needs terms, privacy and refund pages first.

## CI

`.github/workflows/ci.yml`: pytest (all suites, including the Flask API tests), the Playwright e2e test, a Docker build, and a hosted-mode smoke test of the image (`/api/health` 200, `/api/projects` 401 without a code, `/api/plans` lists the plans).

## Known limits

- One access code per client business; no staff accounts.
- The JSON store suits a handful of clients. Move to SQLite or Postgres before many clients or more than one worker.
- Terms, privacy and refund pages, contact details and a payment flow are not built.
