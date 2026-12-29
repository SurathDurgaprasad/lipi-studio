# regional-content

A local tool that turns an English content brief into Telugu, Hindi and Tamil copy, then makes a person
approve it line by line before anything can be exported.

- **Input:** an English brief (topic, audience, tone, format, product, key facts, call to action, banned
  words, and a glossary of brand terms that must stay in English or use a fixed translation).
- **Generation:** a provider interface with two providers:
  - `demo`: offline and deterministic, built on a small phrase bank. Works without any key.
  - `anthropic`: Claude through the Anthropic Python SDK (model `claude-opus-5-5` by default, key from
    `ANTHROPIC_API_KEY`). Uses structured JSON output and the server-side refusal fallback.
- **Segmented output:** one line per idea (headline, each key fact, CTA). Each line has the English source,
  the translation, an English back-translation, the language and a status
  (`pending`, `approved`, `rejected`, `edited`).
- **Quality checks per line:** script (Telugu / Devanagari / Tamil, with stray Latin flagged except glossary
  terms, emails and URLs), glossary enforcement, banned words, numbers/dates/prices preserved exactly, and a
  per-line length limit for the format.
- **Review UI:** a local web page with a table per language, approve / reject / inline edit / comment per
  line, a progress bar and per-line status ribbon, filters and keyboard shortcuts. State is saved in a local
  JSON file.
- **Export:** only approved lines, as docx, xlsx, CSV, JSON or plain text, with the review log (who did what,
  when). Export is blocked while any line is pending or edited-but-unapproved, unless you ask for a partial
  export.
- **Blind read-back (optional):** with `REGIONAL_CONTENT_READBACK=blind`, the Claude provider makes one more
  call per language that sees only the translated lines, never the English, and writes what they actually say.
  A drift in meaning then shows up as a difference the reviewer can see. (From the cloud build's read-back stage.)
- **Hosted mode (optional):** `LIPI_HOSTED=1` adds client access codes, per-client projects and monthly plan
  limits (Starter, Studio, Agency), a `/pricing` page, a Docker image and a Render Blueprint. See
  [HOSTING.md](HOSTING.md). Without it the app is the local, single-user review desk described below.

All Telugu, Hindi and Tamil text in this repository was drafted by an AI assistant. It is listed in
[NATIVE_REVIEW.md](NATIVE_REVIEW.md) and needs native-speaker review. The sample brand (Zentarra), phone
number and email are invented.

## Setup (built on Windows 11, Python 3.14, Node 24)

```powershell
# Windows
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
npm install            # only needed for the Playwright e2e test
```

```bash
# Linux / macOS
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm install                       # only needed for the Playwright e2e test
npx playwright install chromium   # only where no matching Chromium is installed yet
```

On Linux/macOS use `.venv/bin/python` wherever this README says `.venv\Scripts\python`.

Playwright's Chromium must already be installed (this project pins `@playwright/test` 1.62.0, which uses
chromium-1234). Do not run `playwright install` here.

## Usage

### Web app

```powershell
.venv\Scripts\python -m regional_content serve          # http://127.0.0.1:8765
```

1. Type your name in **Reviewing as** (it goes into the review log).
2. Edit the sample brief in the form, or as JSON under **Edit the brief as code** (fixed glossary
   translations are set there), pick a provider, and choose **Generate draft**.
3. Review each language tab. Approve, reject, edit inline (and give the English meaning of your edit), or
   comment. Filters: All, Pending, Edited, Approved, Rejected, Has issues.
4. Export from the panel at the bottom. If lines are still pending you get a message saying how many and in
   which language; tick **Export only the approved lines now** for a partial export.

Keyboard: `j` / `k` move between lines, `a` approve, `r` reject, `e` edit, `c` comment,
`Ctrl+Enter` save an edit, `Esc` cancel.

Stop the server with `Ctrl+C`.

### Command line

```powershell
.venv\Scripts\python -m regional_content generate examples\sample_brief.json --provider demo
.venv\Scripts\python -m regional_content status <project-id>
.venv\Scripts\python -m regional_content export <project-id> --format docx --out out\copy.docx
.venv\Scripts\python -m regional_content export <project-id> --format csv --out out\copy.csv --allow-partial
```

`export` exits with code 2 and prints the reason when export is blocked. `--store PATH` (before the command)
uses a different JSON store.

`--provider auto` (the default for `generate`) uses Claude when `ANTHROPIC_API_KEY` is set and the demo
provider otherwise.

### Brief format

See [examples/sample_brief.json](examples/sample_brief.json).

