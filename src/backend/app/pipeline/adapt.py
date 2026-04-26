"""Adapted-session generator.

Takes an existing session's results + extracted objects and produces a NEW
session that:
  - reuses the same patient profile,
  - reuses the same photos and extracted objects (no re-running vision),
  - asks Claude to generate a new game biased toward the objects the patient
    struggled with most, optionally bumping difficulty.

The result is a new session_id whose game.json is ready under
``data/sessions/<new_id>/game.json``.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import time
import traceback
from typing import Any

from app.events import bus
from app.llm.anthropic_client import create_message
from app.pipeline import game_gen, results_analyzer, tts
from app.schemas import GameJson, Patient
from app.storage import paths, session as session_store

log = logging.getLogger(__name__)


def _emit(
    session_id: str,
    *,
    step: str,
    status: str,
    message: str = "",
    progress: float = 0.0,
    elapsed_s: float = 0.0,
    details: dict[str, Any] | None = None,
) -> None:
    bus.publish(
        session_id,
        {
            "step": step,
            "status": status,
            "message": message,
            "progress": round(progress, 4),
            "elapsed_s": round(elapsed_s, 2),
            "details": details or {},
        },
    )


def _link_or_copy_dir(src_dir, dst_dir) -> int:
    """Reflect ``src_dir`` contents into ``dst_dir`` cheaply.

    Tries hardlinks first (instant, zero disk usage), falls back to copy.
    Returns number of files reflected.
    """
    if not src_dir.exists():
        return 0
    dst_dir.mkdir(parents=True, exist_ok=True)
    n = 0
    for item in src_dir.iterdir():
        if not item.is_file():
            continue
        target = dst_dir / item.name
        if target.exists():
            continue
        try:
            os.link(item, target)
        except OSError:
            try:
                shutil.copyfile(item, target)
            except OSError as exc:
                log.warning("Could not reflect %s -> %s: %s", item, target, exc)
                continue
        n += 1
    return n


_SCHEMA_HINT = """
You MUST output a single JSON object with this exact shape (note feedback
correct/incorrect MUST each be objects with a "text" field — never bare strings):

