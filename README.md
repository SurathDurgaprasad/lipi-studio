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

All Telugu, Hindi and Tamil text in this repository was drafted by an AI assistant. It is listed in
[NATIVE_REVIEW.md](NATIVE_REVIEW.md) and needs native-speaker review. The sample brand (Zentarra), phone
number and email are invented.

## Setup (Windows 11, Python 3.14, Node 24)

```powershell
cd regional-content
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
npm install            # only needed for the Playwright e2e test
```

Playwright's Chromium must already be installed (this project pins `@playwright/test` 1.62.0, which uses
chromium-1234). Do not run `playwright install` here.

## Usage

### Web app

```powershell
.venv\Scripts\python -m regional_content serve          # http://127.0.0.1:8765
```

1. Type your name in **Reviewing as** (it goes into the review log).
2. Edit the sample brief JSON or paste your own, pick a provider, and choose **Generate draft**.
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

Set them in your shell; the app does not read `.env` files. [.env.example](.env.example) lists the names
with placeholders. No secret is stored in the code.

## Architecture

```
regional_content/
  models.py       Brief, GlossaryEntry, Issue; brief validation; language metadata
  checks.py       script, numbers, glossary, banned-word and length checks
  phrase_bank.py  demo phrase bank (regex templates with slots) and fallback markers
  providers.py    Provider protocol, DemoProvider, AnthropicProvider, get_provider()
  review.py       project creation, approval state machine, comments, progress, review log
  store.py        JSON file store (atomic writes, one lock)
  export.py       export gate and the docx / xlsx / csv / json / txt writers
  server.py       Flask app: JSON API + static front end
  cli.py          generate / status / export / serve
  static/         index.html, app.css, app.js (vanilla JS, no build step)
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
`GET /api/projects/<id>/export?format=docx&allow_partial=1` (409 with a message when blocked).

Office files are written with `python-docx` and `openpyxl` so the whole app stays in Python.

## Tests

See [TESTING.md](TESTING.md).
