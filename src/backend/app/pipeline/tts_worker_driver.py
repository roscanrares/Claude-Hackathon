#!/usr/bin/env python3
"""Long-lived XTTS worker driver.

Runs inside the ``tts-test/voice_test`` virtualenv (TTS==0.22.0, numpy<2,
torch==2.4). Communicates with the parent over stdin/stdout using one
JSON message per line.

Protocol
--------
On startup, after the model is loaded, emits one line on stdout::
    {"event": "ready", "device": "mps"|"cpu", "load_time_s": float}

Then in a loop reads JSON requests from stdin::
    {"text": "...", "out_path": "/abs/path.wav", "lang": "en",
     "reference_voice": "/abs/path.wav"}

Or a shutdown command::
    {"cmd": "shutdown"}

For each request emits a single JSON line on stdout::
    {"event": "result", "ok": bool, "elapsed_s": float, "error"?: str}

Anything printed by the TTS library lands on stdout too — the parent
ignores non-JSON or non-"event" lines.  Errors / progress go to stderr,
which the parent drains into its logger.
"""

from __future__ import annotations

import json
import os
import sys
import time
import traceback
from pathlib import Path


def _emit(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def _log(msg: str) -> None:
    sys.stderr.write(msg + "\n")
    sys.stderr.flush()


def _load_model():
    import torch  # type: ignore

    # Coqui XTTS sets torch.load defaults that older numpy/torch are happy
    # with; on torch>=2.6 we'd need add_safe_globals — torch 2.4 in this venv
    # does NOT need that.
    from TTS.api import TTS  # type: ignore

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    _log(f"loading XTTS v2 on {device} ...")
    try:
        tts = TTS(
            "tts_models/multilingual/multi-dataset/xtts_v2",
            progress_bar=False,
        ).to(device)
    except Exception as exc:  # noqa: BLE001
        _log(f"{device} load failed ({exc!r}); falling back to CPU")
        device = "cpu"
        tts = TTS(
            "tts_models/multilingual/multi-dataset/xtts_v2",
            progress_bar=False,
        ).to("cpu")
    return tts, device


def _synthesize(tts, req: dict) -> dict:
    text: str = (req.get("text") or "").strip()
    out_path = req.get("out_path")
    lang = req.get("lang", "en")
    ref = req.get("reference_voice")

    if not text or not out_path or not ref:
        return {"event": "result", "ok": False, "error": "missing field", "elapsed_s": 0.0}

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists() and out.stat().st_size > 0:
        return {"event": "result", "ok": True, "elapsed_s": 0.0, "cached": True}

    if not Path(ref).exists():
        return {
            "event": "result",
            "ok": False,
            "error": f"reference_voice missing: {ref}",
            "elapsed_s": 0.0,
        }

    start = time.time()
    try:
        tts.tts_to_file(
            text=text,
            speaker_wav=str(ref),
            language=lang,
            file_path=str(out),
        )
    except Exception as exc:  # noqa: BLE001
        elapsed = time.time() - start
        _log(f"synth error: {exc!r}\n{traceback.format_exc(limit=2)}")
        # Try once more on CPU if MPS gave us trouble. Cheap heuristic: if the
        # error mentions mps/metal, reload to CPU.
        msg = str(exc).lower()
        if any(k in msg for k in ("mps", "metal", "device")):
            try:
                _log("retrying synth on CPU ...")
                # We can't trivially move XTTS to CPU mid-run; delete and reload.
                import torch  # type: ignore
                from TTS.api import TTS  # type: ignore

                cpu_tts = TTS(
                    "tts_models/multilingual/multi-dataset/xtts_v2",
                    progress_bar=False,
                ).to("cpu")
                start2 = time.time()
                cpu_tts.tts_to_file(
                    text=text,
                    speaker_wav=str(ref),
                    language=lang,
                    file_path=str(out),
                )
                elapsed = time.time() - start2
                ok = out.exists() and out.stat().st_size > 0
                # Drop the CPU tts; keep the MPS one for future calls.
                del cpu_tts
                if hasattr(torch, "mps"):
                    try:
                        torch.mps.empty_cache()  # type: ignore[attr-defined]
                    except Exception:  # noqa: BLE001
                        pass
                return {"event": "result", "ok": ok, "elapsed_s": round(elapsed, 3),
                        "fallback": "cpu"}
            except Exception as exc2:  # noqa: BLE001
                _log(f"CPU retry also failed: {exc2!r}")
                return {"event": "result", "ok": False, "error": str(exc2),
                        "elapsed_s": round(elapsed, 3)}
        return {"event": "result", "ok": False, "error": str(exc),
                "elapsed_s": round(elapsed, 3)}

    elapsed = time.time() - start
    ok = out.exists() and out.stat().st_size > 0
    return {"event": "result", "ok": ok, "elapsed_s": round(elapsed, 3)}


def main() -> int:
    # Suppress Coqui interactive ToS prompt and most progress noise.
    os.environ.setdefault("COQUI_TOS_AGREED", "1")
    t0 = time.time()
    try:
        tts, device = _load_model()
    except Exception as exc:  # noqa: BLE001
        _log(f"fatal load error: {exc!r}\n{traceback.format_exc()}")
        _emit({"event": "fatal", "error": str(exc)})
        return 1

    _emit({"event": "ready", "device": device, "load_time_s": round(time.time() - t0, 2)})

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError as exc:
            _emit({"event": "result", "ok": False, "error": f"bad json: {exc}"})
            continue
        if req.get("cmd") == "shutdown":
            break
        try:
            resp = _synthesize(tts, req)
        except Exception as exc:  # noqa: BLE001
            _log(f"unexpected error: {exc!r}\n{traceback.format_exc(limit=2)}")
            resp = {"event": "result", "ok": False, "error": str(exc), "elapsed_s": 0.0}
        _emit(resp)

    return 0


if __name__ == "__main__":
    sys.exit(main())
