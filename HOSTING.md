# Hosting Lipi Studio for free

Lipi Studio is a free, open-source tool. A public copy costs nothing to run: it uses free hosting, and AI drafts
use each visitor's own Claude API key. Nothing here costs money or needs a card.

## What runs where

| Part | Where | Notes |
|---|---|---|
| Review desk (`/`) and JSON API | Render, free web service, Docker ([render.yaml](render.yaml)) | gunicorn, 1 worker, 8 threads (the JSON store is one file guarded by an in-process lock) |
| Projects | `/home/user/data/store.json` inside the container | No persistent disk on the free plan: lost on restart, redeploy or sleep. Each browser sees only its own projects; the newest 300 are kept |
| AI drafts | the visitor's own Claude key, sent per request in `X-Anthropic-Key` | No key: template mode (the offline phrase bank) |
| Front end only (optional) | GitHub Pages | Points at the Render service through `static/config.js` |

The Render service serves the page itself, so its URL alone is a working demo. GitHub Pages is an extra address.

## Render (free web service)

1. Sign up at render.com with your GitHub account. No card is needed.
2. Click the **Deploy to Render** button in the README, or in the Render dashboard choose **New > Blueprint** and
   pick this repository. Render reads [render.yaml](render.yaml): one web service, `runtime: docker`,
   `plan: free`, health check `/api/health`, redeploy on every push to `main`.
3. Click **Apply**. Render builds the `Dockerfile` and starts the service at an address such as
   `https://lipi-studio.onrender.com` (Render may add a suffix if the name is taken).
4. Open it, generate from the sample brief in template mode, approve a few lines and export. Then add your own key
   in the page and try **Claude, with your API key**.

Free-plan limits, in plain words:

- 750 free instance hours a month per workspace, shared by all your free services. A sleeping service uses none.
- The service sleeps after 15 minutes without visitors. The next visit wakes it, which takes about a minute.
- No persistent disk: projects are lost on every restart, redeploy or sleep. Export what you approve.
- Without a payment method on the account, Render suspends free services when the hours run out instead of
  charging. **Don't add a payment method if you want it to stay free.**

The image:

- listens on `$PORT` (Render sets it, usually 10000), or 7860 when `PORT` is unset, and runs as a non-root user
  (uid 1000);
- holds no secrets and sets no `ANTHROPIC_API_KEY`. Do not add one in Render's environment settings:
  `render.yaml` sets `USE_SERVER_KEY=0`, so the web app ignores it, and with it on every visitor would spend your
  credit;
- sets `LIPI_PUBLIC=1` (no accounts; a random id per browser keeps projects apart) and `LIPI_MAX_PROJECTS=300`;
- allows API calls from `https://surathdurgaprasad.github.io` and localhost (`LIPI_CORS_ORIGINS` adds more), with
  the `X-Anthropic-Key` header;
- allows being framed only by itself.

Run the same image on your computer:

```bash
docker build -t lipi-studio .
docker run --rm -p 7860:7860 lipi-studio      # http://localhost:7860
```

## GitHub Pages (optional)

[.github/workflows/pages.yml](.github/workflows/pages.yml) copies `regional_content/static/` to Pages on every push
to `main` (or by hand). It is skipped while the repository is private.

1. Make the repository public. **Settings > Pages > Source: GitHub Actions.**
2. Add the repository variable `LIPI_API_BASE` (**Settings > Secrets and variables > Actions > Variables**) with
   the Render service's URL, for example `https://lipi-studio.onrender.com` (no trailing slash). The workflow writes
   it into `static/config.js`. Then re-run the **pages** workflow (**Actions > pages > Run workflow**).
3. The site opens at `https://surathdurgaprasad.github.io/lipi-studio/`. Without `LIPI_API_BASE` it shows the sample
   lines and explains how to run the server.

## Your own computer

`python -m regional_content serve` runs the open, single-user desk on `127.0.0.1:8765` (see README.md). To use a key
from your environment for every request: `ANTHROPIC_API_KEY=... python -m regional_content serve --use-server-key`.
Do not expose that on the internet.

## Known limits

- The free Render service sleeps after 15 minutes without visitors (about a minute to wake) and forgets projects on
  restart, redeploy or sleep. Export what you approve.
- The JSON store suits a handful of people at once. Move to SQLite before many users or more than one worker.
- A random browser id is not a login: anyone who learns it sees that browser's projects. Do not put confidential
  briefs on a public demo.
