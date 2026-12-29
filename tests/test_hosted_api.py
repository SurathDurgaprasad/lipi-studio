"""Hosted mode of the web app: access codes, per-client projects, plan limits, admin endpoints."""
import pytest

pytest.importorskip("flask")

from regional_content import accounts  # noqa: E402
from regional_content.server import create_app  # noqa: E402

ADMIN = "admin-token-for-tests-0123456789"
HOSTED = accounts.HostedConfig(enabled=True, pepper="test-pepper-0123456789", admin_token=ADMIN)


@pytest.fixture
def app(tmp_path):
    a = create_app(store_path=tmp_path / "store.json", hosted=HOSTED)
    a.config["TESTING"] = True
    return a.test_client()


def add_client(app, name="Shop", plan="studio"):
    r = app.post("/api/admin/clients", json={"name": name, "plan": plan}, headers={"Authorization": f"Bearer {ADMIN}"})
    assert r.status_code == 201, r.get_json()
    body = r.get_json()
    return body["client"], {"Authorization": f"Bearer {body['code']}"}


def new_project(app, auth, sample_brief_dict, **brief_changes):
    return app.post("/api/projects", json={"brief": {**sample_brief_dict, **brief_changes}, "provider": "demo"}, headers=auth)


def test_public_endpoints_need_no_code(app):
    for path in ("/api/health", "/api/meta", "/api/sample-brief", "/api/plans"):
        assert app.get(path).status_code == 200, path
    assert app.get("/api/health").get_json()["hosted"] is True
    assert [p["id"] for p in app.get("/api/plans").get_json()["plans"]] == ["starter", "studio", "agency"]
    assert b"Pricing" in app.get("/pricing").data


def test_everything_else_needs_a_valid_code(app):
    assert app.get("/api/projects").status_code == 401
    assert app.get("/api/projects", headers={"Authorization": "Bearer LIPI-AAAA-BBBB"}).status_code == 401
    assert app.get("/api/me").status_code == 401


def test_admin_endpoints_need_the_admin_token(app):
    assert app.post("/api/admin/clients", json={"name": "X"}).status_code == 403
    assert app.post("/api/admin/clients", json={"name": "X"}, headers={"Authorization": "Bearer nope"}).status_code == 403
    r = app.post("/api/admin/clients", json={"name": "", "plan": "studio"}, headers={"Authorization": f"Bearer {ADMIN}"})
    assert r.status_code == 400


def test_clients_see_only_their_own_projects(app, sample_brief_dict):
    _, a = add_client(app, "A")
    _, b = add_client(app, "B")
    r = new_project(app, a, sample_brief_dict)
    assert r.status_code == 201
    pid = r.get_json()["id"]
    assert [p["id"] for p in app.get("/api/projects", headers=a).get_json()] == [pid]
    assert app.get("/api/projects", headers=b).get_json() == []
    assert app.get(f"/api/projects/{pid}", headers=b).status_code == 404
    line = r.get_json()["lines"][0]["id"]
    act = {"action": "approve", "reviewer": "B"}
    assert app.post(f"/api/projects/{pid}/lines/{line}/action", json=act, headers=b).status_code == 404
    assert app.get(f"/api/projects/{pid}/export?format=json&allow_partial=1", headers=b).status_code == 404
    assert app.post(f"/api/projects/{pid}/lines/{line}/action", json={**act, "reviewer": "A"}, headers=a).status_code == 200


def test_plan_limits(app, sample_brief_dict):
    _, starter = add_client(app, "Small", "starter")
    r = new_project(app, starter, sample_brief_dict, languages=["te", "hi"])
    assert r.status_code == 403
    assert "1 language" in r.get_json()["error"]
    for _ in range(6):
        assert new_project(app, starter, sample_brief_dict, languages=["te"]).status_code == 201
    r = new_project(app, starter, sample_brief_dict, languages=["te"])
    assert r.status_code == 429
    me = app.get("/api/me", headers=starter).get_json()
    assert me["client"]["plan"] == "starter" and me["usage"]["projects"] == 6 and me["usage"]["allowed"] == 6


def test_switched_off_client_is_refused(app, sample_brief_dict):
    client, auth = add_client(app)
    r = app.post(f"/api/admin/clients/{client['id']}/active", json={"active": False}, headers={"Authorization": f"Bearer {ADMIN}"})
    assert r.status_code == 200 and r.get_json()["client"]["active"] is False
    assert "code_hash" not in r.get_json()["client"]
    assert app.get("/api/projects", headers=auth).status_code == 401


def test_local_mode_has_no_sign_in(tmp_path):
    a = create_app(store_path=tmp_path / "s.json").test_client()
    assert a.get("/api/me").get_json() == {"hosted": False}
    assert a.get("/api/projects").status_code == 200
    assert a.post("/api/admin/clients", json={"name": "X"}).status_code == 404
    r = a.get("/api/health")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
