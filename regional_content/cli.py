"""Command line: python -m regional_content <command>

  generate BRIEF.json [--provider demo|anthropic|auto]   create a project, print its id
  status PROJECT                                           show review progress
  export PROJECT --format F --out PATH [--allow-partial]   export approved lines
  serve [--host 127.0.0.1] [--port 8765] [--use-server-key]  run the review web app

The command line reads ANTHROPIC_API_KEY for --provider anthropic/auto. The web app does not use it
unless USE_SERVER_KEY=1 is set; visitors bring their own key instead (see README.md).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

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
    v.add_argument("--use-server-key", action="store_true",
                   help="Let the web app use ANTHROPIC_API_KEY from this machine (same as USE_SERVER_KEY=1). "
                        "Only for your own computer, never for a public server.")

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
        if args.cmd == "serve":
            from .server import create_app
            if args.use_server_key:
                os.environ["USE_SERVER_KEY"] = "1"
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
