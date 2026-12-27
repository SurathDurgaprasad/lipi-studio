"""Every authored Telugu/Hindi/Tamil string must be listed in NATIVE_REVIEW.md."""
import json

from regional_content.models import LANGUAGES
from regional_content.phrase_bank import FALLBACK_MARKER, PHRASE_BANK
from tests.conftest import ROOT

DOC = (ROOT / "NATIVE_REVIEW.md").read_text(encoding="utf-8") if (ROOT / "NATIVE_REVIEW.md").exists() else ""


def authored_strings():
    for entry in PHRASE_BANK:
        for lang in ("te", "hi", "ta"):
            yield entry[lang][0]
    yield from FALLBACK_MARKER.values()
    yield from (m["native"] for m in LANGUAGES.values())
    brief = json.loads((ROOT / "examples" / "sample_brief.json").read_text(encoding="utf-8"))
    for g in brief["glossary"]:
        yield from g.get("translations", {}).values()


def test_every_authored_string_is_in_native_review():
    missing = [s for s in authored_strings() if s not in DOC]
    assert missing == []


def test_native_review_marks_strings_for_review():
    assert DOC.count("needs native-speaker review") >= 1