{
  "schema_version": "1.0",
  "session_id": "<the new session id>",
  "patient": { ...echo the patient profile... },
  "assets": {
    "photos_base":  "<photos_base>",
    "objects_base": "<objects_base>",
    "audio_base":   "<audio_base>"
  },
  "screens": [
    {"id":"screen_1","type":"start","title":"Hello, <name>!","subtitle":"...","audio":null,"tts_text":"Hello <name>, are you ready to play?","cta":"Start"},
    {"id":"screen_2","type":"photo_explore","photo":"<filename>","instruction":"Tap the <object>","instruction_audio":null,"tts_text":"Tap the <object>","target_object_id":"<id>","hotspots":[{"object_id":"...","bbox":{"x":0.0,"y":0.0,"w":0.1,"h":0.1},"is_correct":true,"name":"..."}],"hints":[{"level":1,"text":"...","audio":null},{"level":2,"text":"...","audio":null},{"level":3,"text":"...","audio":null,"visual":"glow_target"}],"feedback":{"correct":{"text":"Yes! That's the <object>.","audio":null},"incorrect":{"text":"Try again.","audio":null}}},
    {"id":"screen_3","type":"naming","object_image":"<id>.png","instruction":"What is this?","instruction_audio":null,"tts_text":"What is this?","options":[{"text":"<wrong1>","audio":null,"is_correct":false},{"text":"<correct>","audio":null,"is_correct":true},{"text":"<wrong2>","audio":null,"is_correct":false},{"text":"<wrong3>","audio":null,"is_correct":false}],"hints":[{"level":1,"text":"...","audio":null},{"level":2,"text":"...","audio":null},{"level":3,"text":"...","audio":null}],"feedback":{"correct":{"text":"Yes!","audio":null},"incorrect":{"text":"Try again.","audio":null}}},
    {"id":"screen_4","type":"categorize","instruction":"Tap everything used for cooking","instruction_audio":null,"tts_text":"Tap everything used for cooking","items":[{"object_id":"...","image":"<id>.png","is_correct":true,"name":"..."}],"hints":[{"level":1,"text":"...","audio":null},{"level":2,"text":"...","audio":null},{"level":3,"text":"...","audio":null}],"feedback":{"correct":{"text":"Wonderful!","audio":null},"incorrect":{"text":"Try again.","audio":null}}},
    {"id":"screen_N","type":"end","title":"Great job, <name>!","summary":{"screens_completed":0,"duration_seconds":0},"audio":null,"tts_text":"Great job <name>, well done!","cta_play_again":true}
  ]
}
"""


def _bump_difficulty(current: str, suggestion: str) -> str:
    order = ["easy", "medium", "hard"]
    if current not in order:
        current = "easy"
    idx = order.index(current)
    if suggestion == "harder":
        return order[min(len(order) - 1, idx + 1)]
    if suggestion == "easier":
        return order[max(0, idx - 1)]
    return current


def _build_adapt_prompt(
    *, new_session_id: str, patient: Patient, photos: list[str],
    objects: list[dict[str, Any]], assets_base: dict[str, str],
    focus_names: list[str], overall: dict[str, Any], rationale: str,
) -> str:
    """Like game_gen._build_prompt but adds prior-results context."""
    patient_block = json.dumps(patient.model_dump(), indent=2)
    by_photo: dict[str, list[dict[str, Any]]] = {}
    for o in objects:
        by_photo.setdefault(o["photo_filename"], []).append({
            "object_id": o["object_id"], "name": o["name"],
            "category": o["category"], "bbox": o["bbox"],
            "therapeutic_priority": o.get("therapeutic_priority", "medium"),
        })
    objects_block = json.dumps(by_photo, indent=2)
    photos_block = json.dumps(photos)
    assets_block = json.dumps(assets_base, indent=2)
    focus_block = json.dumps(focus_names)
    overall_block = json.dumps(overall, indent=2)

    return f"""You are a senior speech-language pathologist designing the
SECOND session in an aphasia rehab program. The patient just finished session
ONE; we have their per-screen results. Your job: design the next session so
that the OBJECTS THEY STRUGGLED WITH appear more often. Output JSON ONLY.

PATIENT PROFILE (use this difficulty literally for the new session):
{patient_block}

LAST SESSION OVERALL:
{overall_block}

OBJECT NAMES TO PRACTICE MORE (the patient struggled with these):
{focus_block}

THERAPIST RATIONALE (informational): {rationale}

PHOTOS available (filenames; paths inferred from assets.photos_base):
{photos_block}

OBJECTS DETECTED (already segmented + cropped — grouped by photo):
{objects_block}

ASSETS BASE PATHS (use literally in the output):
{assets_block}

ADAPTATION RULES (this is the most important part):
- Bias the screens so each name in the focus list appears in AT LEAST TWO
  exercises of different types (e.g. once as the photo_explore target AND
  once as the naming answer, or once as the photo_explore target AND once as
  a correct categorize item).
- Other detected objects can still appear as distractors; don't remove them.
- Total screens: 8 to 10. Always include 1 start + 1 end. Mix
  photo_explore / naming / categorize in roughly equal proportions.
- Difficulty must match patient.difficulty exactly (already adjusted by us).
- Keep instructions <= 8 words, plain English. 3 progressive hints per
  exercise screen (semantic, location/use, visual reveal). Only photo_explore
  level-3 hints set "visual": "glow_target".
- Every screen has a non-empty tts_text.

HARD SCHEMA RULES (we reject the answer otherwise):
- All hotspot/categorize items reference an object_id from OBJECTS DETECTED,
  with the same name and bbox.
