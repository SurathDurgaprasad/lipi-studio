"""A tiny JSON file store. One file holds every project; writes are atomic."""
from __future__ import annotations

import json
import os
import threading
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_STORE = ROOT / "data" / "store.json"


class JsonStore:
    def __init__(self, path: str | os.PathLike):
        self.path = Path(path)
        self._lock = threading.Lock()

    def _read(self) -> dict:
        if not self.path.exists():
            return {"projects": {}, "clients": {}}
        data = json.loads(self.path.read_text(encoding="utf-8"))
        data.setdefault("projects", {})
        data.setdefault("clients", {})
        return data

    def _write(self, data: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self.path)

    def new_id(self) -> str:
        return uuid.uuid4().hex[:8]

    def list(self) -> list[dict]:
        with self._lock:
            projects = list(self._read()["projects"].values())
        return sorted(projects, key=lambda p: p["created_at"], reverse=True)

    def get(self, project_id: str) -> dict:
        with self._lock:
            projects = self._read()["projects"]
        if project_id not in projects:
            raise KeyError(f"No project '{project_id}'.")
        return projects[project_id]

    def put(self, project: dict) -> None:
        with self._lock:
            data = self._read()
            data["projects"][project["id"]] = project
            self._write(data)

    def update(self, project_id: str, fn):
        """Load, apply ``fn(project)`` and save under one lock. Returns fn's result."""
        with self._lock:
            data = self._read()
            if project_id not in data["projects"]:
                raise KeyError(f"No project '{project_id}'.")
            result = fn(data["projects"][project_id])
            self._write(data)
            return result

    # ---- clients (hosted mode only; see accounts.py)

    def create_client(self, client: dict) -> None:
        with self._lock:
            data = self._read()
            data["clients"][client["id"]] = client
            self._write(data)

    def client_by_hash(self, code_hash: str) -> dict | None:
        with self._lock:
            clients = self._read()["clients"]
        return next((c for c in clients.values() if c.get("code_hash") == code_hash), None)

    def list_clients(self) -> list[dict]:
        with self._lock:
            clients = list(self._read()["clients"].values())
        return sorted(clients, key=lambda c: c["created_at"])

    def set_client_active(self, client_id: str, active: bool) -> dict:
        with self._lock:
            data = self._read()
            if client_id not in data["clients"]:
                raise KeyError(f"No client '{client_id}'.")
            data["clients"][client_id]["active"] = bool(active)
            self._write(data)
            return data["clients"][client_id]
