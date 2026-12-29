"""Export approved lines (docx, xlsx, csv, json, txt) with a review log.

Only lines whose status is ``approved`` are exported (edited lines must be approved
after editing). Export is blocked while any line is pending or edited-but-unapproved,
unless ``allow_partial`` is set.
"""
from __future__ import annotations

import csv
import io
import json
import re
from dataclasses import dataclass

from .models import LANGUAGES
from .review import utc_now

EXPORT_FORMATS = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv; charset=utf-8",
    "json": "application/json",
    "txt": "text/plain; charset=utf-8",
}

UNRESOLVED = ("pending", "edited")
LINE_FIELDS = ["id", "language", "index", "source", "target", "back_translation", "back_translation_stale",
               "status", "edited", "approved_by", "approved_at"]
LOG_FIELDS = ["at", "reviewer", "line_id", "language", "action", "from", "to", "note"]
# Lipi Studio colours, shared with regional_content/static/app.css (light theme).
BRAND_INK = "24180E"
BRAND_KUMKUM = "A3123A"
BRAND_PARCHMENT = "E2D19D"


class ExportBlocked(RuntimeError):
    """Export is not allowed in the project's current state."""


@dataclass
class ExportResult:
    content: bytes
    filename: str
    mimetype: str


def export_gate(project: dict, allow_partial: bool = False) -> dict:
    unresolved = [l for l in project["lines"] if l["status"] in UNRESOLVED]
    approved = [l for l in project["lines"] if l["status"] == "approved"]
    by_lang: dict[str, int] = {}
    for l in unresolved:
        by_lang[l["language"]] = by_lang.get(l["language"], 0) + 1
    message = ""
    if unresolved and not allow_partial:
        detail = ", ".join(f"{k}: {v}" for k, v in by_lang.items())
        message = (f"Export blocked: {len(unresolved)} line(s) still need a decision ({detail}). "
                   "Approve or reject them, or export with --allow-partial to include only approved lines.")
    elif not approved:
        message = "No line is approved yet, so there is nothing to export. Approve at least one line."
    return {"allowed": not message, "message": message, "approved": len(approved),
            "unresolved": len(unresolved), "unresolved_by_language": by_lang}


def _payload(project: dict, allow_partial: bool, now: str) -> dict:
    gate = export_gate(project, allow_partial)
    lines = [{k: l[k] for k in LINE_FIELDS} | {"comments": l.get("comments", [])}
             for l in project["lines"] if l["status"] == "approved"]
    return {
        "project_id": project["id"],
        "title": project["title"],
        "format": project["brief"]["format"],
        "provider": project["provider"],
        "exported_at": now,
        "partial": gate["unresolved"] > 0,
        "unresolved_lines": gate["unresolved"],
        "note": ("Lines were drafted by machine and approved by the reviewers named in the review log. "
                 "Native-speaker review is still recommended before publishing."),
        "lines": lines,
        "review_log": list(project["log"]),
    }


def _lang_label(code: str) -> str:
    meta = LANGUAGES[code]
    return f"{meta['name']} ({meta['native']})"


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "project"


def _json(p: dict) -> bytes:
    return json.dumps(p, ensure_ascii=False, indent=2).encode("utf-8")


def _csv(p: dict) -> bytes:
    buf = io.StringIO()
    fields = ["record_type", *LINE_FIELDS, *[f for f in LOG_FIELDS if f not in LINE_FIELDS]]
    w = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    w.writeheader()
    for l in p["lines"]:
        w.writerow({"record_type": "line", **l})
    for e in p["review_log"]:
        w.writerow({"record_type": "log", **e})
    return ("﻿" + buf.getvalue()).encode("utf-8")


def _grouped(p: dict) -> dict[str, list[dict]]:
    groups: dict[str, list[dict]] = {}
    for l in p["lines"]:
        groups.setdefault(l["language"], []).append(l)
    return groups


def _txt(p: dict) -> bytes:
    out = [f"{p['title']} - approved translations", f"Exported {p['exported_at']}",
           f"Partial export: {'yes' if p['partial'] else 'no'}", p["note"], ""]
    for lang, lines in _grouped(p).items():
        out += [f"== {_lang_label(lang)} ==", ""]
        for l in lines:
            mark = " (edited)" if l["edited"] else ""
            out += [f"[{l['index']}] {l['target']}{mark}",
                    f"    English: {l['source']}",
                    f"    Approved by {l['approved_by']} at {l['approved_at']}", ""]
    out += ["== REVIEW LOG ==", ""]
    for e in p["review_log"]:
        note = f" - {e['note']}" if e["note"] else ""
        out.append(f"{e['at']}  {e['reviewer']}  {e['action']} {e['line_id']} ({e['from']} -> {e['to']}){note}")
    return ("\n".join(out) + "\n").encode("utf-8")


