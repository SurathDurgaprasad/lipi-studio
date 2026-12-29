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
            return {"projects": {}}
        data = json.loads(self.path.read_text(encoding="utf-8"))
        data.setdefault("projects", {})
        data.pop("clients", None)  # left by older versions that had paid client accounts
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

    def put(self, project: dict, keep: int = 0) -> None:
        """Save a project. With ``keep`` > 0, only the newest ``keep`` projects are kept."""
        with self._lock:
            data = self._read()
            data["projects"][project["id"]] = project
            if keep > 0 and len(data["projects"]) > keep:
                # Newest first; among equal timestamps the one saved later counts as newer.
                order = sorted(enumerate(data["projects"].values()),
                               key=lambda t: (t[1]["created_at"], t[0]), reverse=True)
                others = [p["id"] for _, p in order if p["id"] != project["id"]]
                ids = set(others[:keep - 1]) | {project["id"]}
                data["projects"] = {k: v for k, v in data["projects"].items() if k in ids}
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
