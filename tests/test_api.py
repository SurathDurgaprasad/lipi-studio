"""Store persistence and the HTTP API (Flask test client, no real network)."""
import io
import json

import pytest
from docx import Document

pytest.importorskip("flask")

from regional_content.server import create_app  # noqa: E402


# ---------- API ----------

@pytest.fixture
def client(tmp_path):
    app = create_app(store_path=tmp_path / "store.json")
    app.config["TESTING"] = True
    return app.test_client()


@pytest.fixture
def project_id(client, sample_brief_dict):
    r = client.post("/api/projects", json={"brief": sample_brief_dict, "provider": "demo"})
    assert r.status_code == 201, r.get_json()
    return r.get_json()["id"]


def test_health(client):
    r = client.get("/api/health")
    assert r.get_json() == {"ok": True, "bring_your_own_key": True, "key_header": "X-Anthropic-Key",
                            "server_key": False, "public": False}


def test_sample_brief_endpoint(client):
    assert client.get("/api/sample-brief").get_json()["product"] == "Zentarra Millet Mix"


def test_create_project_with_demo_provider(client, project_id):
    data = client.get(f"/api/projects/{project_id}").get_json()
    assert data["provider"] == "demo"
    assert len(data["lines"]) == 27
    assert data["progress"]["pending"] == 27
    assert data["export_gate"]["allowed"] is False
    assert data["languages"]["te"]["native"] == "తెలుగు"


def test_create_project_invalid_brief_returns_400(client):
    r = client.post("/api/projects", json={"brief": {"topic": "x"}, "provider": "demo"})
    assert r.status_code == 400
    assert "audience" in r.get_json()["error"]


def test_create_project_anthropic_without_key_returns_400(client, sample_brief_dict):
    r = client.post("/api/projects", json={"brief": sample_brief_dict, "provider": "anthropic"})
    assert r.status_code == 400
    assert "Add your Claude API key" in r.get_json()["error"]


def test_list_projects(client, project_id):
    items = client.get("/api/projects").get_json()
    assert items[0]["id"] == project_id and items[0]["progress"]["total"] == 27


def test_line_actions_persist(client, project_id, tmp_path):
    r = client.post(f"/api/projects/{project_id}/lines/te-1/action",
                    json={"action": "approve", "reviewer": "asha"})
    assert r.status_code == 200
    assert r.get_json()["line"]["status"] == "approved"
    assert r.get_json()["progress"]["approved"] == 1
    # persisted to disk: a fresh app on the same store sees it
    app2 = create_app(store_path=tmp_path / "store.json")
    line = app2.test_client().get(f"/api/projects/{project_id}").get_json()["lines"][0]
    assert line["status"] == "approved" and line["approved_by"] == "asha"


def test_edit_action_returns_rerun_checks(client, project_id):
    r = client.post(f"/api/projects/{project_id}/lines/hi-2/action",
                    json={"action": "edit", "reviewer": "asha", "text": "बिना चीनी, 100% guaranteed"})
    line = r.get_json()["line"]
    assert line["status"] == "edited"
    codes = {c["code"] for c in line["checks"]}
    assert {"stray_latin", "banned_word", "number_extra"} <= codes


def test_invalid_transition_returns_409(client, project_id):
    url = f"/api/projects/{project_id}/lines/te-1/action"
    client.post(url, json={"action": "reject", "reviewer": "asha"})
    r = client.post(url, json={"action": "approve", "reviewer": "asha"})
    assert r.status_code == 409
    assert "Cannot approve" in r.get_json()["error"]


def test_missing_reviewer_returns_400(client, project_id):
    r = client.post(f"/api/projects/{project_id}/lines/te-1/action", json={"action": "approve"})
    assert r.status_code == 400


def test_unknown_project_and_line_return_404(client, project_id):
    assert client.get("/api/projects/nope").status_code == 404
    r = client.post(f"/api/projects/{project_id}/lines/xx-1/action",
                    json={"action": "approve", "reviewer": "a"})
    assert r.status_code == 404


def test_comment_endpoint(client, project_id):
    r = client.post(f"/api/projects/{project_id}/lines/ta-3/comment",
                    json={"text": "Use a softer verb", "reviewer": "meena"})
    assert r.status_code == 200
    assert r.get_json()["line"]["comments"][0]["by"] == "meena"


def test_export_blocked_returns_409_with_message(client, project_id):
    r = client.get(f"/api/projects/{project_id}/export?format=csv")
    assert r.status_code == 409
    assert "still need a decision" in r.get_json()["error"]


def test_export_partial_and_full(client, project_id):
    client.post(f"/api/projects/{project_id}/lines/hi-1/action", json={"action": "approve", "reviewer": "asha"})
    r = client.get(f"/api/projects/{project_id}/export?format=json&allow_partial=1")
    assert r.status_code == 200
    assert [l["id"] for l in json.loads(r.data)["lines"]] == ["hi-1"]
    assert "attachment" in r.headers["Content-Disposition"]


def test_export_docx_after_all_approved(client, project_id):
    data = client.get(f"/api/projects/{project_id}").get_json()
    for line in data["lines"]:
        client.post(f"/api/projects/{project_id}/lines/{line['id']}/action",
                    json={"action": "approve", "reviewer": "asha"})
    r = client.get(f"/api/projects/{project_id}/export?format=docx")
    assert r.status_code == 200
    doc = Document(io.BytesIO(r.data))
    assert len(doc.tables) == 4


def test_export_unknown_format_400(client, project_id):
    assert client.get(f"/api/projects/{project_id}/export?format=pdf").status_code == 400


def test_index_page_served_with_native_review_badge(client):
    r = client.get("/")
    assert r.status_code == 200
    html = r.data.decode("utf-8")
    assert "needs native review" in html
    assert "Free and open source" in html and "Your Claude API key" in html
    for word in ("pricing", "access code", "/month"):
        assert word not in html.lower()


def test_old_pricing_page_is_gone(client):
    assert client.get("/pricing").status_code == 404
    assert client.get("/api/plans").status_code == 404


def test_static_files_referenced_by_the_page_exist(client):
    import re
    html = client.get("/").data.decode("utf-8")
    refs = re.findall(r'(?:src|href)="(static/[^"]+)"', html)
    assert {"static/app.css", "static/app.js", "static/config.js"} <= set(refs)
    for ref in refs:
        assert client.get("/" + ref).status_code == 200, ref
