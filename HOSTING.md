# Hosting Lipi Studio for free

Lipi Studio is a free, open-source tool. A public copy costs nothing to run: it uses free hosting, and AI drafts
use each visitor's own Claude API key. Nothing here costs money or needs a card.

## What runs where

| Part | Where | Notes |
|---|---|---|
| Review desk (`/`) and JSON API | Hugging Face Space, Docker SDK, free CPU basic | gunicorn, 1 worker, 8 threads (the JSON store is one file guarded by an in-process lock) |
| Projects | `/home/user/data/store.json` inside the container | Not persistent on a free Space: lost on restart. Each browser sees only its own projects; the newest 300 are kept |
| AI drafts | the visitor's own Claude key, sent per request in `X-Anthropic-Key` | No key: template mode (the offline phrase bank) |
| Front end only (optional) | GitHub Pages | Points at the Space through `static/config.js` |

The Space serves the page itself, so the Space URL alone is a working demo. GitHub Pages is an extra address.

## Hugging Face Space

1. On huggingface.co, create a new Space: SDK **Docker**, hardware **CPU basic (free)**, any name, for example
   `lipi-studio`.
2. Create a Hugging Face access token with write access.
3. In this GitHub repository: **Settings > Secrets and variables > Actions**. Add the secret `HF_TOKEN` (the
   token) and the variable `HF_SPACE` (for example `your-name/lipi-studio`).
4. **Actions > deploy-hf-space > Run workflow.** It pushes a copy of the repository to the Space, with
   [hf-space/README.md](hf-space/README.md) as its README (that file holds the Space settings: `sdk: docker`,
   `app_port: 7860`, `license: mit`). Without the secret or the variable it stops with a notice and pushes nothing.
5. The Space builds the `Dockerfile` and starts. Open it, generate from the sample brief in template mode, approve a
   few lines and export. Then add your own key in the page and try **Claude, with your API key**.

The image:

- listens on `${PORT:-7860}` and runs as uid 1000, as Spaces expects;
- holds no secrets and sets no `ANTHROPIC_API_KEY`. Do not add one as a Space secret: with `USE_SERVER_KEY` unset
  the web app ignores it anyway, and with it set every visitor would spend your credit;
- sets `LIPI_PUBLIC=1` (no accounts; a random id per browser keeps projects apart) and `LIPI_MAX_PROJECTS=300`;
- allows API calls from `https://surathdurgaprasad.github.io` and localhost (`LIPI_CORS_ORIGINS` adds more), with
  the `X-Anthropic-Key` header;
- allows being framed only by itself and huggingface.co.

Run the same image on your computer:

```bash
docker build -t lipi-studio .
docker run --rm -p 7860:7860 lipi-studio      # http://localhost:7860
```

## GitHub Pages (optional)

[.github/workflows/pages.yml](.github/workflows/pages.yml) copies `regional_content/static/` to Pages on every push
to `main` (or by hand). It is skipped while the repository is private.

1. Make the repository public. **Settings > Pages > Source: GitHub Actions.**
2. Add the repository variable `LIPI_API_BASE` with the Space's URL, for example
   `https://your-name-lipi-studio.hf.space` (the direct `.hf.space` address, not the huggingface.co page). The
   workflow writes it into `static/config.js`.
3. The site opens at `https://surathdurgaprasad.github.io/lipi-studio/`. Without `LIPI_API_BASE` it shows the sample
   lines and explains how to run the server.

## Your own computer

`python -m regional_content serve` runs the open, single-user desk on `127.0.0.1:8765` (see README.md). To use a key
from your environment for every request: `ANTHROPIC_API_KEY=... python -m regional_content serve --use-server-key`.
Do not expose that on the internet.

## Known limits

- Free Spaces sleep when unused and forget projects on restart. Export what you approve.
- The JSON store suits a handful of people at once. Move to SQLite before many users or more than one worker.
- A random browser id is not a login: anyone who learns it sees that browser's projects. Do not put confidential
  briefs on a public demo.
