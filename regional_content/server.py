"""Local review web app (Flask). Run: python -m regional_content serve"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path

from flask import Flask, g, jsonify, request, send_file, send_from_directory

from . import accounts

from .export import ExportBlocked, export_gate, export_project, EXPORT_FORMATS
from .models import Brief, BriefError, LANGUAGES, FORMATS
from .checks import FORMAT_LIMITS
from .providers import ProviderError, get_provider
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


# API paths anyone may call, even in hosted mode.
PUBLIC_API = {"/api/health", "/api/meta", "/api/sample-brief", "/api/plans"}


def create_app(store_path: str | os.PathLike | None = None,
               hosted: accounts.HostedConfig | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 256 * 1024
    store = JsonStore(store_path or os.environ.get("REGIONAL_CONTENT_STORE") or DEFAULT_STORE)
    hosted = hosted or accounts.HostedConfig.from_env()

    def err(message: str, status: int):
        return jsonify({"error": message}), status

    @app.after_request
    def security_headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        return resp

    @app.before_request
    def sign_in():
        """Hosted mode: every API call outside PUBLIC_API needs a client's access code."""
        g.client = None
        if not hosted.enabled or not request.path.startswith("/api/") or request.path in PUBLIC_API \
                or request.path.startswith("/api/admin/"):
            return None
        try:
            g.client = accounts.authenticate(store, request.headers.get("Authorization"), hosted.pepper)
        except accounts.AuthError as exc:
            return err(str(exc), exc.status)
        return None

    def visible(project: dict) -> bool:
        if not hosted.enabled:
            return True
        return g.client is not None and project.get("client_id") == g.client["id"]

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

    @app.get("/pricing")
    def pricing():
        return send_from_directory(STATIC, "pricing.html")

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "anthropic_key_configured": bool(os.environ.get("ANTHROPIC_API_KEY")),
                        "hosted": hosted.enabled})

    @app.get("/api/plans")
    def plans():
        return jsonify({"plans": accounts.PLANS, "currency": "INR",
                        "note": "Proposed prices, before GST. Not yet tested with customers."})

    @app.get("/api/me")
    def me():
        if g.client is None:
            return jsonify({"hosted": False})
        return jsonify({"hosted": True, "client": {"name": g.client["name"], "plan": g.client["plan"]},
                        "usage": accounts.usage(store, g.client)})

    @app.post("/api/admin/clients")
    def admin_add_client():
        if not hosted.enabled:
            return err("Client accounts are only used when LIPI_HOSTED=1.", 404)
        try:
            accounts.check_admin(request.headers.get("Authorization"), hosted.admin_token)
            body = request.get_json(silent=True) or {}
            client, code = accounts.create_client(store, body.get("name", ""), body.get("plan", "studio"), hosted.pepper)
        except accounts.AuthError as exc:
            return err(str(exc), exc.status)
        except ValueError as exc:
            return err(str(exc), 400)
        return jsonify({"client": client, "code": code}), 201

    @app.post("/api/admin/clients/<cid>/active")
    def admin_set_active(cid):
        if not hosted.enabled:
            return err("Client accounts are only used when LIPI_HOSTED=1.", 404)
        try:
            accounts.check_admin(request.headers.get("Authorization"), hosted.admin_token)
            body = request.get_json(silent=True) or {}
            client = store.set_client_active(cid, bool(body.get("active")))
        except accounts.AuthError as exc:
            return err(str(exc), exc.status)
        except KeyError as exc:
            return err(str(exc.args[0]), 404)
        return jsonify({"client": accounts.public(client)})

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
        try:
            brief = Brief.from_dict(body.get("brief") or {})
            if g.client is not None:
                accounts.check_quota(store, g.client, brief.languages)
            provider = get_provider(body.get("provider") or "auto")
            project = create_project(brief, provider, project_id=store.new_id())
        except (BriefError, ProviderError) as exc:
            return err(str(exc), 400)
        except accounts.QuotaError as exc:
            return err(str(exc), exc.status)
        if g.client is not None:
            project["client_id"] = g.client["id"]
        store.put(project)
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
