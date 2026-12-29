"""Command-line interface: generate, status, export with --allow-partial."""
import json

from regional_content.cli import main
from regional_content.review import apply_action
from regional_content.store import JsonStore
from tests.conftest import ROOT

BRIEF = str(ROOT / "examples" / "sample_brief.json")


def generate(tmp_path, capsys):
    store = tmp_path / "s.json"
    assert main(["--store", str(store), "generate", BRIEF, "--provider", "demo"]) == 0
    pid = capsys.readouterr().out.strip().splitlines()[-1].split()[-1]
    return store, pid


def test_generate_prints_project_id(tmp_path, capsys):
    store, pid = generate(tmp_path, capsys)
    assert JsonStore(store).get(pid)["provider"] == "demo"


def test_status_shows_progress(tmp_path, capsys):
    store, pid = generate(tmp_path, capsys)
    assert main(["--store", str(store), "status", pid]) == 0
    out = capsys.readouterr().out
    assert "0 of 27 decided" in out and "te" in out


def test_export_blocked_exit_code_and_message(tmp_path, capsys):
    store, pid = generate(tmp_path, capsys)
    out_file = tmp_path / "out.csv"
    code = main(["--store", str(store), "export", pid, "--format", "csv", "--out", str(out_file)])
    assert code == 2
    assert "still need a decision" in capsys.readouterr().err
    assert not out_file.exists()


def test_export_allow_partial_writes_file(tmp_path, capsys):
    store, pid = generate(tmp_path, capsys)
    s = JsonStore(store)
    s.update(pid, lambda p: apply_action(p, "ta-2", "approve", reviewer="meena"))
    out_file = tmp_path / "out.json"
    code = main(["--store", str(store), "export", pid, "--format", "json", "--out", str(out_file),
                 "--allow-partial"])
    assert code == 0
    data = json.loads(out_file.read_text(encoding="utf-8"))
    assert [l["id"] for l in data["lines"]] == ["ta-2"] and data["partial"] is True


def test_generate_anthropic_without_key_fails_cleanly(tmp_path, capsys):
    code = main(["--store", str(tmp_path / "s.json"), "generate", BRIEF, "--provider", "anthropic"])
    assert code == 1
    assert "ANTHROPIC_API_KEY" in capsys.readouterr().err
