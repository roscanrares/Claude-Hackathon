"""Configuration: paths, env vars, model defaults.

Loads /Users/rares/claude-hackathon/.env on import so every
sub-module sees ANTHROPIC_API_KEY etc.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# Repo root = three levels up from this file: app/ -> backend/ -> src/ -> repo
_THIS = Path(__file__).resolve()
BACKEND_DIR: Path = _THIS.parent.parent          # .../src/backend
SRC_DIR: Path = BACKEND_DIR.parent               # .../src
REPO_ROOT: Path = SRC_DIR.parent                 # .../claude-hackathon

# Load env from repo root
ENV_PATH: Path = REPO_ROOT / ".env"
load_dotenv(ENV_PATH)

# Paths used everywhere
DATA_DIR: Path = BACKEND_DIR / "data"
SESSIONS_DIR: Path = DATA_DIR / "sessions"
DB_PATH: Path = DATA_DIR / "session.db"

# External pipelines we wrap
SAM_TEST_DIR: Path = REPO_ROOT / "sam-test"
TTS_TEST_DIR: Path = REPO_ROOT / "tts-test"

# Reference voice for XTTS — env override allowed
DEFAULT_TTS_REFERENCE: Path = TTS_TEST_DIR / "voices" / "Track one.mp3"
TTS_REFERENCE_VOICE: Path = Path(
    os.getenv("TTS_REFERENCE_VOICE", str(DEFAULT_TTS_REFERENCE))
)

# Anthropic model id — try Opus 4.7 first, fall back to Sonnet 4.6 if 404.
# (The dated "claude-opus-4-7-20260401" alias is not yet served as of writing,
# so the bare alias is the safe default; override via ANTHROPIC_MODEL env.)
ANTHROPIC_MODEL: str = os.getenv("ANTHROPIC_MODEL", "claude-opus-4-7")
ANTHROPIC_FALLBACK_MODEL: str = os.getenv(
    "ANTHROPIC_FALLBACK_MODEL", "claude-sonnet-4-6"
)
ANTHROPIC_API_KEY: str | None = os.getenv("ANTHROPIC_API_KEY")

# Allow disabling TTS entirely for fast iteration / when XTTS is broken
TTS_ENABLED: bool = os.getenv("TTS_ENABLED", "1") not in {"0", "false", "False"}

# Demo mode helpers
DEMO_PHOTOS_DIR: Path = SAM_TEST_DIR / "photos"


def ensure_dirs() -> None:
    """Create backend data dirs at startup."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
