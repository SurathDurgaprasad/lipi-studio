"""Bring your own Claude key, CORS and per-browser workspaces for the web app.

Kept free of Flask so it can be tested on its own.

* A visitor's key arrives only on AI requests, in the ``X-Anthropic-Key`` header. It is used to build
  one Anthropic client for that request and then dropped: never stored, logged or sent back.
* Without the header the web app runs in template mode (the offline demo phrase bank). A server-wide
  ``ANTHROPIC_API_KEY`` is ignored by the web endpoints unless ``USE_SERVER_KEY=1`` is set, so a
  public demo never spends its owner's credit. The command line still reads ``ANTHROPIC_API_KEY``.
* ``LIPI_PUBLIC=1`` (set in the Docker image) keeps each browser's projects apart: the page sends a
  random workspace id in ``X-Lipi-Workspace`` and only sees projects made with it. There are no
  accounts and nothing to sign up for.
"""
from __future__ import annotations

import os
import re
from typing import Any, Mapping

from .providers import Provider, ProviderError, get_provider

KEY_HEADER = "X-Anthropic-Key"
WORKSPACE_HEADER = "X-Lipi-Workspace"
PAGES_ORIGIN = "https://surathdurgaprasad.github.io"
_LOCAL_ORIGIN = re.compile(r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$")
_WORKSPACE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")
_KEY_SHAPE = re.compile(r"^[\x21-\x7e]{8,300}$")  # printable ASCII, no spaces or newlines


def _on(env: Mapping[str, str], name: str) -> bool:
    return str(env.get(name, "")).strip().lower() in ("1", "true", "yes", "on")


def server_key_enabled(env: Mapping[str, str] = os.environ) -> bool:
    """True only when the owner opted in with USE_SERVER_KEY=1 and set ANTHROPIC_API_KEY."""
    return _on(env, "USE_SERVER_KEY") and bool(env.get("ANTHROPIC_API_KEY"))


def public_mode(env: Mapping[str, str] = os.environ) -> bool:
    return _on(env, "LIPI_PUBLIC")


def max_projects(env: Mapping[str, str] = os.environ) -> int:
    """How many projects a public server keeps (oldest are dropped first). 0 means no limit."""
    try:
        return max(0, int(env.get("LIPI_MAX_PROJECTS", "300" if public_mode(env) else "0")))
    except ValueError:
        return 300


def request_api_key(headers: Mapping[str, str]) -> str | None:
    """The visitor's key from the request header, or None. A malformed value counts as no key."""
    value = (headers.get(KEY_HEADER) or "").strip()
    return value if value and _KEY_SHAPE.match(value) else None


def workspace_id(headers: Mapping[str, str]) -> str | None:
    value = (headers.get(WORKSPACE_HEADER) or "").strip()
    return value if _WORKSPACE.match(value) else None


def choose_provider(requested: str, api_key: str | None, env: Mapping[str, str] = os.environ,
                    client_factory: Any = None) -> Provider:
    """Pick the provider for one web request.

    * The visitor's key (header) wins: 'auto' and 'anthropic' use it, 'demo' ignores it.
    * No key: 'auto' is template mode, 'anthropic' asks for a key, unless USE_SERVER_KEY=1.
    """
    requested = requested or "auto"
    if api_key:
        return get_provider(requested, api_key=api_key, use_env_key=False, client_factory=client_factory)
    return get_provider(requested, use_env_key=server_key_enabled(env), client_factory=client_factory, env=env)


def scrub(text: Any, secret: str | None) -> str:
    """Remove a secret from text before it is logged or returned."""
    text = str(text)
    return text.replace(secret, "[key removed]") if secret else text


def allowed_origins(env: Mapping[str, str] = os.environ) -> set[str]:
    extra = {o.strip().rstrip("/") for o in str(env.get("LIPI_CORS_ORIGINS", "")).split(",") if o.strip()}
    return {PAGES_ORIGIN} | extra


def cors_headers(origin: str | None, env: Mapping[str, str] = os.environ) -> dict[str, str]:
    """CORS response headers for an allowed origin (GitHub Pages, localhost, LIPI_CORS_ORIGINS)."""
    origin = (origin or "").rstrip("/")
    if not origin or not (origin in allowed_origins(env) or _LOCAL_ORIGIN.match(origin)):
        return {}
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": f"Content-Type, {KEY_HEADER}, {WORKSPACE_HEADER}",
        "Access-Control-Expose-Headers": "Content-Disposition",
        "Access-Control-Max-Age": "600",
        "Vary": "Origin",
    }


__all__ = ["KEY_HEADER", "WORKSPACE_HEADER", "PAGES_ORIGIN", "ProviderError", "server_key_enabled",
           "public_mode", "max_projects", "request_api_key", "workspace_id", "choose_provider", "scrub",
           "allowed_origins", "cors_headers"]
