"""TTS worker — wraps Coqui XTTS v2 via the tts-test/ virtualenv.

The backend canonical venv (`sam-test/venv`) ships ``numpy>=2`` and
``torch>=2.6``, which are incompatible with Coqui's published wheels (they
pin ``numpy<2``).  Installing Coqui into ``sam-test/venv`` would either
downgrade NumPy (breaking SAM2/Grounding DINO/transformers) or fail outright.

Therefore we use the ``tts-test/voice_test`` venv (already populated with
``TTS==0.22.0`` + ``numpy==1.26`` + ``torch==2.4``) as a long-lived
subprocess. The subprocess loads XTTS v2 once (~30s on MPS), then accepts
synthesis requests over stdin (one JSON request per line) and emits one
JSON status line per request on stdout.

Design notes
------------
* Loading XTTS once is expensive (~2GB model, ~30s).  We persist the worker
  for the life of the FastAPI process, so all sessions share the same loaded
  model.
* MPS is volatile for audio in PyTorch — the child process tries MPS first
  then falls back to CPU on any load/synthesis exception.
* Failures in synthesis return ``False`` from :func:`synthesize`; the caller
  ( :mod:`app.pipeline.tts` ) leaves ``audio: null`` for that string and the
  patient frontend falls back to Web Speech.
* If the worker venv is missing (no ``tts-test/voice_test/bin/python``), we
  surface that as ``WorkerUnavailable`` exactly once and the caller emits a
  single SKIP event for the whole step (preserving the Issue 6 behavior).
* This module never imports ``TTS`` itself — only the child does — so the
  parent process stays compatible with the sam-test venv.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

from app.config import REPO_ROOT, TTS_REFERENCE_VOICE

log = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


class WorkerUnavailable(RuntimeError):
    """Raised when the TTS subprocess cannot be started or has died."""


def synthesize(
    text: str,
    out_path: Path,
    lang: str = "en",
    reference_voice: Path | None = None,
    timeout_s: float = 120.0,
) -> bool:
    """Synthesize ``text`` into ``out_path``. Return ``True`` on success.

    Idempotent: skips work when ``out_path`` already exists and is non-empty.
    Lazy-starts the long-lived worker on first call.
    """
    if out_path.exists() and out_path.stat().st_size > 0:
        return True

    text = (text or "").strip()
    if not text:
        return False

    ref = reference_voice or _normalized_reference()
    if ref is None or not ref.exists():
        log.error("TTS reference voice missing: %s", reference_voice or TTS_REFERENCE_VOICE)
        return False

    try:
        worker = _ensure_worker()
    except WorkerUnavailable as exc:
        log.warning("TTS worker unavailable: %s", exc)
        return False

    out_path.parent.mkdir(parents=True, exist_ok=True)
    req = {
        "text": text,
        "out_path": str(out_path),
        "lang": lang,
        "reference_voice": str(ref),
    }
    try:
        resp = worker.request(req, timeout_s=timeout_s)
    except WorkerUnavailable as exc:
        log.warning("TTS worker died: %s", exc)
        return False

    if not resp.get("ok"):
        log.warning(
            "XTTS synthesis failed for '%s' (%s)",
            text[:60],
            resp.get("error", "unknown"),
        )
        if out_path.exists():
            try:
                out_path.unlink()
            except OSError:
                pass
        return False
    return out_path.exists() and out_path.stat().st_size > 0


def is_worker_available() -> bool:
    """Cheap probe: True iff the worker venv exists and reference voice is set."""
    if not _WORKER_PYTHON.exists():
        return False
    ref = _normalized_reference()
    return ref is not None and ref.exists()


def shutdown() -> None:
    """Best-effort: terminate the long-lived worker."""
    global _worker
    with _worker_lock:
        if _worker is not None:
            try:
                _worker.close()
            except Exception:  # noqa: BLE001
                pass
            _worker = None


def model_info() -> dict[str, Any]:
    """Return diagnostic info for BACKEND-NOTES / health."""
    return {
        "model": "tts_models/multilingual/multi-dataset/xtts_v2",
        "worker_python": str(_WORKER_PYTHON),
        "reference_voice": str(_normalized_reference() or TTS_REFERENCE_VOICE),
        "available": is_worker_available(),
    }


# ---------------------------------------------------------------------------
# Internal: worker subprocess
# ---------------------------------------------------------------------------


_WORKER_PYTHON: Path = REPO_ROOT / "tts-test" / "voice_test" / "bin" / "python"
_WORKER_DRIVER: Path = Path(__file__).with_name("tts_worker_driver.py")
_REFERENCES_DIR: Path = REPO_ROOT / "tts-test" / "voice_clone_test" / "references"

_worker: "_Worker | None" = None
_worker_lock = threading.Lock()


def _ensure_worker() -> "_Worker":
    global _worker
    with _worker_lock:
        if _worker is not None and _worker.alive():
            return _worker
        if not _WORKER_PYTHON.exists():
            raise WorkerUnavailable(
                f"TTS worker python missing: {_WORKER_PYTHON}. Run "
                f"'python -m venv tts-test/voice_test && pip install TTS' first."
            )
        if not _WORKER_DRIVER.exists():
            raise WorkerUnavailable(f"driver missing: {_WORKER_DRIVER}")
        log.info("Spawning XTTS worker (python=%s)", _WORKER_PYTHON)
        _worker = _Worker(_WORKER_PYTHON, _WORKER_DRIVER)
        _worker.start()
        return _worker


def _normalized_reference() -> Path | None:
    """Pick a 16kHz mono WAV reference. Prefer the pre-cut Track one_14s.wav.

    The configured ``TTS_REFERENCE_VOICE`` is an mp3 — XTTS accepts it, but
    the pre-cut wav is faster to load and was the benchmark winner.
    """
    cand = _REFERENCES_DIR / "Track one_14s.wav"
    if cand.exists():
        return cand
    if TTS_REFERENCE_VOICE.exists():
        return TTS_REFERENCE_VOICE
    return None


class _Worker:
    """Bidirectional line-protocol wrapper around the driver subprocess."""

    READY_TOKEN = "TTS_WORKER_READY"

    def __init__(self, python: Path, driver: Path) -> None:
        self.python = python
        self.driver = driver
        self.proc: subprocess.Popen[str] | None = None
        self._io_lock = threading.Lock()
        self._stderr_thread: threading.Thread | None = None

    def start(self) -> None:
        env = dict(os.environ)
        # Quiet sub-noise; child prints structured JSON only on stdout.
        env.setdefault("PYTHONUNBUFFERED", "1")
        env.setdefault("COQUI_TOS_AGREED", "1")  # XTTS interactive prompt skip

        self.proc = subprocess.Popen(
            [str(self.python), str(self.driver)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
            env=env,
        )

        # Drain stderr to a logger thread so the OS buffer never blocks the child.
        def _drain_stderr() -> None:
            assert self.proc is not None and self.proc.stderr is not None
            for line in self.proc.stderr:
                line = line.rstrip()
                if line:
                    log.debug("[tts-worker] %s", line)

        self._stderr_thread = threading.Thread(
            target=_drain_stderr, daemon=True, name="tts-worker-stderr"
        )
        self._stderr_thread.start()

        # Wait for READY (stdout) — give it 5 minutes for the cold model load.
        ready = self._wait_ready(timeout_s=300.0)
        if not ready:
            self.close()
            raise WorkerUnavailable("TTS worker failed to become ready")
        log.info("TTS worker ready (%s)", ready)

    def _wait_ready(self, *, timeout_s: float) -> dict[str, Any] | None:
        assert self.proc is not None and self.proc.stdout is not None
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            line = self.proc.stdout.readline()
            if not line:
                if self.proc.poll() is not None:
                    return None
                continue
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                # The TTS lib prints non-JSON on stdout occasionally — ignore.
                continue
            if not isinstance(msg, dict):
                # Skip non-dict JSON (e.g., arrays or scalars from TTS lib output).
                continue
            if msg.get("event") == "ready":
                return msg
            if msg.get("event") == "fatal":
                log.error("TTS worker fatal: %s", msg.get("error"))
                return None
        return None

    def alive(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def request(self, req: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        if not self.alive() or self.proc is None or self.proc.stdin is None:
            raise WorkerUnavailable("worker not alive")
        # Serialize: only one in-flight request at a time.
        with self._io_lock:
            try:
                self.proc.stdin.write(json.dumps(req) + "\n")
                self.proc.stdin.flush()
            except (BrokenPipeError, OSError) as exc:
                raise WorkerUnavailable(f"stdin closed: {exc}") from exc

            assert self.proc.stdout is not None
            deadline = time.time() + timeout_s
            while time.time() < deadline:
                line = self.proc.stdout.readline()
                if not line:
                    if self.proc.poll() is not None:
                        raise WorkerUnavailable("worker exited mid-request")
                    continue
                line = line.strip()
                if not line:
                    continue
                try:
                    msg = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if not isinstance(msg, dict):
                    # Skip non-dict JSON (e.g., arrays or scalars from TTS lib output).
                    continue
                if msg.get("event") == "result":
                    return msg
                # Ignore other events (heartbeat / log).
            raise WorkerUnavailable(f"timeout after {timeout_s:.0f}s")

    def close(self) -> None:
        if self.proc is None:
            return
        try:
            if self.proc.stdin and not self.proc.stdin.closed:
                try:
                    self.proc.stdin.write(json.dumps({"cmd": "shutdown"}) + "\n")
                    self.proc.stdin.flush()
                except OSError:
                    pass
                try:
                    self.proc.stdin.close()
                except OSError:
                    pass
            try:
                self.proc.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                self.proc.terminate()
                try:
                    self.proc.wait(timeout=3.0)
                except subprocess.TimeoutExpired:
                    self.proc.kill()
        finally:
            self.proc = None
