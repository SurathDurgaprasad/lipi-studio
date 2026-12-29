# Lipi Studio

**Write one brief in English. Get it in Telugu, Hindi and Tamil, and approve it line by line before anything
exports.** Free and open source (MIT), no accounts.

<!-- Add a screenshot here: docs/screenshot.png (the review desk with a few approved lines). -->

**Live demo:** coming soon (link placeholder).

## What it does

Lipi Studio is a review desk for regional-language marketing copy. You write an English content brief; it drafts
each idea as one line in Telugu, Hindi and Tamil, puts an English reading (back-translation) beside every line, and
checks each line automatically. A person approves, rejects, edits or comments on every line, and only approved
lines can be exported.

All Telugu, Hindi and Tamil text in this repository was drafted by an AI assistant. It is listed in
[NATIVE_REVIEW.md](NATIVE_REVIEW.md) and needs native-speaker review. The sample brand (Zentarra), its phone
number and email are invented.

## Features

- **Brief in, lines out.** Topic, audience, tone, format, product, key facts, call to action, banned words, and a
  glossary of brand terms that stay in English or use a fixed translation. One line per idea (headline, each key
  fact, CTA), each with the English source, the translation, an English back-translation and a status
  (`pending`, `approved`, `rejected`, `edited`).
- **Two ways to draft.**
  - *Template mode* (no key): an offline, deterministic phrase bank. It covers the sample brief's sentence
    patterns; other lines get a clearly marked fallback.
  - *Claude* (your own API key): Claude through the Anthropic Python SDK, model `claude-opus-5-5` by default,
    with structured JSON output and the server-side refusal fallback.
- **Checks on every line:** script (Telugu / Devanagari / Tamil, stray Latin flagged except glossary terms,
  emails and URLs), glossary enforcement, banned words, numbers, dates and prices kept exactly, and a per-line
  length limit for the format.
- **Review desk:** a tab per language, approve / reject / inline edit / comment, a progress bar and a status
  ribbon, filters and keyboard shortcuts (`j` / `k` move, `a` approve, `r` reject, `e` edit, `c` comment,
  `Ctrl+Enter` save an edit, `Esc` cancel).
- **Export only what was approved:** docx, xlsx, CSV, JSON or plain text, with the review log. Export is blocked
  while any line is pending or edited-but-unapproved, unless you ask for a partial export.
- **Blind read-back (optional):** with `REGIONAL_CONTENT_READBACK=blind`, Claude makes one more call per language
  that sees only the translated lines, never the English, and writes what they actually say, so a drift in
  meaning shows up as a difference the reviewer can see.
- **Command line** for generating, checking status and exporting.

## Bring your own Claude key

AI drafting uses **your** Anthropic API key, so a public copy of Lipi Studio costs its host nothing.

- In the page, choose **Template mode** (top right) or **Add your Claude key**. Paste a key from
  [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys) and choose **Save key**.
- The key stays in your browser: `sessionStorage` (forgotten when the tab closes) by default, `localStorage` if you
  tick **Remember on this device**. **Remove key** forgets it.
- It is sent only with your own AI requests (**Generate draft** with Claude), in the `X-Anthropic-Key` header,
  never in a URL. The server builds an Anthropic client for that one request and drops it: the key is never
  stored, logged or sent back. SDK errors are reported by kind, never with their raw text.
- Usage is billed to your own Anthropic account.
- Without a key the app runs in template mode and says so: "Template mode: add your Claude key for AI-written
  results."
- A server-wide `ANTHROPIC_API_KEY` is used by the command line. The web app ignores it unless the person running
  the server opts in with `USE_SERVER_KEY=1` (or `serve --use-server-key`), which is meant for your own computer,
  never for a public server.

## Run it locally

Python 3.13 or newer (tested on 3.13 and 3.14).

```bash
# Linux / macOS
git clone https://github.com/SurathDurgaprasad/lipi-studio
cd lipi-studio
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m regional_content serve          # http://127.0.0.1:8765
```

```powershell
# Windows
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m regional_content serve
```

1. Type your name in **Reviewing as** (it goes into the review log).
2. Edit the sample brief in the form, or as JSON under **Edit the brief as code**, pick **Template phrase bank** or
   **Claude, with your API key**, and choose **Generate draft**.
3. Review each language tab, then export from the panel at the bottom.

Stop the server with `Ctrl+C`. To use a key from your environment instead of the page:
`ANTHROPIC_API_KEY=... .venv/bin/python -m regional_content serve --use-server-key`.

### Command line

```bash
.venv/bin/python -m regional_content generate examples/sample_brief.json --provider demo
.venv/bin/python -m regional_content status <project-id>
.venv/bin/python -m regional_content export <project-id> --format docx --out out/copy.docx
.venv/bin/python -m regional_content export <project-id> --format csv --out out/copy.csv --allow-partial
```

`export` exits with code 2 and prints the reason when export is blocked. `--store PATH` (before the command) uses a
different JSON store. `--provider auto` (the default for `generate`) uses Claude when `ANTHROPIC_API_KEY` is set and
the template phrase bank otherwise.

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

## Run the tests

```bash
.venv/bin/python -m pytest tests     # unit and API tests; no test makes a real network call
npm install                          # only for the Playwright e2e test
npx playwright install chromium      # only where no matching Chromium is installed yet
npm run e2e
```

