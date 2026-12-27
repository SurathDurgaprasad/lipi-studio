"""Start the review server on a fresh, throwaway store for the Playwright e2e run."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from regional_content.server import create_app  # noqa: E402

store = ROOT / "e2e" / ".tmp" / "store.json"
store.parent.mkdir(parents=True, exist_ok=True)
if store.exists():
    store.unlink()
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8799
create_app(store).run(host="127.0.0.1", port=port, debug=False)
