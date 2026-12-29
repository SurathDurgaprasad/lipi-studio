# Lipi Studio: the Flask review desk under gunicorn. Runs on Hugging Face Spaces (Docker SDK, free CPU basic)
# or anywhere Docker runs. No secrets in this image: visitors bring their own Claude key (X-Anthropic-Key header).
# One worker process (the JSON store is a single file guarded by an in-process lock), several threads.
# Build: docker build -t lipi-studio .   Run: docker run --rm -p 7860:7860 lipi-studio
FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# Hugging Face Spaces runs the container as uid 1000.
RUN useradd --create-home --uid 1000 user
WORKDIR /home/user/app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=user regional_content ./regional_content
COPY --chown=user examples/sample_brief.json ./examples/sample_brief.json
RUN mkdir -p /home/user/data && chown user /home/user/data
USER user
# LIPI_PUBLIC=1: each browser sees only its own projects; the newest LIPI_MAX_PROJECTS are kept.
# On free Spaces the disk is not persistent: projects are lost when the Space restarts. Export what you approve.
ENV HOME=/home/user REGIONAL_CONTENT_STORE=/home/user/data/store.json LIPI_PUBLIC=1 LIPI_MAX_PROJECTS=300
EXPOSE 7860
CMD ["sh", "-c", "exec gunicorn --workers 1 --threads 8 --timeout 300 --bind 0.0.0.0:${PORT:-7860} 'regional_content.server:create_app()'"]