def _docx(p: dict) -> bytes:
    from docx import Document
    from docx.shared import Pt, RGBColor

    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Nirmala UI"
    style.font.size = Pt(11)
    # Lipi Studio identity: kumkum red for the title, dark ink for section headings.
    for name, colour in (("Heading 1", BRAND_KUMKUM), ("Heading 2", BRAND_INK)):
        doc.styles[name].font.color.rgb = RGBColor.from_string(colour)

    def header_row(table, titles):
        for cell, title in zip(table.rows[0].cells, titles):
            cell.text = ""
            cell.paragraphs[0].add_run(title).bold = True

    doc.add_heading(f"{p['title']}: approved translations", level=1)
    doc.add_paragraph(f"Exported {p['exported_at']}. Partial export: {'yes' if p['partial'] else 'no'}.")
    doc.add_paragraph(p["note"])
    for lang, lines in _grouped(p).items():
        doc.add_heading(_lang_label(lang), level=2)
        table = doc.add_table(rows=1, cols=5)
        table.style = "Table Grid"
        header_row(table, ["Line", "English source", "Translation", "Back-translation", "Approved by"])
        for l in lines:
            row = table.add_row().cells
            row[0].text = str(l["index"]) + (" (edited)" if l["edited"] else "")
            row[1].text, row[2].text, row[3].text = l["source"], l["target"], l["back_translation"]
            row[4].text = l["approved_by"] or ""
    doc.add_heading("Review log", level=2)
    table = doc.add_table(rows=1, cols=5)
    table.style = "Table Grid"
    header_row(table, ["When (UTC)", "Reviewer", "Line", "Action", "Note"])
    for e in p["review_log"]:
        row = table.add_row().cells
        row[0].text, row[1].text, row[2].text = e["at"], e["reviewer"], e["line_id"]
        row[3].text, row[4].text = f"{e['action']} ({e['from']} -> {e['to']})", e["note"]
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _xlsx(p: dict) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    summary = wb.active
    summary.title = "Summary"
    for row in [("Title", p["title"]), ("Exported at", p["exported_at"]), ("Format", p["format"]),
                ("Provider", p["provider"]), ("Partial export", "yes" if p["partial"] else "no"),
                ("Unresolved lines", p["unresolved_lines"]), ("Note", p["note"])]:
        summary.append(row)
    summary.column_dimensions["A"].width = 18
    summary.column_dimensions["B"].width = 90
    grouped = _grouped(p)
    for lang in LANGUAGES:
        if lang not in grouped:
            continue
        ws = wb.create_sheet(LANGUAGES[lang]["name"])
        ws.append(["Line", "English source", "Translation", "Back-translation", "Edited",
                   "Approved by", "Approved at"])
        for l in grouped[lang]:
            ws.append([l["index"], l["source"], l["target"], l["back_translation"],
                       "yes" if l["edited"] else "no", l["approved_by"], l["approved_at"]])
        for col, width in zip("ABCDEFG", (6, 45, 55, 45, 8, 14, 22)):
            ws.column_dimensions[col].width = width
        ws.freeze_panes = "A2"
    log = wb.create_sheet("Review log")
    log.append(["When (UTC)", "Reviewer", "Line", "Language", "Action", "From", "To", "Note"])
    for e in p["review_log"]:
        log.append([e[k] for k in LOG_FIELDS])
    for ws in wb.worksheets:
        for cell in ws[1]:
            cell.font = Font(bold=True, color=BRAND_INK)
            cell.fill = PatternFill("solid", fgColor=BRAND_PARCHMENT)
        for row in ws.iter_rows():
            for cell in row:
                cell.alignment = Alignment(wrap_text=True, vertical="top")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


WRITERS = {"json": _json, "csv": _csv, "txt": _txt, "docx": _docx, "xlsx": _xlsx}


def export_project(project: dict, fmt: str, allow_partial: bool = False, now: str | None = None) -> ExportResult:
    if fmt not in EXPORT_FORMATS:
        raise ValueError(f"Unknown export format '{fmt}'. Use one of: {', '.join(EXPORT_FORMATS)}.")
    gate = export_gate(project, allow_partial)
    if not gate["allowed"]:
        raise ExportBlocked(gate["message"])
    payload = _payload(project, allow_partial, now or utc_now())
    filename = f"{_slug(project['title'])}-approved.{fmt}"
    return ExportResult(WRITERS[fmt](payload), filename, EXPORT_FORMATS[fmt])
