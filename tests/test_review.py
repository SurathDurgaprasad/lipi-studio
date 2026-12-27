"""Approval state machine, comments, progress and the review log."""
import pytest

from regional_content.review import (
    apply_action,
    add_comment,
    progress,
    InvalidTransition,
    TRANSITIONS,
    find_line,
)


def first(project, lang="te"):
    return next(l for l in project["lines"] if l["language"] == lang)


def test_project_has_lines_for_every_language_all_pending(demo_project, sample_brief):
    langs = {l["language"] for l in demo_project["lines"]}
    assert langs == set(sample_brief.languages)
    assert all(l["status"] == "pending" for l in demo_project["lines"])
    per_lang = len(demo_project["lines"]) // len(langs)
    assert per_lang == len(sample_brief.key_facts) + 2  # headline + facts + CTA


def test_each_line_has_required_fields(demo_project):
    line = first(demo_project)
    for key in ("id", "language", "source", "target", "back_translation", "status", "checks", "comments"):
        assert key in line


def test_approve_pending_line(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "approve", reviewer="asha", now="2026-12-27T10:05:00Z")
    assert line["status"] == "approved"
    assert line["approved_by"] == "asha"
    assert line["approved_at"] == "2026-12-27T10:05:00Z"


def test_reject_pending_line(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "reject", reviewer="asha", note="tone is off")
    assert line["status"] == "rejected"


def test_edit_sets_edited_status_and_reruns_checks(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "edit", reviewer="asha", text="ఇది order")
    assert line["status"] == "edited"
    assert line["target"] == "ఇది order"
    assert line["edited"] is True
    assert any(c["code"] == "stray_latin" for c in line["checks"])
    assert line["machine_target"] != line["target"]


def test_edited_then_approved_keeps_edited_flag(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "edit", reviewer="asha", text=line["target"] + " ")
    apply_action(demo_project, line["id"], "approve", reviewer="ravi")
    assert line["status"] == "approved"
    assert line["edited"] is True
    assert line["approved_by"] == "ravi"


def test_editing_an_approved_line_requires_reapproval(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "approve", reviewer="asha")
    apply_action(demo_project, line["id"], "edit", reviewer="asha", text=line["target"] + "!")
    assert line["status"] == "edited"
    assert line["approved_by"] is None


def test_cannot_approve_rejected_line_directly(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "reject", reviewer="asha")
    with pytest.raises(InvalidTransition):
        apply_action(demo_project, line["id"], "approve", reviewer="asha")


def test_cannot_approve_twice(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "approve", reviewer="asha")
    with pytest.raises(InvalidTransition):
        apply_action(demo_project, line["id"], "approve", reviewer="asha")


def test_reset_returns_line_to_pending(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "reject", reviewer="asha")
    apply_action(demo_project, line["id"], "reset", reviewer="asha")
    assert line["status"] == "pending"


def test_unknown_action_rejected(demo_project):
    with pytest.raises(InvalidTransition):
        apply_action(demo_project, first(demo_project)["id"], "publish", reviewer="asha")


def test_reviewer_is_required(demo_project):
    with pytest.raises(ValueError):
        apply_action(demo_project, first(demo_project)["id"], "approve", reviewer="  ")


def test_edit_requires_text(demo_project):
    with pytest.raises(ValueError):
        apply_action(demo_project, first(demo_project)["id"], "edit", reviewer="asha", text="   ")


def test_unknown_line_raises_keyerror(demo_project):
    with pytest.raises(KeyError):
        find_line(demo_project, "zz-99")


def test_transition_table_is_complete():
    assert set(TRANSITIONS) == {"pending", "approved", "rejected", "edited"}
    assert "approve" not in TRANSITIONS["rejected"]
    assert "approve" not in TRANSITIONS["approved"]


def test_actions_are_logged_with_who_and_when(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "approve", reviewer="asha", now="2026-12-27T10:05:00Z")
    entry = demo_project["log"][-1]
    assert entry == {
        "at": "2026-12-27T10:05:00Z", "reviewer": "asha", "line_id": line["id"],
        "language": "te", "action": "approve", "from": "pending", "to": "approved", "note": "",
    }


def test_comment_is_stored_and_logged(demo_project):
    line = first(demo_project)
    add_comment(demo_project, line["id"], "Check the verb form", reviewer="ravi", now="2026-12-27T11:00:00Z")
    assert line["comments"] == [{"by": "ravi", "at": "2026-12-27T11:00:00Z", "text": "Check the verb form"}]
    assert demo_project["log"][-1]["action"] == "comment"
    assert line["status"] == "pending"


def test_progress_counts(demo_project):
    lines = demo_project["lines"]
    apply_action(demo_project, lines[0]["id"], "approve", reviewer="a")
    apply_action(demo_project, lines[1]["id"], "reject", reviewer="a")
    apply_action(demo_project, lines[2]["id"], "edit", reviewer="a", text="మార్పు")
    p = progress(demo_project)
    total = len(lines)
    assert p["total"] == total
    assert p["approved"] == 1 and p["rejected"] == 1 and p["edited"] == 1
    assert p["pending"] == total - 3
    assert p["reviewed"] == 2  # approved + rejected are final decisions
    assert p["percent"] == round(100 * 2 / total)


def test_edit_can_update_back_translation_and_marks_it_reviewed(demo_project):
    line = first(demo_project)
    apply_action(demo_project, line["id"], "edit", reviewer="asha", text="ఇప్పుడే ఆర్డర్ చేయండి",
                 back_translation="Order right now")
    assert line["back_translation"] == "Order right now"
    assert line["back_translation_stale"] is False


def test_edit_without_back_translation_flags_it_stale(demo_project):
    line = first(demo_project)
    assert line["back_translation_stale"] is False
    apply_action(demo_project, line["id"], "edit", reviewer="asha", text="ఇప్పుడే ఆర్డర్ చేయండి")
    assert line["back_translation_stale"] is True
