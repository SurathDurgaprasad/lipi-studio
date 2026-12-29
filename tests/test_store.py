"""JSON store persistence (no Flask needed)."""
import pytest

from regional_content.store import JsonStore


def test_store_roundtrip_and_persistence(tmp_path, demo_project):
    path = tmp_path / "store.json"
    JsonStore(path).put(demo_project)
    again = JsonStore(path)
    assert again.get("p1")["lines"][0]["target"] == demo_project["lines"][0]["target"]
    assert [p["id"] for p in again.list()] == ["p1"]
    raw = path.read_text(encoding="utf-8")
    assert "ఈరోజే" in raw  # stored as readable UTF-8, not \u escapes


def test_store_missing_project(tmp_path):
    with pytest.raises(KeyError):
        JsonStore(tmp_path / "s.json").get("nope")


def test_store_new_ids_are_unique(tmp_path):
    s = JsonStore(tmp_path / "s.json")
    assert s.new_id() != s.new_id()
