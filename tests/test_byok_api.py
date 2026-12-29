"""Bring your own key over HTTP (Flask test client). The Claude client is always a fake."""
import json
import logging

import pytest

pytest.importorskip("flask")

from regional_content.server import create_app  # noqa: E402
from tests.test_byok import KEY, Factory, FakeAuthError  # noqa: E402

PAGES = "https://surathdurgaprasad.github.io"
WS_A = "workspaceAAAAAAAAAAAA"
WS_B = "workspaceBBBBBBBBBBBB"


def make(tmp_path, env=None, factory=None):
    app = create_app(store_path=tmp_path / "store.json", env=env or {}, client_factory=factory)
    app.config["TESTING"] = True
    return app.test_client()


def test_header_key_is_used_and_never_returned_or_stored(tmp_path, sample_brief_dict, caplog):
    caplog.set_level(logging.DEBUG)
    factory = Factory()
    c = make(tmp_path, factory=factory)
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "auto"},
               headers={"X-Anthropic-Key": KEY})
    assert r.status_code == 201, r.get_json()
    assert factory.keys == [KEY]
    assert r.get_json()["provider"] == "anthropic"
    assert KEY not in r.get_data(as_text=True)
    assert KEY not in (tmp_path / "store.json").read_text(encoding="utf-8")
    assert KEY not in c.get("/api/projects").get_data(as_text=True)
    assert KEY not in caplog.text


def test_no_header_falls_back_to_template_mode(tmp_path, sample_brief_dict, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-owner-key-not-for-the-public")
    factory = Factory()
    c = make(tmp_path, env={"ANTHROPIC_API_KEY": "sk-ant-owner-key-not-for-the-public"}, factory=factory)
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "auto"})
    assert r.status_code == 201 and r.get_json()["provider"] == "demo"
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "anthropic"})
    assert r.status_code == 400 and "Add your Claude API key" in r.get_json()["error"]
    assert factory.keys == []
    assert c.get("/api/health").get_json()["server_key"] is False


def test_server_key_with_opt_in(tmp_path, sample_brief_dict):
    factory = Factory()
    c = make(tmp_path, env={"ANTHROPIC_API_KEY": "sk-ant-owner", "USE_SERVER_KEY": "1"}, factory=factory)
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "anthropic"})
    assert r.status_code == 201 and factory.keys == ["sk-ant-owner"]
    assert c.get("/api/health").get_json()["server_key"] is True


def test_rejected_key_error_does_not_echo_the_key(tmp_path, sample_brief_dict, caplog):
    caplog.set_level(logging.DEBUG)
    c = make(tmp_path, factory=Factory(error=FakeAuthError(f"invalid x-api-key: {KEY}")))
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "anthropic"},
               headers={"X-Anthropic-Key": KEY})
    assert r.status_code == 400
    assert "did not accept this API key" in r.get_json()["error"]
    assert KEY not in r.get_data(as_text=True) and KEY not in caplog.text


def test_client_errors_hide_the_key(tmp_path, sample_brief_dict, caplog):
    caplog.set_level(logging.DEBUG)

    def broken(api_key):
        raise RuntimeError(f"broken client for {api_key}")
    c = make(tmp_path, factory=broken)
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "anthropic"},
               headers={"X-Anthropic-Key": KEY})
    assert r.status_code == 400 and "Could not reach Claude" in r.get_json()["error"]
    assert KEY not in r.get_data(as_text=True) and KEY not in caplog.text


def test_unexpected_server_errors_hide_the_key(tmp_path, sample_brief_dict, caplog, monkeypatch):
    caplog.set_level(logging.DEBUG)
    import regional_content.server as server

    def boom(*args, **kwargs):
        raise RuntimeError(f"unexpected failure near {KEY}")
    monkeypatch.setattr(server, "create_project", boom)
    c = make(tmp_path, factory=Factory())
    r = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "anthropic"},
               headers={"X-Anthropic-Key": KEY})
    assert r.status_code == 500 and r.get_json()["error"].startswith("Something went wrong")
    assert KEY not in r.get_data(as_text=True) and KEY not in caplog.text
    assert "[key removed]" in caplog.text


def test_cors_preflight_from_github_pages(tmp_path):
    c = make(tmp_path)
    r = c.options("/api/projects", headers={"Origin": PAGES, "Access-Control-Request-Method": "POST",
                                            "Access-Control-Request-Headers": "content-type, x-anthropic-key"})
    assert r.status_code == 200
    assert r.headers["Access-Control-Allow-Origin"] == PAGES
    assert "X-Anthropic-Key" in r.headers["Access-Control-Allow-Headers"]
    assert "Access-Control-Allow-Origin" not in c.get("/api/health", headers={"Origin": "https://evil.example"}).headers


def test_security_headers_allow_hugging_face_framing_only(tmp_path):
    r = make(tmp_path).get("/api/health")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert "frame-ancestors 'self' https://huggingface.co" in r.headers["Content-Security-Policy"]
    assert r.headers["Cache-Control"] == "no-store"


def test_public_mode_keeps_browsers_apart(tmp_path, sample_brief_dict):
    c = make(tmp_path, env={"LIPI_PUBLIC": "1", "LIPI_MAX_PROJECTS": "2"})
    assert c.get("/api/projects").status_code == 400
    a, b = {"X-Lipi-Workspace": WS_A}, {"X-Lipi-Workspace": WS_B}
    pid = c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "demo"}, headers=a).get_json()["id"]
    assert [p["id"] for p in c.get("/api/projects", headers=a).get_json()] == [pid]
    assert c.get("/api/projects", headers=b).get_json() == []
    assert c.get(f"/api/projects/{pid}", headers=b).status_code == 404
    assert c.post(f"/api/projects/{pid}/lines/te-1/action", json={"action": "approve", "reviewer": "x"},
                  headers=b).status_code == 404
    assert c.get(f"/api/projects/{pid}/export?format=json&allow_partial=1", headers=b).status_code == 404
    assert c.post(f"/api/projects/{pid}/lines/te-1/action", json={"action": "approve", "reviewer": "x"},
                  headers=a).status_code == 200
    for _ in range(3):
        c.post("/api/projects", json={"brief": sample_brief_dict, "provider": "demo"}, headers=b)
    data = json.loads((tmp_path / "store.json").read_text(encoding="utf-8"))
    assert len(data["projects"]) == 2  # LIPI_MAX_PROJECTS
    # Public endpoints need no workspace.
    for path in ("/api/health", "/api/meta", "/api/sample-brief", "/"):
        assert c.get(path).status_code == 200, path
