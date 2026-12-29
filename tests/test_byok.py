"""Bring your own Claude key, CORS and workspaces, without Flask. The Claude client is always a fake."""
import json
from types import SimpleNamespace

import pytest

from regional_content import byok
from regional_content.providers import AnthropicProvider, DemoProvider, ProviderError
from regional_content.store import JsonStore

KEY = "sk-ant-test-visitor-key-0123456789"


def fake_payload(languages):
    return {"lines": [{"source": "Order today!", "translations": {
        l: {"text": t, "back_translation": "Order today itself!"}
        for l, t in {"te": "ఈరోజే ఆర్డర్ చేయండి!", "hi": "आज ही ऑर्डर करें!", "ta": "இன்றே ஆர்டர் செய்யுங்கள்!"}.items()
        if l in languages}}]}


class Factory:
    """Records which key each client was built with; the client returns a canned answer."""

    def __init__(self, languages=("te", "hi", "ta"), error=None):
        self.keys = []
        self.languages = languages
        self.error = error

    def __call__(self, api_key):
        self.keys.append(api_key)

        def create(**kwargs):
            if self.error:
                raise self.error
            return SimpleNamespace(stop_reason="end_turn", stop_details=None,
                                   content=[SimpleNamespace(type="text", text=json.dumps(fake_payload(self.languages)))])
        return SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=create)))


class FakeAuthError(Exception):
    status_code = 401


def test_key_header_is_read_and_checked():
    assert byok.request_api_key({"X-Anthropic-Key": f"  {KEY} "}) == KEY
    assert byok.request_api_key({}) is None
    assert byok.request_api_key({"X-Anthropic-Key": ""}) is None
    assert byok.request_api_key({"X-Anthropic-Key": "sk-ant has spaces"}) is None
    assert byok.request_api_key({"X-Anthropic-Key": "sk-ant-\nnewline"}) is None


def test_visitor_key_builds_the_client_for_that_request(sample_brief):
    factory = Factory()
    provider = byok.choose_provider("auto", KEY, env={}, client_factory=factory)
    assert isinstance(provider, AnthropicProvider)
    out = provider.generate(sample_brief)
    assert factory.keys == [KEY]
    assert out[0]["translations"]["hi"]["text"] == "आज ही ऑर्डर करें!"
    assert KEY not in repr(provider)


def test_no_header_means_template_mode_even_with_a_server_key(monkeypatch):
    env = {"ANTHROPIC_API_KEY": "sk-ant-owner-key-should-not-be-used"}
    factory = Factory()
    assert isinstance(byok.choose_provider("auto", None, env=env, client_factory=factory), DemoProvider)
    with pytest.raises(ProviderError, match="Add your Claude API key"):
        byok.choose_provider("anthropic", None, env=env, client_factory=factory)
    assert factory.keys == []
    assert byok.server_key_enabled(env) is False


def test_server_key_only_with_explicit_opt_in(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-owner-key")
    env = {"ANTHROPIC_API_KEY": "sk-ant-owner-key", "USE_SERVER_KEY": "1"}
    assert byok.server_key_enabled(env)
    assert isinstance(byok.choose_provider("auto", None, env=env), AnthropicProvider)
    assert not byok.server_key_enabled({"USE_SERVER_KEY": "1"})  # opt-in without a key does nothing


def test_demo_choice_ignores_the_key():
    factory = Factory()
    assert isinstance(byok.choose_provider("demo", KEY, env={}, client_factory=factory), DemoProvider)
    assert factory.keys == []


def test_sdk_errors_never_echo_the_key(sample_brief):
    factory = Factory(error=FakeAuthError(f"invalid x-api-key {KEY}"))
    provider = byok.choose_provider("anthropic", KEY, env={}, client_factory=factory)
    with pytest.raises(ProviderError) as info:
        provider.generate(sample_brief)
    assert KEY not in str(info.value)
    assert "did not accept this API key" in str(info.value)
    assert info.value.__cause__ is None and info.value.__suppress_context__


def test_scrub():
    assert byok.scrub(f"bad {KEY}", KEY) == "bad [key removed]"
    assert byok.scrub("nothing", None) == "nothing"


def test_cors_allows_pages_and_localhost_with_the_key_header():
    h = byok.cors_headers("https://surathdurgaprasad.github.io", env={})
    assert h["Access-Control-Allow-Origin"] == "https://surathdurgaprasad.github.io"
    assert "X-Anthropic-Key" in h["Access-Control-Allow-Headers"]
    assert "X-Lipi-Workspace" in h["Access-Control-Allow-Headers"]
    assert "Content-Disposition" in h["Access-Control-Expose-Headers"]
    for origin in ("http://localhost:8000", "http://127.0.0.1:5500", "http://localhost"):
        assert byok.cors_headers(origin, env={})["Access-Control-Allow-Origin"] == origin
    for origin in ("https://evil.example", "https://surathdurgaprasad.github.io.evil.example",
                   "http://localhost.evil.example", None, ""):
        assert byok.cors_headers(origin, env={}) == {}
    assert byok.cors_headers("https://my.site", env={"LIPI_CORS_ORIGINS": "https://my.site/, https://b.site"})


def test_workspace_ids():
    assert byok.workspace_id({"X-Lipi-Workspace": "a1B2c3D4e5F6g7H8"}) == "a1B2c3D4e5F6g7H8"
    for bad in ("short", "../../etc/passwd-0000000", "x" * 65, ""):
        assert byok.workspace_id({"X-Lipi-Workspace": bad}) is None


def test_public_mode_settings():
    assert byok.public_mode({"LIPI_PUBLIC": "1"}) and not byok.public_mode({})
    assert byok.max_projects({}) == 0
    assert byok.max_projects({"LIPI_PUBLIC": "1"}) == 300
    assert byok.max_projects({"LIPI_PUBLIC": "1", "LIPI_MAX_PROJECTS": "5"}) == 5


def test_store_keeps_only_the_newest_projects(tmp_path, demo_project):
    s = JsonStore(tmp_path / "s.json")
    for i in range(6):
        s.put({**demo_project, "id": f"p{i}", "created_at": f"2026-12-2{i}T10:00:00Z"}, keep=3)
        assert len(s.list()) == min(i + 1, 3)
    assert [p["id"] for p in s.list()] == ["p5", "p4", "p3"]
    for i in range(4):  # same timestamp: the one saved last is kept
        s.put({**demo_project, "id": f"q{i}", "created_at": "2026-12-30T10:00:00Z"}, keep=2)
    assert {p["id"] for p in s.list()} == {"q3", "q2"}


def test_store_drops_old_client_records(tmp_path, demo_project):
    path = tmp_path / "s.json"
    path.write_text(json.dumps({"projects": {}, "clients": {"c1": {"code_hash": "x"}}}), encoding="utf-8")
    JsonStore(path).put(demo_project)
    assert "clients" not in json.loads(path.read_text(encoding="utf-8"))
