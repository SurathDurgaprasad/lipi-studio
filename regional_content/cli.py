"""Command line: python -m regional_content <command>

  generate BRIEF.json [--provider demo|anthropic|auto]   create a project, print its id
  status PROJECT                                           show review progress
  export PROJECT --format F --out PATH [--allow-partial]   export approved lines
  serve [--host 127.0.0.1] [--port 8765]                   run the review web app
  add-client --name NAME [--plan starter|studio|agency]    hosted mode: add a client, print its access code
  clients                                                  hosted mode: list clients and this month's use
  set-active CLIENT_ID on|off                              hosted mode: switch a client on or off
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from . import accounts
from .export import EXPORT_FORMATS, ExportBlocked, export_project
from .models import Brief, BriefError
from .providers import ProviderError, get_provider
from .review import create_project, progress
from .store import DEFAULT_STORE, JsonStore


def _store(args) -> JsonStore:
    return JsonStore(args.store or os.environ.get("REGIONAL_CONTENT_STORE") or DEFAULT_STORE)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="regional_content", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--store", help="Path to the JSON store (default data/store.json)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    g = sub.add_parser("generate", help="Generate a draft project from a brief")
    g.add_argument("brief")
    g.add_argument("--provider", default="auto", choices=["auto", "demo", "anthropic"])

    s = sub.add_parser("status", help="Show review progress")
    s.add_argument("project")

    e = sub.add_parser("export", help="Export approved lines")
    e.add_argument("project")
    e.add_argument("--format", required=True, choices=list(EXPORT_FORMATS))
    e.add_argument("--out", required=True)
    e.add_argument("--allow-partial", action="store_true",
                   help="Export approved lines even while some lines are still pending")

    v = sub.add_parser("serve", help="Run the local review web app")
    v.add_argument("--host", default="127.0.0.1")
    v.add_argument("--port", type=int, default=8765)

    a = sub.add_parser("add-client", help="Hosted mode: add a client and print its one-time access code")
    a.add_argument("--name", required=True)
    a.add_argument("--plan", default="studio", choices=[p["id"] for p in accounts.PLANS])

    sub.add_parser("clients", help="Hosted mode: list clients and this month's use")

    sa = sub.add_parser("set-active", help="Hosted mode: switch a client on or off")
    sa.add_argument("client")
    sa.add_argument("state", choices=["on", "off"])

    args = parser.parse_args(argv)
    store = _store(args)

    try:
        if args.cmd == "generate":
            brief = Brief.from_dict(json.loads(Path(args.brief).read_text(encoding="utf-8")))
            provider = get_provider(args.provider)
            project = create_project(brief, provider, project_id=store.new_id())
            store.put(project)
            print(f"Generated {len(project['lines'])} lines with the {provider.name} provider.")
            print(f"Project id: {project['id']}")
            return 0
        if args.cmd == "status":
            project = store.get(args.project)
            p = progress(project)
            print(f"{project['title']}: {p['reviewed']} of {p['total']} decided "
                  f"({p['approved']} approved, {p['rejected']} rejected, {p['edited']} edited, "
                  f"{p['pending']} pending)")
            for lang in project["brief"]["languages"]:
                lp = progress(project, lang)
                print(f"  {lang}: {lp['reviewed']}/{lp['total']} decided")
            return 0
        if args.cmd == "export":
            result = export_project(store.get(args.project), args.format, allow_partial=args.allow_partial)
            Path(args.out).parent.mkdir(parents=True, exist_ok=True)
            Path(args.out).write_bytes(result.content)
            print(f"Wrote {args.out}")
            return 0
        if args.cmd == "add-client":
            pepper = os.environ.get("LIPI_CODE_PEPPER", "")
            if len(pepper) < 16:
                print("Error: set LIPI_CODE_PEPPER (16+ random characters, the same value the server uses).",
                      file=sys.stderr)
                return 1
            client, code = accounts.create_client(store, args.name, args.plan, pepper)
            print(f"Added {client['name']} on the {accounts.plan_for(client['plan'])['name']} plan (id {client['id']}).")
            print(f"Access code (shown once, give it to the client): {code}")
            return 0
        if args.cmd == "clients":
            for c in store.list_clients():
                u = accounts.usage(store, c)
                state = "on" if c.get("active") else "off"
                print(f"{c['id']}  {state:3}  {c['plan']:8} {u['projects']}/{u['allowed']} this month  {c['name']}")
            return 0
        if args.cmd == "set-active":
            c = store.set_client_active(args.client, args.state == "on")
            print(f"{c['name']} is now {'on' if c['active'] else 'off'}.")
            return 0
        if args.cmd == "serve":
            from .server import create_app
            print(f"Review desk on http://{args.host}:{args.port}  (Ctrl+C to stop)")
            create_app(args.store).run(host=args.host, port=args.port, debug=False)
            return 0
    except ExportBlocked as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except (BriefError, ProviderError, KeyError, ValueError, FileNotFoundError, json.JSONDecodeError) as exc:
        print(f"Error: {exc.args[0] if isinstance(exc, KeyError) else exc}", file=sys.stderr)
        return 1
    return 1