| Field | Required | Notes |
|---|---|---|
| `topic`, `audience`, `tone` | yes | free text |
| `format` | yes | `social_post`, `ad_copy`, `product_description`, `whatsapp_message`, `short_article` |
| `key_facts` | yes | list; each becomes one line |
| `product`, `cta` | no | add a headline line and a CTA line |
| `languages` | no | any of `te`, `hi`, `ta` (default all three) |
| `banned_words` | no | checked in the translation and the back-translation (whole word for English) |
| `glossary` | no | `{"term": "Zentarra", "mode": "keep"}` or `{"term": "Millet Mix", "mode": "fixed", "translations": {"te": "..."}}` |

Per-line length limits: social post 280, ad copy 125, product description 400, WhatsApp message 160 (one SMS
segment), short article 600 characters.

## Environment variables

| Variable | Needed for | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | the `anthropic` provider only | unset (demo provider is used) |
| `REGIONAL_CONTENT_MODEL` | overriding the Claude model | `claude-opus-5-5` |
| `REGIONAL_CONTENT_STORE` | a different store file | `data/store.json` |
| `REGIONAL_CONTENT_READBACK` | `blind`: read each language back without the English source | unset (one call) |
| `LIPI_HOSTED`, `LIPI_CODE_PEPPER`, `LIPI_ADMIN_TOKEN` | hosted mode only, see [HOSTING.md](HOSTING.md) | unset (no sign-in) |

Set them in your shell; the app does not read `.env` files. [.env.example](.env.example) lists the names
with placeholders. No secret is stored in the code.

## Architecture

```
regional_content/
  models.py       Brief, GlossaryEntry, Issue; brief validation; language metadata
  checks.py       script, numbers, glossary, banned-word and length checks
  phrase_bank.py  demo phrase bank (regex templates with slots) and fallback markers
  providers.py    Provider protocol, DemoProvider, AnthropicProvider (optional blind read-back), get_provider()
  accounts.py     hosted mode: plans, access codes (hashed), sign-in, monthly limits
  review.py       project creation, approval state machine, comments, progress, review log
  store.py        JSON file store (atomic writes, one lock)
  export.py       export gate and the docx / xlsx / csv / json / txt writers
  server.py       Flask app: JSON API + static front end (+ sign-in and admin endpoints in hosted mode)
  cli.py          generate / status / export / serve / add-client / clients / set-active
  static/         index.html, pricing.html, app.css, app.js (vanilla JS, no build step)
tests/            pytest unit and API tests
e2e/              Playwright test and the throwaway server it starts
scripts/          make_sample_export.py rebuilds examples/sample_export/
examples/         sample brief and a sample export in all five formats
```

**State machine** (`review.py`):

| From | approve | reject | edit | reset |
|---|---|---|---|---|
| pending | approved | rejected | edited | |
| edited | approved | rejected | edited | pending |
| approved | | rejected | edited (needs re-approval) | pending |
| rejected | | | edited | pending |

Every action and comment is appended to the project's log with the reviewer and a UTC timestamp. An edit
re-runs the checks; if the reviewer does not give a new back-translation, the old one is flagged as stale.

**Export gate:** blocked while any line is `pending` or `edited`. Rejected lines are left out and do not
block. With `allow_partial`, only approved lines are exported and the export says it is partial. Nothing is
exported if no line is approved.

**API** (all JSON): `GET /api/health`, `GET /api/meta`, `GET /api/sample-brief`, `GET|POST /api/projects`,
`GET /api/projects/<id>`, `POST /api/projects/<id>/lines/<line>/action` (`approve`, `reject`, `edit`,
`reset`; `reviewer` required), `POST /api/projects/<id>/lines/<line>/comment`,
`GET /api/projects/<id>/export?format=docx&allow_partial=1` (409 with a message when blocked),
`GET /api/plans`, `GET /api/me`. Hosted mode adds `POST /api/admin/clients` and
`POST /api/admin/clients/<id>/active` (admin token), and every non-public call needs an access code.

Office files are written with `python-docx` and `openpyxl` so the whole app stays in Python.

## From the cloud build (`origin/main`)

That build (Node, Cloudflare Worker and D1) is joined into this branch's history. Carried over: plans and
prices, access codes and monthly limits, the blind read-back idea, a pricing page, and the hosting plan (now a
Docker image and a Render Blueprint, see [HOSTING.md](HOSTING.md)). Not carried over: its content-pack
format (2 social posts, an article, 3 product descriptions and 2 WhatsApp messages per brief), its hand-written
Ammamma's Millet Kitchen sample pack (24 Telugu, Hindi and Tamil lines that would need their own native
review), Markdown export, and the Worker/D1 code, which cannot run this Python app.

## Tests

See [TESTING.md](TESTING.md).
