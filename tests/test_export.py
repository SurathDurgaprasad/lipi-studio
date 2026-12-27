"""Export gating and the contents of every export format."""
import csv
import io
import json
import zipfile

import pytest
from docx import Document
from openpyxl import load_workbook

from regional_content.export import (
    export_project,
    export_gate,
    ExportBlocked,
    EXPORT_FORMATS,
)
from regional_content.review import apply_action

NOW = "2026-12-27T12:00:00Z"


def decide_all(project, reject_ids=(), edit_ids=()):
    for line in project["lines"]:
        if line["id"] in reject_ids:
            apply_action(project, line["id"], "reject", reviewer="ravi", now="2026-12-27T10:10:00Z")
            continue
        if line["id"] in edit_ids:
            apply_action(project, line["id"], "edit", reviewer="asha", text=line["target"] + "!",
                         now="2026-12-27T10:11:00Z")
        apply_action(project, line["id"], "approve", reviewer="asha", now="2026-12-27T10:12:00Z")


# ---------- gating ----------

def test_export_blocked_while_lines_pending(demo_project):
    with pytest.raises(ExportBlocked) as err:
        export_project(demo_project, "json", now=NOW)
    msg = str(err.value)
    assert "27 line(s) still need a decision" in msg
    assert "te: 9" in msg and "--allow-partial" in msg


def test_edited_but_unapproved_line_blocks_export(demo_project):
    decide_all(demo_project)
    line = demo_project["lines"][0]
    apply_action(demo_project, line["id"], "edit", reviewer="asha", text=line["target"] + "!")
    with pytest.raises(ExportBlocked, match="1 line"):
        export_project(demo_project, "csv", now=NOW)


def test_rejected_lines_do_not_block_and_are_excluded(demo_project):
    decide_all(demo_project, reject_ids={"te-2"})
    data = json.loads(export_project(demo_project, "json", now=NOW).content)
    ids = [l["id"] for l in data["lines"]]
    assert "te-2" not in ids and len(ids) == 26


def test_allow_partial_exports_only_approved(demo_project):
    apply_action(demo_project, "hi-1", "approve", reviewer="asha", now=NOW)
    result = export_project(demo_project, "json", allow_partial=True, now=NOW)
    data = json.loads(result.content)
    assert [l["id"] for l in data["lines"]] == ["hi-1"]
    assert data["partial"] is True
    assert data["unresolved_lines"] == 26


def test_nothing_approved_blocks_even_with_allow_partial(demo_project):
    with pytest.raises(ExportBlocked, match="No line is approved"):
        export_project(demo_project, "txt", allow_partial=True, now=NOW)


def test_export_gate_summary(demo_project):
    apply_action(demo_project, "ta-1", "approve", reviewer="asha")
    gate = export_gate(demo_project)
    assert gate["allowed"] is False
    assert gate["approved"] == 1 and gate["unresolved"] == 26
    assert export_gate(demo_project, allow_partial=True)["allowed"] is True


def test_unknown_format(demo_project):
    decide_all(demo_project)
    with pytest.raises(ValueError, match="pdf"):
        export_project(demo_project, "pdf", now=NOW)


# ---------- contents ----------

@pytest.fixture
def approved_project(demo_project):
    decide_all(demo_project, reject_ids={"ta-9"}, edit_ids={"hi-3"})
    return demo_project


def test_formats_list():
    assert set(EXPORT_FORMATS) == {"docx", "xlsx", "csv", "json", "txt"}


def test_json_contents(approved_project):
    r = export_project(approved_project, "json", now=NOW)
    assert r.filename.endswith(".json") and r.mimetype == "application/json"
    data = json.loads(r.content)
    assert data["exported_at"] == NOW and data["partial"] is False
    hi3 = next(l for l in data["lines"] if l["id"] == "hi-3")
    assert hi3["edited"] is True and hi3["approved_by"] == "asha"
    assert hi3["target"].endswith("!")
    assert {"source", "target", "back_translation", "language", "status"} <= set(hi3)
    actions = [e["action"] for e in data["review_log"]]
    assert actions.count("approve") == 26 and actions.count("reject") == 1 and actions.count("edit") == 1
    assert all({"at", "reviewer"} <= set(e) for e in data["review_log"])


def test_csv_contents(approved_project):
    r = export_project(approved_project, "csv", now=NOW)
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    line_rows = [x for x in rows if x["record_type"] == "line"]
    log_rows = [x for x in rows if x["record_type"] == "log"]
    assert len(line_rows) == 26 and len(log_rows) == 28
    te1 = next(x for x in line_rows if x["id"] == "te-1")
    assert "Zentarra" in te1["target"] and te1["approved_by"] == "asha"
    assert r.content.startswith(b"\xef\xbb\xbf")  # BOM so Excel shows Indic text correctly


def test_txt_contents(approved_project):
    text = export_project(approved_project, "txt", now=NOW).content.decode("utf-8")
    assert "Telugu (తెలుగు)" in text and "Tamil (தமிழ்)" in text
    assert "ఈరోజే ఆర్డర్ చేయండి!" in text
    assert "இன்றே ஆர்டர் செய்யுங்கள்!" not in text  # ta-9 was rejected
    assert "REVIEW LOG" in text and "asha" in text


def test_docx_contents(approved_project):
    r = export_project(approved_project, "docx", now=NOW)
    assert zipfile.is_zipfile(io.BytesIO(r.content))
    doc = Document(io.BytesIO(r.content))
    all_text = "\n".join(p.text for p in doc.paragraphs)
    cells = [c.text for t in doc.tables for row in t.rows for c in row.cells]
    assert "Review log" in all_text
    assert "आज ही ऑर्डर करें!" in cells
    assert "Order today!" in cells
    assert "asha" in cells
    assert len(doc.tables) == 4  # one per language + review log


def test_xlsx_contents(approved_project):
    r = export_project(approved_project, "xlsx", now=NOW)
    wb = load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames == ["Summary", "Telugu", "Hindi", "Tamil", "Review log"]
    te = wb["Telugu"]
    header = [c.value for c in te[1]]
    assert header[:4] == ["Line", "English source", "Translation", "Back-translation"]
    assert te.max_row == 1 + 9
    assert wb["Tamil"].max_row == 1 + 8
    assert wb["Review log"].max_row == 1 + 28
