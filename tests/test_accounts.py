"""Hosted-mode accounts: access codes, plans and monthly limits (no Flask needed)."""
from datetime import datetime, timezone

import pytest

from regional_content import accounts
from regional_content.cli import main
from regional_content.store import JsonStore

PEPPER = "test-pepper-0123456789"
NOW = datetime(2027, 1, 15, tzinfo=timezone.utc)


@pytest.fixture
def store(tmp_path):
    return JsonStore(tmp_path / "store.json")


def test_codes_are_readable_and_only_their_hash_is_stored(store):
    client, code = accounts.create_client(store, "Ammamma Foods", "studio", PEPPER, now=NOW)
    assert code.startswith("LIPI-") and len(code) == 14
    assert not set(code[5:].replace("-", "")) & set("01OI")
    raw = store.path.read_text(encoding="utf-8")
    assert code not in raw
    assert accounts.hash_code(code, PEPPER) in raw
    assert "code_hash" not in client


def test_authenticate_accepts_the_code_in_any_case_and_refuses_others(store):
    client, code = accounts.create_client(store, "Shop", "starter", PEPPER)
    assert accounts.authenticate(store, f"Bearer {code.lower()}", PEPPER)["id"] == client["id"]
    for bad in (None, "", "Bearer ", "Basic abc", "Bearer LIPI-AAAA-BBBB"):
        with pytest.raises(accounts.AuthError):
            accounts.authenticate(store, bad, PEPPER)
    with pytest.raises(accounts.AuthError):
        accounts.authenticate(store, f"Bearer {code}", "another-pepper-000000")
    store.set_client_active(client["id"], False)
    with pytest.raises(accounts.AuthError, match="isn't valid"):
        accounts.authenticate(store, f"Bearer {code}", PEPPER)


def test_plan_languages_and_monthly_limit(store):
    client, _ = accounts.create_client(store, "Shop", "starter", PEPPER)
    with pytest.raises(accounts.QuotaError, match="1 language") as exc:
        accounts.check_quota(store, client, ["te", "hi"], now=NOW)
    assert exc.value.status == 403
    for i in range(6):
        store.put({"id": f"p{i}", "client_id": client["id"], "created_at": "2027-01-0%dT10:00:00Z" % (i + 1)})
    store.put({"id": "old", "client_id": client["id"], "created_at": "2026-12-31T10:00:00Z"})
    store.put({"id": "other", "client_id": "someone-else", "created_at": "2027-01-02T10:00:00Z"})
    assert accounts.usage(store, client, now=NOW)["projects"] == 6
    with pytest.raises(accounts.QuotaError, match="all 6 projects for 2027-01"):
        accounts.check_quota(store, client, ["te"], now=NOW)
    accounts.check_quota(store, client, ["te"], now=datetime(2027, 2, 1, tzinfo=timezone.utc))


def test_admin_token_check():
    accounts.check_admin("Bearer s3cret-token", "s3cret-token")
    for bad in (None, "s3cret-token", "Bearer wrong"):
        with pytest.raises(accounts.AuthError):
            accounts.check_admin(bad, "s3cret-token")
    with pytest.raises(accounts.AuthError):
        accounts.check_admin("Bearer ", "")


def test_hosted_config_needs_a_pepper():
    assert accounts.HostedConfig.from_env({}).enabled is False
    with pytest.raises(RuntimeError, match="LIPI_CODE_PEPPER"):
        accounts.HostedConfig.from_env({"LIPI_HOSTED": "1"})
    assert accounts.HostedConfig.from_env({"LIPI_HOSTED": "1", "LIPI_CODE_PEPPER": PEPPER}).enabled


def test_create_client_validates_name_and_plan(store):
    with pytest.raises(ValueError):
        accounts.create_client(store, "  ", "studio", PEPPER)
    with pytest.raises(ValueError, match="Unknown plan"):
        accounts.create_client(store, "Shop", "gold", PEPPER)


def test_cli_add_client_list_and_switch_off(tmp_path, monkeypatch, capsys):
    path = str(tmp_path / "s.json")
    monkeypatch.delenv("LIPI_CODE_PEPPER", raising=False)
    assert main(["--store", path, "add-client", "--name", "Shop"]) == 1
    monkeypatch.setenv("LIPI_CODE_PEPPER", PEPPER)
    assert main(["--store", path, "add-client", "--name", "Shop", "--plan", "agency"]) == 0
    out = capsys.readouterr().out
    code = out.split("Access code (shown once, give it to the client): ")[1].strip()
    client = accounts.authenticate(JsonStore(path), f"Bearer {code}", PEPPER)
    assert main(["--store", path, "clients"]) == 0
    assert "agency" in capsys.readouterr().out
    assert main(["--store", path, "set-active", client["id"], "off"]) == 0
    with pytest.raises(accounts.AuthError):
        accounts.authenticate(JsonStore(path), f"Bearer {code}", PEPPER)
