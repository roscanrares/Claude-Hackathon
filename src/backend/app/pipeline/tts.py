"""TTS façade for the orchestrator.

Wraps :mod:`app.pipeline.tts_worker` (which spawns Coqui XTTS in a separate
``tts-test/voice_test`` venv subprocess — see worker docstring for the
rationale).

Public surface:
    is_available()          — cheap probe, true iff worker can be started
    hash_text(text)         — stable filename hash
    synthesize(text, path)  — single string -> file (used by orchestrator loop)
    synthesize_game(...)    — patch a game_dict in place; emit progress callback
    collect_bindings(game)  — extract every (text, [(parent, audio_key), ...])

The Issue 6 fix is preserved: ``is_available()`` lets the orchestrator
short-circuit and emit one SKIP event when synthesis is impossible, instead
of N per-string SKIPs.
"""

from __future__ import annotations

import hashlib
import logging
from pathlib import Path
from typing import Any, Callable, Iterable

from app.config import TTS_ENABLED, TTS_REFERENCE_VOICE

log = logging.getLogger(__name__)

# Try to import the worker; if unavailable (e.g. Python path issues) we
# behave as if TTS is disabled. This preserves the Issue 6 single-SKIP path.
try:
    from app.pipeline import tts_worker  # type: ignore

    _IMPORT_ERROR: str | None = None
except Exception as exc:  # noqa: BLE001
    tts_worker = None  # type: ignore[assignment]
    _IMPORT_ERROR = repr(exc)
    log.error("tts_worker import failed: %s", _IMPORT_ERROR)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def hash_text(text: str) -> str:
    return hashlib.sha1(text.strip().lower().encode("utf-8")).hexdigest()[:12]


def is_available() -> bool:
    """Cheap probe: True iff TTS *might* synthesize successfully.

    We check env flag, reference voice presence, and that the worker module
    + child python exist. We do NOT spawn the worker here — that happens
    lazily on the first synth call.
    """
    if not TTS_ENABLED:
        return False
    if tts_worker is None:
        return False
    if not TTS_REFERENCE_VOICE.exists():
        log.warning("TTS reference voice missing: %s", TTS_REFERENCE_VOICE)
        return False
    return tts_worker.is_worker_available()


def synthesize(
    text: str,
    out_path: Path,
    lang: str = "en",
    reference_voice: Path | None = None,
) -> bool:
    """Single-string synth (kept for backwards compatibility / unit tests)."""
    if not TTS_ENABLED or tts_worker is None:
        return False
    return tts_worker.synthesize(
        text, out_path, lang=lang, reference_voice=reference_voice
    )


# === BEGIN VOICE-CLONE HELPERS ============================================
def resolve_voice_clone(
    patient: Any | None, session_dir: Path | None = None
) -> Path | None:
    """Resolve the patient's voice clone reference to an absolute Path.

    Returns None if:
      * ``patient`` is None
      * ``patient.voice_clone_path`` is unset / empty
      * the resolved file does not exist on disk

    The returned path is suitable to pass straight into
    ``tts_worker.synthesize(reference_voice=...)``. When None, the worker
    falls back to the default reference voice — NEVER to Web Speech.
    """
    if patient is None:
        return None
    rel = getattr(patient, "voice_clone_path", None)
    if isinstance(patient, dict):  # tolerate raw dicts too
        rel = patient.get("voice_clone_path")
    if not rel:
        return None
    if session_dir is None:
        return None
    candidate = session_dir / rel
    if not candidate.exists() or candidate.stat().st_size == 0:
        log.warning(
            "Voice clone path set but file missing/empty: %s — falling back",
            candidate,
        )
        return None
    return candidate.resolve()


# === END VOICE-CLONE HELPERS ==============================================


# ---------------------------------------------------------------------------
# Game.json walking
# ---------------------------------------------------------------------------


Binding = tuple[str, list[tuple[dict[str, Any], str]]]


def collect_bindings(game_dict: dict[str, Any]) -> list[Binding]:
    """Walk a game.json dict, return one (text, [(parent, audio_key), ...]) per
    unique TTS string. Mutating ``parent[audio_key]`` later is how we patch
    audio paths back into game.json.

    Note: this also normalizes screens to have an ``audio`` field even if
    Claude omitted it, so we have a stable place to write the filename.
    """
    bindings: dict[str, list[tuple[dict[str, Any], str]]] = {}

    def _add(parent: dict[str, Any], text_key: str, audio_key: str) -> None:
        text = parent.get(text_key)
        if not text:
            return
        bindings.setdefault(text, []).append((parent, audio_key))

    for screen in game_dict.get("screens", []):
        # Main per-screen audio. Some Claude outputs use "instruction_audio"
        # (photo_explore/categorize), others use "audio" (start/end/naming).
        if "tts_text" in screen:
            audio_field = (
                "instruction_audio"
                if "instruction_audio" in screen
                else "audio"
            )
            if audio_field not in screen:
                screen.setdefault("audio", None)
                audio_field = "audio"
            _add(screen, "tts_text", audio_field)

        for hint in screen.get("hints", []) or []:
            if isinstance(hint, dict) and "text" in hint:
                _add(hint, "text", "audio")

        feedback = screen.get("feedback")
        if isinstance(feedback, dict):
            for key in ("correct", "incorrect"):
                fb = feedback.get(key)
                if isinstance(fb, dict) and fb.get("text"):
                    _add(fb, "text", "audio")

        for opt in screen.get("options", []) or []:
            if isinstance(opt, dict) and opt.get("text"):
                _add(opt, "text", "audio")

    # --- A1-NARRATION: synthesize per-photo narration tts_text. Defensive ---
    # against malformed shapes (Claude returning a list, a string, or omitting
    # the field) — same isinstance pattern used above for `feedback`/`hints`.
    narrations = game_dict.get("photo_narrations")
    if isinstance(narrations, dict):
        for entry in narrations.values():
            if not isinstance(entry, dict):
                continue
            if "tts_text" not in entry:
                continue
            entry.setdefault("audio", None)
            _add(entry, "tts_text", "audio")

    return list(bindings.items())


