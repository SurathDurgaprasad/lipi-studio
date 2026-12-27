"""Local review web app (Flask). Run: python -m regional_content serve"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path

from flask import Flask, jsonify, request, send_file, send_from_directory

from .export import ExportBlocked, export_gate, export_project, EXPORT_FORMATS
from .models import Brief, BriefError, LANGUAGES, FORMATS
from .checks import FORMAT_LIMITS
from .providers import ProviderError, get_provider
from .review import InvalidTransition, add_comment, apply_action, create_project, progress
from .store import JsonStore

ROOT = Path(__file__).resolve().parent.parent
STATIC = Path(__file__).resolve().parent / "static"
DEFAULT_STORE = ROOT / "data" / "store.json"


def _view(project: dict) -> dict:
    return {**project,
            "progress": progress(project),
            "progress_by_language": {l: progress(project, l) for l in project["brief"]["languages"]},
            "export_gate": export_gate(project),
            "languages": {l: LANGUAGES[l] for l in project["brief"]["languages"]},
            "length_limit": FORMAT_LIMITS.get(project["brief"]["format"])}


def create_app(store_path: str | os.PathLike | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    store = JsonStore(store_path or os.environ.get("REGIONAL_CONTENT_STORE") or DEFAULT_STORE)

    def err(message: str, status: int):
        return jsonify({"error": message}), status

    @app.get("/")
    def index():
        return send_from_directory(STATIC, "index.html")

    @app.get("/static/<path:name>")
    def static_files(name):
        return send_from_directory(STATIC, name)

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "anthropic_key_configured": bool(os.environ.get("ANTHROPIC_API_KEY"))})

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
                         "provider": p["provider"], "progress": progress(p)} for p in store.list()])

    @app.post("/api/projects")
    def new_project():
        body = request.get_json(silent=True) or {}
        try:
            brief = Brief.from_dict(body.get("brief") or {})
            provider = get_provider(body.get("provider") or "auto")
            project = create_project(brief, provider, project_id=store.new_id())
        except (BriefError, ProviderError) as exc:
            return err(str(exc), 400)
        store.put(project)
        return jsonify(_view(project)), 201

    @app.get("/api/projects/<pid>")
    def get_project(pid):
        try:
            return jsonify(_view(store.get(pid)))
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
            result = export_project(store.get(pid), fmt, allow_partial=allow_partial)
        except KeyError as exc:
            return err(str(exc.args[0]), 404)
        except ExportBlocked as exc:
            return err(str(exc), 409)
        except ValueError as exc:
            return err(str(exc), 400)
        return send_file(io.BytesIO(result.content), mimetype=result.mimetype, as_attachment=True,
                         download_name=result.filename)

    return app
