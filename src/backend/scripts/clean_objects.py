"""Standalone fallback: re-feather alpha channels of existing object PNGs.

Run this when the regenerate-objects endpoint is unavailable (e.g. SAM2
models missing) — it will not fix bad masks but it will smooth jagged edges
and remove salt-and-pepper. RGB pixels are preserved.

Usage:
    BACKEND_PYTHON=/path/to/sam-test/venv/bin/python \
    python -m scripts.clean_objects <session_id> [--update-index]

Or invoked directly (uses whatever python is on PATH):

    python src/backend/scripts/clean_objects.py 32cd426af9654d14916ea9a031daa8fd
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Make `app.*` imports work when this is run as a script from any cwd.
_HERE = Path(__file__).resolve()
_BACKEND = _HERE.parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

from app.pipeline.regenerate import smooth_existing_alpha  # noqa: E402
from app.storage import paths  # noqa: E402


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("session_id", help="session id (folder under data/sessions/)")
    p.add_argument(
        "--update-index",
        action="store_true",
        help="rewrite objects_index.json with low_quality + mask_stats fields",
    )
    args = p.parse_args()

    objects_dir = paths.objects_dir(args.session_id)
    if not objects_dir.exists():
        print(f"objects/ not found for session {args.session_id}", file=sys.stderr)
        return 2

    index_path = paths.objects_index_path(args.session_id)
    index: list[dict] = []
    if args.update_index and index_path.exists():
        index = json.loads(index_path.read_text())

    cleaned = 0
    low_quality = 0
    for png in sorted(objects_dir.glob("*.png")):
        if png.name.endswith("_thumb.png"):
            continue
        try:
            result = smooth_existing_alpha(png)
        except Exception as exc:  # noqa: BLE001
            print(f"  FAIL {png.name}: {exc}", file=sys.stderr)
            continue
        if not result.get("ok"):
            continue
        cleaned += 1
        if result.get("low_quality"):
            low_quality += 1
        if args.update_index:
            for entry in index:
                if entry.get("object_id") == png.stem:
                    entry["low_quality"] = bool(result.get("low_quality", False))
                    entry["mask_stats"] = result.get("mask_stats", {})
                    break
        print(
            f"  OK   {png.name} "
            f"(low_quality={result.get('low_quality')}, "
            f"area={result.get('mask_stats', {}).get('cleaned_area')})"
        )

    if args.update_index and index:
        index_path.write_text(json.dumps(index, indent=2))
        print(f"Updated {index_path}")

    print(f"\nDone — cleaned={cleaned} low_quality={low_quality}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
