# Lipi Studio: the Flask review desk under gunicorn. Runs on a free Render web service (render.yaml) or anywhere
# Docker runs. No secrets in this image: visitors bring their own Claude key (X-Anthropic-Key header).
# One worker process (the JSON store is a single file guarded by an in-process lock), several threads.
# Build: docker build -t lipi-studio .   Run: docker run --rm -p 7860:7860 lipi-studio
FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# A non-root user (uid 1000) runs the app.
RUN useradd --create-home --uid 1000 user
WORKDIR /home/user/app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=user regional_content ./regional_content
COPY --chown=user examples/sample_brief.json ./examples/sample_brief.json
RUN mkdir -p /home/user/data && chown user /home/user/data
USER user
# LIPI_PUBLIC=1: each browser sees only its own projects; the newest LIPI_MAX_PROJECTS are kept.
# A free Render service has no persistent disk: projects are lost on restart, redeploy or sleep. Export what you approve.
ENV HOME=/home/user REGIONAL_CONTENT_STORE=/home/user/data/store.json LIPI_PUBLIC=1 LIPI_MAX_PROJECTS=300
# Render sets PORT (usually 10000); 7860 is the fallback for docker run and the CI smoke test.
EXPOSE 7860
CMD ["sh", "-c", "exec gunicorn --workers 1 --threads 8 --timeout 300 --bind 0.0.0.0:${PORT:-7860} 'regional_content.server:create_app()'"]