- For photo_explore: at least one hotspot is_correct=true and matches
  target_object_id. Distractors must be from the SAME photo.
- For naming: exactly four options, exactly one is_correct=true, the correct
  text equals the referenced object's name.
- For categorize: 4 to 6 items, mix of correct/incorrect.
- All screen ids unique. assets block echoed verbatim. Output is valid JSON.

{_SCHEMA_HINT}

session_id is "{new_session_id}".
"""


def _normalize_feedback(game: dict[str, Any]) -> None:
    """Coerce feedback shorthand into the canonical {text, audio} shape.

    Claude often forgets and writes "feedback": {"correct": "Nice!", ...}.
    Pydantic rejects that. Convert in place so the schema matches.
    """
    for screen in game.get("screens", []) or []:
        fb = screen.get("feedback")
        if not isinstance(fb, dict):
            continue
        for key in ("correct", "incorrect"):
            val = fb.get(key)
            if isinstance(val, str):
                fb[key] = {"text": val, "audio": None}
            elif isinstance(val, dict) and "audio" not in val:
                val.setdefault("audio", None)


def _strip_json_fence(text: str) -> str:
    if "```json" in text:
        return text.split("```json", 1)[1].split("```", 1)[0].strip()
    if "```" in text:
        return text.split("```", 1)[1].split("```", 1)[0].strip()
    return text.strip()


def _generate_adapted_game(
    *, new_session_id: str, patient: Patient, photos: list[str],
    objects: list[dict[str, Any]], assets_base: dict[str, str],
    focus_names: list[str], overall: dict[str, Any], rationale: str,
) -> GameJson:
    """Like game_gen.generate_game but using the adapt prompt and validators."""
    base_prompt = _build_adapt_prompt(
        new_session_id=new_session_id, patient=patient, photos=photos,
        objects=objects, assets_base=assets_base,
        focus_names=focus_names, overall=overall, rationale=rationale,
    )
    last_error: str | None = None
    for attempt in range(1, 4):
        prompt = base_prompt
        if last_error:
            prompt = (
                f"Previous attempt failed validation:\n{last_error}\n\n"
                "Return ONLY valid JSON.\n\n" + base_prompt
            )
        log.info("Adapt game-gen attempt %d/3", attempt)
        text = create_message(
            messages=[{"role": "user", "content": prompt}], max_tokens=8192
        )
        text = _strip_json_fence(text)
        try:
            game = json.loads(text)
        except json.JSONDecodeError as exc:
            last_error = f"json decode failed: {exc}"
            continue

        # Same validators as game_gen, plus a forgiving feedback fixup.
        game_gen._coerce_assets(game, assets_base)  # noqa: SLF001
        _normalize_feedback(game)
        # Inherit highlight_mode from the (possibly-bumped) patient profile.
        settings = game.get("settings") if isinstance(game.get("settings"), dict) else {}
        settings["highlight_mode"] = patient.highlight_mode
        game["settings"] = settings
        post_errs = game_gen._post_validate(game, objects)  # noqa: SLF001
        if post_errs:
            last_error = "; ".join(post_errs)
            log.warning("Adapt post-validation errors: %s", last_error)
            continue
        try:
            return GameJson.model_validate(game)
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)[:600]
            log.warning("Adapt pydantic validation failed: %s", last_error)
            continue
    raise RuntimeError(
        f"Adapted game generation failed after 3 attempts: {last_error}"
    )


def adapt_session(
    *,
    source_session_id: str,
    carry_photos: bool = True,
    run_in_thread: bool = False,
) -> str:
    """Create a new session adapted from ``source_session_id``.

    Returns the new session id immediately; the heavy work (game-gen + TTS)
    runs synchronously in this function unless ``run_in_thread`` is True.
    """
    src_meta = session_store.get_session(source_session_id)
    if src_meta is None:
        raise FileNotFoundError(f"source session not found: {source_session_id}")
    patient = Patient.model_validate(src_meta["patient"])

    # Pull last-session analysis (uses cached if available).
    analysis = results_analyzer.analyze_session(session_id=source_session_id)
    focus = list(analysis.get("next_session_focus") or [])
    diff_suggestion = analysis.get("difficulty_suggestion") or "keep"
    rationale = analysis.get("rationale") or ""
    overall = analysis.get("overall") or {}

    new_difficulty = _bump_difficulty(patient.difficulty, diff_suggestion)
    if new_difficulty != patient.difficulty:
        patient = patient.model_copy(update={"difficulty": new_difficulty})

    # Create a brand-new session row. Reuse the (possibly bumped) profile.
    new_sid = session_store.create_session(patient)
    paths.ensure_session_dirs(new_sid)

    # Persist a small note showing where we came from.
    note_path = paths.session_dir(new_sid) / "adapted_from.json"
    note_path.write_text(
        json.dumps(
            {
                "source_session_id": source_session_id,
                "focus": focus,
                "difficulty_change": (
                    None
                    if new_difficulty == src_meta["patient"]["difficulty"]
                    else f"{src_meta['patient']['difficulty']} -> {new_difficulty}"
                ),
            },
            indent=2,
        )
    )

    args = (new_sid, source_session_id, carry_photos, focus, overall, rationale)
    if run_in_thread:
        import threading

        threading.Thread(
            target=_run_adapt_pipeline, args=args, daemon=True
        ).start()
    else:
        _run_adapt_pipeline(*args)
    return new_sid


def _run_adapt_pipeline(
    new_sid: str,
    source_sid: str,
    carry_photos: bool,
    focus: list[str],
    overall: dict[str, Any],
    rationale: str,
) -> None:
    started = time.time()

    def emit(step: str, status: str, msg: str = "", progress: float = 0.0, **kw):
        _emit(
            new_sid, step=step, status=status, message=msg, progress=progress,
            elapsed_s=time.time() - started, details=kw or None,
        )

    try:
        meta = session_store.get_session(new_sid)
        if meta is None:
            raise RuntimeError(f"new session {new_sid} disappeared")
        patient = Patient.model_validate(meta["patient"])

        # STEP 1: reuse photos + extracted objects (no vision re-run).
        session_store.update_session_state(
            new_sid, state="processing", current_step="vision", progress=0.0
        )
        emit("vision", "started", f"Reusing extractions from {source_sid[:8]}...")
        n_photos = (
            _link_or_copy_dir(paths.photos_dir(source_sid), paths.photos_dir(new_sid))
            if carry_photos
            else 0
        )
        n_objects = _link_or_copy_dir(
            paths.objects_dir(source_sid), paths.objects_dir(new_sid)
        )
        src_index = paths.objects_index_path(source_sid)
        if src_index.exists():
            shutil.copyfile(src_index, paths.objects_index_path(new_sid))
        emit(
            "vision", "complete",
            f"Reused {n_photos} photos and {n_objects} object crops",
            1.0, reused_from=source_sid,
        )

        # STEP 2: segmentation (no-op — index already on disk).
        session_store.update_session_state(new_sid, current_step="segmentation")
        emit("segmentation", "complete", "Index reused from prior session", 1.0)

        # STEP 3: adapted game-gen.
        session_store.update_session_state(new_sid, current_step="game_gen")
        emit("game_gen", "started", "Generating adapted game...")
        objects_index_path = paths.objects_index_path(new_sid)
        objects_index: list[dict[str, Any]] = (
            json.loads(objects_index_path.read_text())
            if objects_index_path.exists()
            else []
        )
        if not objects_index:
            raise RuntimeError("no extracted objects available — cannot adapt")
        photos = sorted(
            p.name for p in paths.photos_dir(new_sid).iterdir() if p.is_file()
        )
        if not photos:
            raise RuntimeError(
                "no photos in new session and carry_photos=False — cannot adapt"
            )
        assets_base = {
            "photos_base": f"/sessions/{new_sid}/photos",
            "objects_base": f"/sessions/{new_sid}/objects",
            "audio_base": f"/sessions/{new_sid}/audio",
        }
        game = _generate_adapted_game(
            new_session_id=new_sid, patient=patient, photos=photos,
            objects=objects_index, assets_base=assets_base,
            focus_names=focus, overall=overall, rationale=rationale,
        )
        game_dict = game.model_dump()
        paths.game_json_path(new_sid).write_text(json.dumps(game_dict, indent=2))
        emit(
            "game_gen", "complete",
            f"Adapted game has {len(game_dict.get('screens', []))} screens", 1.0,
        )

        # STEP 4: TTS — reuse cached wavs from the source session by hash, then
        # synthesize anything new via the public TTS API.
        session_store.update_session_state(new_sid, current_step="tts")
        bindings = tts.collect_bindings(game_dict)
        audio_dir = paths.audio_dir(new_sid)
        audio_dir.mkdir(parents=True, exist_ok=True)
        reused_audio = _reuse_audio_files(
            bindings, paths.audio_dir(source_sid), audio_dir
        )
        emit(
            "tts", "started",
            f"Synthesizing up to {len(bindings)} strings "
            f"({reused_audio} carried over from source)",
        )

        def _tts_progress(done: int, total: int, msg: str, ok: bool) -> None:
            emit("tts", "progress", msg, done / max(1, total), ok=ok)

        try:
            clone_ref = tts.resolve_voice_clone(
                patient, paths.session_dir(new_sid)
            )
            stats = tts.synthesize_game(
                game_dict, audio_dir, progress=_tts_progress,
                reference_voice=clone_ref,
            )
            emit(
                "tts", "progress",
                f"TTS complete: {stats.get('ok', 0)}/{stats.get('total', 0)} "
                "strings synthesized",
                1.0, **stats,
            )
        except Exception as exc:  # noqa: BLE001
            log.warning("synthesize_game failed: %s — leaving audio null", exc)
            for _text, refs in bindings:
                for parent, audio_key in refs:
                    if parent.get(audio_key) is None:
                        parent[audio_key] = None

        paths.game_json_path(new_sid).write_text(json.dumps(game_dict, indent=2))
        emit("tts", "complete", "Audio ready", 1.0)

        # TASK 23: adapted sessions auto-approve. The therapist already vetted
        # the parent session; forcing a second review cycle on every adapt
        # would be tedious and the patient would be locked out for ~10s extra.
        # Documented in BACKEND-NOTES.md.
        session_store.update_session_state(
            new_sid, state="approved", current_step="done", progress=1.0
        )
        emit("done", "complete", "Adapted game ready (auto-approved)", 1.0)
    except Exception as exc:  # noqa: BLE001
        log.exception("Adapt pipeline failed for %s", new_sid)
        try:
            session_store.update_session_state(
                new_sid, state="failed", current_step="error"
            )
        except Exception:
            pass
        emit(
            "error", "failed", str(exc), 0.0,
            traceback=traceback.format_exc(limit=2),
        )


def _reuse_audio_files(bindings, src_audio, dst_audio) -> int:
    """Hardlink or copy any wavs that already exist in the source session."""
    if not src_audio.exists():
        return 0
    reused = 0
    for text, refs in bindings:
        digest = tts.hash_text(text)
        wav_name = f"tts_{digest}.wav"
        src_wav = src_audio / wav_name
        dst_wav = dst_audio / wav_name
        if src_wav.exists() and not dst_wav.exists():
            try:
                os.link(src_wav, dst_wav)
            except OSError:
                try:
                    shutil.copyfile(src_wav, dst_wav)
                except OSError:
                    continue
            reused += 1
        if dst_wav.exists():
            for parent, audio_key in refs:
                parent[audio_key] = wav_name
    return reused
