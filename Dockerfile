# Hosted Regional Content (Lipi Studio): the Flask app under gunicorn.
# One worker process (the JSON store is a single file guarded by an in-process lock), several threads.
# Build: docker build -t regional-content .   Run: see HOSTING.md
FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY regional_content ./regional_content
COPY examples/sample_brief.json ./examples/sample_brief.json
RUN useradd --create-home app && mkdir -p /data && chown app /data
USER app
ENV REGIONAL_CONTENT_STORE=/data/store.json PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec gunicorn --workers 1 --threads 8 --timeout 300 --bind 0.0.0.0:${PORT} 'regional_content.server:create_app()'"]