# ---------------------------------------------------------------------------
# Bulk synth used by orchestrator + regenerate endpoint
# ---------------------------------------------------------------------------


ProgressCb = Callable[[int, int, str, bool], None]
"""(index_done, total, text_preview, ok) — index_done is 1-based."""


def synthesize_game(
    game_dict: dict[str, Any],
    audio_dir: Path,
    *,
    lang: str = "en",
    progress: ProgressCb | None = None,
    batch_emit_every: int = 5,
    reference_voice: Path | None = None,
) -> dict[str, Any]:
    """Synthesize every unique tts_text in ``game_dict`` and patch the dict.

    Returns a stats dict::
        {"total": N, "ok": k, "skipped": N-k, "available": bool,
         "reference_voice": str|None, "fell_back": bool}

    Mutates ``game_dict`` in place: each parent's ``audio_key`` is set to the
    relative filename ``tts_<hex>.wav`` on success, or ``None`` on failure.

    NEW POLICY: If reference_voice is None/missing, skip TTS entirely and leave
    all audio fields as null. Audio synthesis only runs when a real voice clone
    reference is provided.
    """
    bindings = collect_bindings(game_dict)
    total = len(bindings)

    # NEW POLICY: Skip TTS entirely if no voice clone reference is provided.
    # This replaces the old behavior where missing clones fell back to default voice.
    if reference_voice is None:
        log.info("No voice reference provided — skipping TTS entirely")
        for _text, refs in bindings:
            for parent, audio_key in refs:
                parent[audio_key] = None
        if progress is not None:
            progress(total, total, "No voice reference uploaded; audio disabled for this session.", False)
        return {
            "total": total, "ok": 0, "skipped": total, "available": False,
            "reference_voice": None, "fell_back": False,
        }

    if total == 0:
        return {
            "total": 0, "ok": 0, "skipped": 0, "available": False,
            "reference_voice": None, "fell_back": False,
        }

    audio_dir.mkdir(parents=True, exist_ok=True)

    # Validate that the provided reference voice exists and is readable.
    # (reference_voice is already guaranteed non-None at this point due to the
    # early-exit check above.)
    if not reference_voice.exists() or reference_voice.stat().st_size == 0:
        log.warning(
            "Voice clone reference file missing or empty: %s",
            reference_voice,
        )
        for _text, refs in bindings:
            for parent, audio_key in refs:
                parent[audio_key] = None
        if progress is not None:
            progress(total, total, "Voice reference file not found; audio disabled.", False)
        return {
            "total": total, "ok": 0, "skipped": total, "available": False,
            "reference_voice": None, "fell_back": False,
        }

    # Up-front availability check — preserves Issue 6 single-skip semantics.
    if not is_available():
        for _text, refs in bindings:
            for parent, audio_key in refs:
                parent[audio_key] = None
        if progress is not None:
            progress(total, total, "(TTS unavailable)", False)
        return {
            "total": total, "ok": 0, "skipped": total, "available": False,
            "reference_voice": None, "fell_back": False,
        }

    # At this point: reference_voice is validated and TTS is available.
    active_ref: Path | None = reference_voice
    fell_back = False

    # Cache-bust per reference voice: cloned audio must NOT collide with the
    # default-voice files on disk. We tag the filename with a short digest of
    # the absolute reference path when one is supplied.
    ref_tag = ""
    if active_ref is not None:
        ref_tag = "_" + hashlib.sha1(
            str(active_ref).encode("utf-8")
        ).hexdigest()[:8]

    ok_count = 0
    for i, (text, refs) in enumerate(bindings, start=1):
        digest = hash_text(text)
        # XTTS produces 24kHz mono WAV; we keep .wav (Howler handles both).
        out_name = f"tts_{digest}{ref_tag}.wav"
        out_path = audio_dir / out_name
        ok = synthesize(text, out_path, lang=lang, reference_voice=active_ref)
        if ok:
            ok_count += 1
            for parent, audio_key in refs:
                parent[audio_key] = out_name
        else:
            for parent, audio_key in refs:
                parent[audio_key] = None
        # Throttle progress events so we don't flood SSE.
        if progress is not None and (
            i == 1 or i == total or i % batch_emit_every == 0
        ):
            progress(i, total, text[:48], ok)

    return {
        "total": total,
        "ok": ok_count,
        "skipped": total - ok_count,
        "available": True,
        "reference_voice": str(active_ref) if active_ref else None,
        "fell_back": fell_back,
    }


def existing_audio_files(audio_dir: Path) -> Iterable[Path]:
    if not audio_dir.exists():
        return []
    return sorted(audio_dir.glob("tts_*.wav"))
