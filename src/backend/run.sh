#!/usr/bin/env bash
# Launch the FastAPI server.
# By default we reuse the sam-test/ virtualenv since it already has torch +
# SAM2 + DINO + CLIP installed. Override BACKEND_PYTHON to point elsewhere.

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$HERE/../.." && pwd)"

BACKEND_PYTHON="${BACKEND_PYTHON:-$REPO_ROOT/sam-test/venv/bin/python}"

if [ ! -x "$BACKEND_PYTHON" ]; then
  echo "Python interpreter not found: $BACKEND_PYTHON"
  echo "Set BACKEND_PYTHON to a python>=3.11 with the requirements installed."
  exit 1
fi

cd "$HERE"
exec "$BACKEND_PYTHON" -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