See [TESTING.md](TESTING.md) for what each suite covers.

## Deploy for free

Two free pieces, no card needed. Details in [HOSTING.md](HOSTING.md).

- **Render (backend and page together).** [render.yaml](render.yaml) runs the `Dockerfile` as one free web
  service. It starts as a public server: no account, each browser sees only its own projects, template mode unless
  the visitor adds their own key.
- **GitHub Pages (front end only, optional).** [.github/workflows/pages.yml](.github/workflows/pages.yml) publishes
  `regional_content/static/` once the repository is public, pointed at the Render service.

### Deploy the backend free on Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SurathDurgaprasad/lipi-studio)

1. Sign up at render.com with your GitHub account. No card is needed.
2. Click the button above, or in the Render dashboard choose **New > Blueprint**.
3. Pick this repository (`lipi-studio`). Render reads `render.yaml`: a Docker web service on the free plan, health
   check `/api/health`, redeployed on every push to `main`.
4. Click **Apply**. After the build the service is live at an address such as `https://lipi-studio.onrender.com`.

What the free plan means:

- 750 free instance hours a month per workspace, shared by all your free services; a sleeping service uses none.
- It sleeps after 15 minutes without visitors, and the next visit takes about a minute to wake it.
- No persistent disk: projects are lost on restart, redeploy or sleep. Export what you approve.
- With no payment method on the account, Render suspends free services when the hours run out instead of charging.
  **Don't add a payment method if you want it to stay free.**
- Never add an `ANTHROPIC_API_KEY` to the service: visitors bring their own key, and `USE_SERVER_KEY` is `0`.

Point the GitHub Pages front end at it: in this repository, **Settings > Secrets and variables > Actions >
Variables**, add `LIPI_API_BASE` with the Render URL (for example `https://lipi-studio.onrender.com`, no trailing
slash), then re-run the **pages** workflow (**Actions > pages > Run workflow**). It writes the URL into
`static/config.js`.

### Front-end settings (`regional_content/static/config.js`)

```js
window.LIPI_CONFIG = { apiBase: "" };   // "" = same server; or "https://lipi-studio.onrender.com"
```

The API allows calls from `https://surathdurgaprasad.github.io` and `localhost`; add more origins with
`LIPI_CORS_ORIGINS`.

## Environment variables

| Variable | Used for | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | the command line; the web app only with `USE_SERVER_KEY=1` | unset |
| `USE_SERVER_KEY` | `1` lets the web app use `ANTHROPIC_API_KEY` for every visitor (own computer only) | off |
| `REGIONAL_CONTENT_MODEL` | overriding the Claude model | `claude-opus-5-5` |
| `REGIONAL_CONTENT_STORE` | a different store file | `data/store.json` |
| `REGIONAL_CONTENT_READBACK` | `blind`: read each language back without the English source | unset |
| `LIPI_PUBLIC` | `1`: each browser sees only its own projects (set in the Docker image) | off |
| `LIPI_MAX_PROJECTS` | projects a public server keeps, oldest dropped first | 300 when public |
| `LIPI_CORS_ORIGINS` | extra origins allowed to call the API, comma-separated | none |

Set them in your shell; the app does not read `.env` files. [.env.example](.env.example) lists the names. No secret
is stored in the code.

## Project structure

```
regional_content/
  models.py       Brief, GlossaryEntry, Issue; brief validation; language metadata
  checks.py       script, numbers, glossary, banned-word and length checks
  phrase_bank.py  template-mode phrase bank (regex templates with slots) and fallback markers
  providers.py    Provider protocol, DemoProvider (template mode), AnthropicProvider (optional blind read-back)
  byok.py         bring-your-own-key header, provider choice, CORS, per-browser workspaces
  review.py       project creation, approval state machine, comments, progress, review log
  store.py        JSON file store (atomic writes, one lock)
  export.py       export gate and the docx / xlsx / csv / json / txt writers
  server.py       Flask app: JSON API + static front end
  cli.py          generate / status / export / serve
  static/         index.html, app.css, app.js, config.js (vanilla JS, no build step)
tests/            pytest unit and API tests
e2e/              Playwright test and the throwaway server it starts
render.yaml       Render Blueprint (free Docker web service)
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

Every action and comment is appended to the project's log with the reviewer and a UTC timestamp.

**API** (all JSON): `GET /api/health`, `GET /api/meta`, `GET /api/sample-brief`, `GET|POST /api/projects`
(`POST` takes the optional `X-Anthropic-Key` header), `GET /api/projects/<id>`,
`POST /api/projects/<id>/lines/<line>/action` (`approve`, `reject`, `edit`, `reset`; `reviewer` required),
`POST /api/projects/<id>/lines/<line>/comment`, `GET /api/projects/<id>/export?format=docx&allow_partial=1`
(409 with a message when blocked). On a public server the `/api/projects` calls carry `X-Lipi-Workspace`, a random
id the page makes for each browser.

## Contributing

Contributions are welcome, especially from native speakers of Telugu, Hindi and Tamil:
[NATIVE_REVIEW.md](NATIVE_REVIEW.md) lists every string that still needs a native speaker's review. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE), Copyright (c) 2026 Surath Durgaprasad.
