"""Client accounts, access codes and monthly plan limits for the hosted service.

Ported from the cloud build (Lipi Studio's server/core.js). Off by default: the local review desk has
no sign-in. Set LIPI_HOSTED=1 to turn it on; then every API call except health, meta, plans and the
sample brief needs ``Authorization: Bearer <access code>``.

The owner adds a client with ``python -m regional_content add-client`` (or the admin endpoint) and
gets a one-time code like ``LIPI-7KQ2-M9XD``. Only a SHA-256 hash of the code, mixed with a
server-side pepper, is stored. A project counts against the plan when it is generated.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

# Prices are proposals carried over from the cloud build, not tested with customers.
PLANS: list[dict] = [
    {"id": "starter", "name": "Starter", "price_inr": 1499, "projects_per_month": 6, "languages": 1},
    {"id": "studio", "name": "Studio", "price_inr": 3999, "projects_per_month": 10, "languages": 3},
    {"id": "agency", "name": "Agency", "price_inr": 9999, "projects_per_month": 30, "languages": 3},
]
PLAN_IDS = {p["id"] for p in PLANS}
_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # no 0/O/1/I


class AuthError(Exception):
    def __init__(self, message: str, status: int = 401):
        super().__init__(message)
        self.status = status


class QuotaError(Exception):
    def __init__(self, message: str, status: int = 429):
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class HostedConfig:
    enabled: bool
    pepper: str = ""
    admin_token: str = ""

    @classmethod
    def from_env(cls, env=os.environ) -> "HostedConfig":
        enabled = env.get("LIPI_HOSTED") == "1"
        cfg = cls(enabled=enabled, pepper=env.get("LIPI_CODE_PEPPER", ""), admin_token=env.get("LIPI_ADMIN_TOKEN", ""))
        if enabled and len(cfg.pepper) < 16:
            raise RuntimeError("LIPI_HOSTED=1 needs LIPI_CODE_PEPPER (16+ random characters) in the environment.")
        return cfg


def plan_for(plan_id: str) -> dict:
    return next((p for p in PLANS if p["id"] == plan_id), PLANS[0])


def hash_code(code: str, pepper: str) -> str:
    return hashlib.sha256(f"{pepper}|{str(code).strip().upper()}".encode("utf-8")).hexdigest()


def new_code() -> str:
    s = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(8))
    return f"LIPI-{s[:4]}-{s[4:]}"


def month_of(iso_or_dt) -> str:
    if isinstance(iso_or_dt, datetime):
        return iso_or_dt.astimezone(timezone.utc).strftime("%Y-%m")
    return str(iso_or_dt)[:7]


def create_client(store, name: str, plan: str, pepper: str, now: datetime | None = None) -> tuple[dict, str]:
    """Adds a client and returns (public client record, access code). The code is shown only once."""
    name = (name or "").strip()[:80]
    if not name:
        raise ValueError("Give the client's business name.")
    if plan not in PLAN_IDS:
        raise ValueError(f"Unknown plan '{plan}'. Use one of: {', '.join(sorted(PLAN_IDS))}.")
    code = new_code()
    client = {"id": uuid.uuid4().hex[:12], "name": name, "plan": plan, "active": True,
              "created_at": (now or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")}
    store.create_client({**client, "code_hash": hash_code(code, pepper)})
    return client, code


def public(client: dict) -> dict:
    return {k: v for k, v in client.items() if k != "code_hash"}


def authenticate(store, authorization: str | None, pepper: str) -> dict:
    token = (authorization or "").strip()
    if not token.lower().startswith("bearer ") or not token[7:].strip():
        raise AuthError("Enter your access code.")
    client = store.client_by_hash(hash_code(token[7:].strip(), pepper))
    if not client or not client.get("active"):
        raise AuthError("That access code isn't valid. Check it, or ask for a new one.")
    return client


def check_admin(authorization: str | None, admin_token: str) -> None:
    if not admin_token or not hmac.compare_digest((authorization or "").encode(), f"Bearer {admin_token}".encode()):
        raise AuthError("Admin token required.", status=403)


def usage(store, client: dict, now: datetime | None = None) -> dict:
    m = month_of(now or datetime.now(timezone.utc))
    used = sum(1 for p in store.list() if p.get("client_id") == client["id"] and month_of(p.get("created_at", "")) == m)
    plan = plan_for(client["plan"])
    return {"month": m, "projects": used, "allowed": plan["projects_per_month"], "languages": plan["languages"]}


def check_quota(store, client: dict, languages: list[str], now: datetime | None = None) -> None:
    plan = plan_for(client["plan"])
    if len(languages) > plan["languages"]:
        n = plan["languages"]
        raise QuotaError(f"Your {plan['name']} plan includes {n} language{'s' if n > 1 else ''}.", status=403)
    u = usage(store, client, now)
    if u["projects"] >= u["allowed"]:
        raise QuotaError(f"You've used all {u['allowed']} projects for {u['month']}.")
