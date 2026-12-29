"""Review desk web app (Flask): JSON API + the static front end. Run: python -m regional_content serve

Free and open source, no accounts. AI writing uses the visitor's own Claude key, sent per request in the
X-Anthropic-Key header (see byok.py); without it the app runs in template mode.
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path
from typing import Mapping

from flask import Flask, g, jsonify, request, send_file, send_from_directory
from werkzeug.exceptions import HTTPException

from . import byok
from .export import ExportBlocked, export_gate, export_project, EXPORT_FORMATS
from .models import Brief, BriefError, LANGUAGES, FORMATS
from .checks import FORMAT_LIMITS
from .providers import ProviderError
from .review import InvalidTransition, add_comment, apply_action, create_project, progress
from .store import DEFAULT_STORE, ROOT, JsonStore

STATIC = Path(__file__).resolve().parent / "static"


def _view(project: dict) -> dict:
    return {**project,
            "progress": progress(project),
            "progress_by_language": {l: progress(project, l) for l in project["brief"]["languages"]},
            "export_gate": export_gate(project),
            "languages": {l: LANGUAGES[l] for l in project["brief"]["languages"]},
            "length_limit": FORMAT_LIMITS.get(project["brief"]["format"])}


def create_app(store_path: str | os.PathLike | None = None, env: Mapping[str, str] | None = None,
               client_factory=None) -> Flask:
    """The review desk. ``client_factory(api_key)`` builds the Anthropic client (tests pass a fake)."""
    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 256 * 1024
    env = os.environ if env is None else env
    store = JsonStore(store_path or env.get("REGIONAL_CONTENT_STORE") or DEFAULT_STORE)
    public = byok.public_mode(env)
    keep = byok.max_projects(env)

    def err(message: str, status: int):
        return jsonify({"error": message}), status

    @app.after_request
    def security_headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        # Hugging Face shows a Space inside a frame on huggingface.co; nothing else may frame it.
        resp.headers.setdefault("Content-Security-Policy",
                                "frame-ancestors 'self' https://huggingface.co https://*.hf.space")
        if request.path.startswith("/api/"):
            resp.headers.setdefault("Cache-Control", "no-store")
            for k, v in byok.cors_headers(request.headers.get("Origin"), env).items():
                resp.headers[k] = v
        return resp

    @app.before_request
    def workspace():
        """Public servers keep each browser's projects apart. No accounts: the page makes up a random id."""
        g.workspace = None
        if not public or request.method == "OPTIONS" or not request.path.startswith("/api/projects"):
            return None
        g.workspace = byok.workspace_id(request.headers)
        if g.workspace is None:
            return err("This server keeps each browser's projects apart. Reload the page and try again.", 400)
        return None

    @app.errorhandler(Exception)
    def unexpected(exc):
        if isinstance(exc, HTTPException):
            return exc
        # Log the kind of error only, with the visitor's key removed, never the request headers.
        app.logger.error("Unexpected %s: %s", type(exc).__name__,
                         byok.scrub(exc, byok.request_api_key(request.headers)))
        return err("Something went wrong on the server. Try again.", 500)

    def visible(project: dict) -> bool:
        return not public or project.get("workspace") == g.workspace

    def owned(pid: str) -> dict:
        project = store.get(pid)
        if not visible(project):
            raise KeyError(f"No project '{pid}'.")
        return project

    @app.get("/")
    def index():
        return send_from_directory(STATIC, "index.html")

    @app.get("/static/<path:name>")
    def static_files(name):
        return send_from_directory(STATIC, name)

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "bring_your_own_key": True, "key_header": byok.KEY_HEADER,
                        "server_key": byok.server_key_enabled(env), "public": public})

    @app.get("/api/meta")
    def meta():
        return jsonify({"languages": LANGUAGES, "formats": FORMATS, "format_limits": FORMAT_LIMITS,
                        "export_formats": list(EXPORT_FORMATS)})

    @app.get("/api/sample-brief")
    def sample_brief():
        return jsonify(json.loads((ROOT / "examples" / "sample_brief.json").read_text(encoding="utf-8")))

    @app.get("/api/projects")
    def list_projects():
        return jsonify([{"id": p["id"], "title": p["title"], "created_at": p["created_at"],
                         "provider": p["provider"], "progress": progress(p)} for p in store.list() if visible(p)])

    @app.post("/api/projects")
    def new_project():
        body = request.get_json(silent=True) or {}
        # The visitor's own key: used for this request only, never stored, logged or returned.
        api_key = byok.request_api_key(request.headers)
        try:
            brief = Brief.from_dict(body.get("brief") or {})
            provider = byok.choose_provider(str(body.get("provider") or "auto"), api_key, env, client_factory)
            project = create_project(brief, provider, project_id=store.new_id())
        except BriefError as exc:
            return err(str(exc), 400)
        except ProviderError as exc:
            return err(byok.scrub(exc, api_key), 400)
        if g.workspace:
            project["workspace"] = g.workspace
        store.put(project, keep=keep)
        return jsonify(_view(project)), 201

    @app.get("/api/projects/<pid>")
    def get_project(pid):
        try:
            return jsonify(_view(owned(pid)))
        except KeyError as exc:
            return err(str(exc.args[0]), 404)

    @app.post("/api/projects/<pid>/lines/<lid>/action")
    def line_action(pid, lid):
        body = request.get_json(silent=True) or {}

        def do(project):
            line = apply_action(project, lid, body.get("action", ""), reviewer=body.get("reviewer", ""),
                                text=body.get("text"), note=body.get("note", ""),
                                back_translation=body.get("back_translation"))
            return {"line": line, "progress": progress(project), "export_gate": export_gate(project),
                    "progress_by_language": {l: progress(project, l) for l in project["brief"]["languages"]}}

        try:
            owned(pid)
            return jsonify(store.update(pid, do))
        except KeyError as exc:
            return err(str(exc.args[0]), 404)
        except InvalidTransition as exc:
            return err(str(exc), 409)
        except ValueError as exc:
            return err(str(exc), 400)

    @app.post("/api/projects/<pid>/lines/<lid>/comment")
    def line_comment(pid, lid):
        body = request.get_json(silent=True) or {}
        try:
            owned(pid)
            line = store.update(pid, lambda p: add_comment(p, lid, body.get("text", ""),
                                                           reviewer=body.get("reviewer", "")))
            return jsonify({"line": line})
        except KeyError as exc:
            return err(str(exc.args[0]), 404)
        except ValueError as exc:
            return err(str(exc), 400)

    @app.get("/api/projects/<pid>/export")
    def export(pid):
        fmt = request.args.get("format", "json")
        allow_partial = request.args.get("allow_partial") in ("1", "true", "yes")
        try:
            result = export_project(owned(pid), fmt, allow_partial=allow_partial)
        except KeyError as exc:
            return err(str(exc.args[0]), 404)
        except ExportBlocked as exc:
            return err(str(exc), 409)
        except ValueError as exc:
            return err(str(exc), 400)
        return send_file(io.BytesIO(result.content), mimetype=result.mimetype, as_attachment=True,
                         download_name=result.filename)

    return app
