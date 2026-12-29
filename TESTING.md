# Testing

## How to run

```powershell
# unit + API tests (pytest); on Linux/macOS use .venv/bin/python
.venv\Scripts\python -m pytest tests

# end-to-end test (Playwright, Chromium; starts and stops its own server on 127.0.0.1:8799)
npx playwright test --trace off      # same as: npm run e2e
```

Do not run `playwright install`. The project pins `@playwright/test` 1.62.0, which uses the preinstalled
chromium-1234. The e2e server uses a throwaway store in `e2e/.tmp/`, which is deleted at the next start.

No test makes a real network call. `tests/conftest.py` blocks every socket connection except to localhost and
removes `ANTHROPIC_API_KEY` from the environment. The Claude provider is tested with a fake client. The e2e
test aborts any browser request that is not to the local server.

## What is covered

| File | Tests | Covers |
|---|---|---|
| `tests/test_checks.py` | 30 | script detection (Telugu, Devanagari, Tamil, Latin); wrong, mixed and stray-Latin script; glossary terms, emails and URLs allowed; shared danda; number/price/percent/date/phone extraction; missing, changed and extra numbers; native digits and a changed currency symbol rejected; glossary keep and fixed modes, case-insensitive source matching; banned words (whole word for English, substring for Indic); per-format length limits |
| `tests/test_review.py` | 20 | project creation (lines per language, all pending, required fields); every state-machine transition, plus the refused ones (approve rejected, approve twice, unknown action); reviewer and edit text required; edit re-runs checks; editing an approved line clears the approval; review-log entries (who, when, from/to); comments; progress counts; back-translation update or stale flag |
| `tests/test_export.py` | 13 | export blocked while lines are pending or edited-but-unapproved (message with counts per language); rejected lines excluded and not blocking; `allow_partial`; nothing approved; unknown format; contents of JSON, CSV (record types, UTF-8 BOM), TXT, DOCX (tables, Indic text, log) and XLSX (sheets, headers, row counts) |
| `tests/test_providers.py` | 17 | demo provider is deterministic, segments headline/facts/CTA, passes every check on the sample brief, applies fixed glossary translations, uses a marked fallback for unknown lines, honours the language list; Claude provider (fake client): parses structured output, request shape (model `claude-opus-5-5`, JSON schema, `fallbacks`), refusal and missing-language errors; `get_provider` key handling, model override, unknown name; blind read-back: one extra call per language that never contains the English source and replaces the back-translations, a count mismatch raises, off by default and on with `REGIONAL_CONTENT_READBACK=blind` |
| `tests/test_store.py` | 3 | JSON store round trip, UTF-8 on disk, unique ids |
| `tests/test_byok.py` | 12 | bring your own key without Flask: the `X-Anthropic-Key` header is read and malformed values ignored; the visitor's key builds the client for that request; no header means template mode even with a server `ANTHROPIC_API_KEY`; the server key only with `USE_SERVER_KEY=1`; template choice ignores the key; SDK errors never echo the key; CORS for GitHub Pages and localhost only; workspace ids; public-mode settings; the store keeps only the newest projects and drops old client records |
| `tests/test_byok_api.py` | 9 | over HTTP (Flask): the header key is used and never appears in the response, the store file or the logs; no header falls back to template mode; server key with opt-in; a rejected key and an unexpected server error hide the key; CORS preflight from GitHub Pages; security headers (frame-ancestors 'self' only); public mode keeps browsers apart (404 for another browser's project, actions and export) and keeps `LIPI_MAX_PROJECTS` |
| `tests/test_api.py` | 19 | health, sample brief, create (demo, invalid brief 400, Claude without a key 400), list, actions persisted to disk, edit returns re-run checks, 409 on invalid transition, 400 without reviewer, 404s, comments, export 409 with message, partial export, docx download, unknown format 400, index page (native-review badge, open-source section, key dialog, no pricing words), `/pricing` and `/api/plans` gone, every `static/` file the page references is served |
| `tests/test_cli.py` | 5 | `generate`, `status`, `export` blocked (exit 2, message on stderr, no file), `--allow-partial`, Claude without key (exit 1) |
| `tests/test_native_review.py` | 2 | every phrase-bank, fallback, glossary and UI-label string is listed in NATIVE_REVIEW.md |
| `tests/test_render_blueprint.py` | 5 | the free Render deployment: `render.yaml` is one Docker web service on `plan: free` with health check `/api/health` (the real route) and deploy on commit; its env vars are exactly `LIPI_PUBLIC=1`, `LIPI_MAX_PROJECTS=300`, `USE_SERVER_KEY=0`, with no `ANTHROPIC_API_KEY` or key; the Dockerfile listens on `${PORT:-7860}` as a non-root user; the old Space files are gone |
| `e2e/review-and-export.spec.js` | 1 | in Chromium: the Claude key dialog (template mode shown, empty save refused, key saved for the tab only, never prefilled, removed, provider follows), Star on GitHub link, the key never in a URL or on any request but generate; generate from the sample brief, see the draft badge, export blocked, approve Telugu with buttons, approve Hindi with the `a`/`j` shortcuts, edit a Tamil line inline with its back-translation and approve it, comment, reject a line, export still blocked (7 pending), approve the rest, Rejected filter, then download JSON (26 lines, rejected one absent, edit and log present) and DOCX (valid zip, file name) |

## Latest run: 2026-12-27

```
> .venv\Scripts\python -m pytest tests
tests\test_api.py ....................                                   [ 19%]
tests\test_checks.py ..............................                      [ 48%]
tests\test_cli.py .....                                                  [ 53%]
tests\test_export.py .............                                       [ 65%]
tests\test_native_review.py ..                                           [ 67%]
tests\test_providers.py ..............                                   [ 80%]
tests\test_review.py ....................                                [100%]
============================= 104 passed in 2.12s =============================

> npx playwright test --trace off
  ok 1 e2e\review-and-export.spec.js:5:1 › review lines line by line and export only approved lines (5.1s)
  1 passed (7.4s)
```

**Total: 105 passed, 0 failed** (104 pytest + 1 Playwright).

After the run, no server or test process was left listening on ports 8765, 8798 or 8799.

## Open-source conversion (2026-12-29, branch `open-source`)

Paid plans, access codes and the pricing page were removed; bring-your-own-key, the open-source section and free
hosting were added. On a Linux machine with Python 3.13 and pytest but without Flask, the `anthropic` SDK,
`node_modules` or a browser:

```
python3 -m pytest tests -q
102 passed, 2 skipped        # skipped: tests/test_api.py and tests/test_byok_api.py (need Flask)
node --check regional_content/static/app.js regional_content/static/config.js e2e/review-and-export.spec.js   # ok
```

The Flask suites (28 tests), the e2e test and the Docker smoke test run in CI (`.github/workflows/ci.yml`); they were
not run on that machine, and the new page was not seen rendered in a browser.

## Manual checks done (2026-12-27)

- Screenshots of the review page at 1400 px and 420 px wide (approved, rejected and edited lines; a check
  failure; status ribbon; tabs; filters). They showed four bugs, each now fixed: a duplicate "edited" tag, check messages
  picking up the page's error-box style, the project picker's percentage not updating, and raw ISO timestamps.
  Also from this review: after an edit, the back-translation still described the machine draft. The edit box
  now asks for the English meaning, and a stale back-translation is flagged (unit test and e2e test added).
- CLI against a throwaway store: `generate` (27 lines), `status`, `export` blocked (exit 2, no file
  written), and `--provider anthropic` without a key (exit 1, clear message).
- Read back `examples/sample_export/*.docx` and `*.xlsx` with python-docx and openpyxl: four tables in the
  docx, five sheets in the xlsx, the edited Tamil line marked as edited.

## Known gaps

- The Claude provider has only been tested with a fake client. No real API call was made, so the prompt and
  output quality with a live model are unverified.
- The Telugu, Hindi and Tamil strings have not been checked by native speakers (see NATIVE_REVIEW.md). The
  checks test script, numbers and terms, not grammar or meaning.
- The script check works at the character-block level. It does not catch a correct-script but wrong-language
  line (for example Marathi in Devanagari passes as Hindi).
- Length limits count Unicode code points, not grapheme clusters or SMS encoding units. For Indic text a
  160-character WhatsApp/SMS line can still be more than one SMS segment (UCS-2 segments are 70 characters).
- Only one combined review log per project; there are no user accounts, so the reviewer name is whatever
  the person types. On a public server, projects are kept apart by a random id per browser, which is not a login.
- The JSON store is a single file with an in-process lock. It suits one local user, not several servers
  writing to it at once.
- The DOCX and XLSX files were checked by reading them back in Python. They were not opened in Word or Excel.
- The e2e test covers Chromium only.
- The demo phrase bank covers only the sample brief's sentence patterns; other lines get a marked fallback.

## Free backend on Render (2026-12-29, branch `render-free`)

The backend host moved to a free Render web service (`render.yaml`). On Linux with Python 3.14 and Flask, without a
browser or a Docker daemon:

```
.venv/bin/python -m pytest tests -q
135 passed
node --check regional_content/static/*.js e2e/*.js   # ok
npm run e2e                                          # fails only because Chromium is not installed there
```

The CI Docker smoke steps were run by hand against gunicorn started with the image's command and `PORT=10000`, as
Render sets it: health answers `"server_key": false`, `/api/projects` is 400 without a browser id and `[]` with one,
the GitHub Pages preflight is allowed, `/pricing` is 404, and `Content-Security-Policy` is `frame-ancestors 'self'`.
The image itself was not built there; CI builds it and runs the smoke test on port 7860.
