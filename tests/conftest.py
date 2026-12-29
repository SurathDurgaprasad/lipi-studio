import json
import socket
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Tests must never make real network calls (localhost is allowed for the e2e server)."""
    real_connect = socket.socket.connect

    def guarded(self, address, *args, **kwargs):
        host = address[0] if isinstance(address, tuple) else address
        if host not in ("127.0.0.1", "localhost", "::1"):
            raise RuntimeError(f"Network access blocked in tests: {address}")
        return real_connect(self, address, *args, **kwargs)

    monkeypatch.setattr(socket.socket, "connect", guarded)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    for name in ("USE_SERVER_KEY", "LIPI_PUBLIC", "LIPI_MAX_PROJECTS", "LIPI_CORS_ORIGINS",
                 "REGIONAL_CONTENT_READBACK"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def sample_brief_dict():
    return json.loads((ROOT / "examples" / "sample_brief.json").read_text(encoding="utf-8"))


@pytest.fixture
def sample_brief(sample_brief_dict):
    from regional_content.models import Brief
    return Brief.from_dict(sample_brief_dict)


@pytest.fixture
def demo_project(sample_brief):
    from regional_content.review import create_project
    from regional_content.providers import DemoProvider
    return create_project(sample_brief, DemoProvider(), project_id="p1", now="2026-12-27T10:00:00Z")
