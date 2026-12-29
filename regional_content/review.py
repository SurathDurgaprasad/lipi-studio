"""Projects, the per-line approval state machine, comments, progress and the review log.

A project is a plain JSON-serialisable dict so it can live in the JSON store as-is.

State machine (status -> allowed actions -> new status)::

    pending  : approve -> approved | reject -> rejected | edit -> edited
    edited   : approve -> approved | reject -> rejected | edit -> edited | reset -> pending
    approved : edit -> edited (needs re-approval) | reject -> rejected | reset -> pending
    rejected : edit -> edited | reset -> pending      (no direct approve)
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .checks import run_all_checks
from .models import Brief, GlossaryEntry

TRANSITIONS: dict[str, dict[str, str]] = {
    "pending": {"approve": "approved", "reject": "rejected", "edit": "edited"},
    "edited": {"approve": "approved", "reject": "rejected", "edit": "edited", "reset": "pending"},
    "approved": {"edit": "edited", "reject": "rejected", "reset": "pending"},
    "rejected": {"edit": "edited", "reset": "pending"},
}


class InvalidTransition(ValueError):
    """The action is not allowed from the line's current status."""


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def brief_of(project: dict) -> Brief:
    return Brief.from_dict(project["brief"])


def _checks(line: dict, brief: Brief) -> list[dict]:
    return run_all_checks(source=line["source"], target=line["target"],
                          back_translation=line["back_translation"], language=line["language"],
                          fmt=brief.format, glossary=brief.glossary, banned_words=brief.banned_words)


def create_project(brief: Brief, provider, project_id: str, now: str | None = None) -> dict[str, Any]:
    segments = provider.generate(brief)
    lines = []
    for lang in brief.languages:
        for i, seg in enumerate(segments, start=1):
            tr = seg["translations"][lang]
            line = {
                "id": f"{lang}-{i}",
                "language": lang,
                "index": i,
                "source": seg["source"],
                "target": tr["text"],
                "machine_target": tr["text"],
                "back_translation": tr.get("back_translation", ""),
                "back_translation_stale": False,
                "status": "pending",
                "edited": False,
                "approved_by": None,
                "approved_at": None,
                "comments": [],
            }
            line["checks"] = _checks(line, brief)
            lines.append(line)
    return {
        "id": project_id,
        "title": brief.product or brief.topic,
        "created_at": now or utc_now(),
        "provider": provider.name,
        "brief": brief.to_dict(),
        "lines": lines,
        "log": [],
    }


def find_line(project: dict, line_id: str) -> dict:
    for line in project["lines"]:
        if line["id"] == line_id:
            return line
    raise KeyError(f"No line '{line_id}' in project {project['id']}.")


def _require_reviewer(reviewer: str) -> str:
    reviewer = (reviewer or "").strip()
    if not reviewer:
        raise ValueError("A reviewer name is required so the review log records who did what.")
    return reviewer


def apply_action(project: dict, line_id: str, action: str, reviewer: str, text: str | None = None,
                 note: str = "", now: str | None = None, back_translation: str | None = None) -> dict:
    reviewer = _require_reviewer(reviewer)
    line = find_line(project, line_id)
    current = line["status"]
    allowed = TRANSITIONS[current]
    if action not in allowed:
        raise InvalidTransition(
            f"Cannot {action} a line that is {current}. Allowed: {', '.join(allowed) or 'none'}.")
    if action == "edit":
        if not (text or "").strip():
            raise ValueError("An edit needs the new translation text.")
        line["target"] = text
        line["edited"] = text != line["machine_target"]
        if (back_translation or "").strip():
            line["back_translation"] = back_translation.strip()
            line["back_translation_stale"] = False
        elif text != line["machine_target"]:
            # The machine back-translation describes the old text; tell the reviewer.
            line["back_translation_stale"] = True
        line["checks"] = _checks(line, brief_of(project))
    new = allowed[action]
    stamp = now or utc_now()
    if new == "approved":
        line["approved_by"], line["approved_at"] = reviewer, stamp
    else:
        line["approved_by"], line["approved_at"] = None, None
    line["status"] = new
    project["log"].append({"at": stamp, "reviewer": reviewer, "line_id": line_id,
                           "language": line["language"], "action": action,
                           "from": current, "to": new, "note": note or ""})
    return line


def add_comment(project: dict, line_id: str, text: str, reviewer: str, now: str | None = None) -> dict:
    reviewer = _require_reviewer(reviewer)
    if not (text or "").strip():
        raise ValueError("A comment needs some text.")
    line = find_line(project, line_id)
    stamp = now or utc_now()
    line["comments"].append({"by": reviewer, "at": stamp, "text": text.strip()})
    project["log"].append({"at": stamp, "reviewer": reviewer, "line_id": line_id,
                           "language": line["language"], "action": "comment",
                           "from": line["status"], "to": line["status"], "note": text.strip()})
    return line


def progress(project: dict, language: str | None = None) -> dict[str, int]:
    lines = [l for l in project["lines"] if language in (None, l["language"])]
    counts = {s: 0 for s in TRANSITIONS}
    for l in lines:
        counts[l["status"]] += 1
    total = len(lines)
    reviewed = counts["approved"] + counts["rejected"]
    return {"total": total, **counts, "reviewed": reviewed,
            "percent": round(100 * reviewed / total) if total else 0}


__all__ = ["TRANSITIONS", "InvalidTransition", "create_project", "find_line", "apply_action",
           "add_comment", "progress", "brief_of", "utc_now", "GlossaryEntry"]
