"""Rebuild examples/sample_export/ from examples/sample_brief.json with the demo provider.

The review decisions here are SCRIPTED for illustration (reviewer "sample-reviewer"),
not a real human review. Run: .venv/Scripts/python scripts/make_sample_export.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from regional_content.export import EXPORT_FORMATS, export_project  # noqa: E402
from regional_content.models import Brief  # noqa: E402
from regional_content.providers import DemoProvider  # noqa: E402
from regional_content.review import add_comment, apply_action, create_project  # noqa: E402

brief = Brief.from_dict(json.loads((ROOT / "examples" / "sample_brief.json").read_text(encoding="utf-8")))
project = create_project(brief, DemoProvider(), project_id="sample", now="2026-12-27T09:00:00Z")
who = "sample-reviewer"
minute = 0


def t():
    global minute
    minute += 1
    return f"2026-12-27T09:{minute:02d}:00Z"


add_comment(project, "hi-2", "Check whether 'मोटे अनाज' or 'मिलेट्स' suits the audience.", who, now=t())
apply_action(project, "ta-2", "edit", who, now=t(),
             text="முழு சிறுதானியங்களால் செய்யப்பட்டது, கூடுதல் சர்க்கரை இல்லை.",
             back_translation="Made from whole millets, no added sugar.")
apply_action(project, "te-9", "reject", who, note="CTA to be rewritten by the regional team", now=t())
for line in project["lines"]:
    if line["status"] in ("pending", "edited"):
        apply_action(project, line["id"], "approve", who, now=t() if minute < 59 else "2026-12-27T10:00:00Z")

out = ROOT / "examples" / "sample_export"
out.mkdir(parents=True, exist_ok=True)
for fmt in EXPORT_FORMATS:
    result = export_project(project, fmt, now="2026-12-27T10:30:00Z")
    (out / result.filename).write_bytes(result.content)
    print("wrote", out / result.filename)
