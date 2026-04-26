"""Pydantic models that mirror PLAN.md §3 game.json schema.

These are the contract between backend and frontend.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


# -- Patient profile ---------------------------------------------------------

class Patient(BaseModel):
    name: str
    age: int = Field(ge=0, le=120)
    profession: str = ""
    aphasia_type: Literal[
        "anomic",
        "broca_mild",
        "broca_moderate",
        "transcortical_motor",
        "conduction",
        "wernicke_mild",
    ] = "anomic"
    difficulty: Literal["easy", "medium", "hard"] = "easy"
    focus_area: str = ""
    notes: str | None = None
    # Therapist-configurable highlight mode for photo_explore screens.
    # "off"      — current behavior, no visual aid on the correct hotspot.
    # "always"   — subtle warm border on the correct hotspot from screen mount.
    # "adaptive" — escalating glow based on wrong taps + elapsed time.
    highlight_mode: Literal["off", "always", "adaptive"] = "off"
    # Therapist-selected voice persona that re-tones EVERY string Claude
    # generates (instructions, hints, feedback, narrations). Default keeps the
    # existing "professional-warm therapist" baseline so older sessions and
    # forms that don't pass the field stay untouched.
    voice_persona: Literal[
        "mom", "dad", "spouse", "friend", "therapist", "custom"
    ] = "therapist"
    # === BEGIN PRESETS-LENGTH SECTION (Patient fields) =====================
    # Therapist-controlled session length (number of total screens including
    # start/end). Default 10 preserves prior "8-12" behavior.
    game_length: int = Field(default=10, ge=5, le=30)
    # Density of activities per uploaded photo:
    #   light    — 1-2 screens reuse the same photo before moving on
    #   standard — 2-3 (default, matches previous behavior)
    #   deep     — 3-5 screens drilling on the same photo
    screens_per_photo: Literal["light", "standard", "deep"] = "standard"
    # === END PRESETS-LENGTH SECTION =========================================
    # === BEGIN PERSONA-CONTEXT SECTION (Patient fields) =====================
    # Free-text persona description used when ``voice_persona == "custom"``.
    # Lets the therapist describe an unusual relationship/voice in their own
    # words ("Grandma calling her sunshine", "Older brother who teases gently",
    # "Best friend from her bookstore days") that the LLM mimics across every
    # generated string. Required by the form when "custom" is picked, but kept
    # Optional here so older sessions and direct API callers that use one of
    # the 5 presets still validate cleanly.
    persona_custom: str | None = None
    # Free-text personal context (favorite things, inside jokes, family/pet
    # names, hobbies, quirks). Woven naturally into instructions, hints, and
    # feedback by the LLM — never forced into every line. Capped at 1000
    # characters via the form; backend just stores whatever the form sends.
    personal_context: str | None = Field(default=None, max_length=1000)
    # === END PERSONA-CONTEXT SECTION ========================================
    # === BEGIN VOICE-CLONE SECTION (Patient fields) =========================
    # Optional family-member voice reference for XTTS speaker cloning.
    # Filename relative to the session dir (e.g. "voice_ref.wav") — populated
    # by POST /api/sessions/{id}/voice-clone after ffmpeg normalization.
    # If unset, TTS falls back to the default reference voice. NEVER falls
    # back to Web Speech (per A2 policy).
    voice_clone_path: str | None = None
    # === END VOICE-CLONE SECTION ============================================


class CreateSessionBody(BaseModel):
    patient: Patient


# -- Game JSON -------------------------------------------------------------

class BBox(BaseModel):
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    w: float = Field(gt=0.0, le=1.0)
    h: float = Field(gt=0.0, le=1.0)


class Hotspot(BaseModel):
    object_id: str
    bbox: BBox
    is_correct: bool
    name: str


class Hint(BaseModel):
    level: int = Field(ge=1, le=3)
    text: str
    audio: str | None = None
    visual: str | None = None


class FeedbackEntry(BaseModel):
    text: str
    audio: str | None = None


class Feedback(BaseModel):
    correct: FeedbackEntry
    incorrect: FeedbackEntry


class NamingOption(BaseModel):
    text: str
    audio: str | None = None
    is_correct: bool


class CategorizeItem(BaseModel):
    object_id: str
    image: str
    is_correct: bool
    name: str


class StartScreen(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["start"]
    title: str
    subtitle: str = ""
    audio: str | None = None
    tts_text: str
    cta: str = "Start"


class PhotoExploreScreen(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["photo_explore"]
    photo: str
    instruction: str
    instruction_audio: str | None = None
    tts_text: str
    target_object_id: str
    hotspots: list[Hotspot] = Field(min_length=1)
    hints: list[Hint] = Field(default_factory=list)
    feedback: Feedback


class NamingScreen(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["naming"]
    object_image: str
    instruction: str
    instruction_audio: str | None = None
    tts_text: str
    # Presets-length: aphasia presets can clamp this to 2-3 (e.g.
    # broca_moderate, wernicke_mild). 4 remains the default for anomic etc.
    options: list[NamingOption] = Field(min_length=2, max_length=4)
    hints: list[Hint] = Field(default_factory=list)
    feedback: Feedback


class CategorizeScreen(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["categorize"]
    instruction: str
    instruction_audio: str | None = None
    tts_text: str
    items: list[CategorizeItem] = Field(min_length=4, max_length=6)
    hints: list[Hint] = Field(default_factory=list)
    feedback: Feedback


# === BEGIN A3 SECTION (new mini-game screen types) ===========================
# Three new touch-friendly screen types that exercise different aphasia skills:
#   * connect      — drag-line / tap-pair word-meaning matching
#   * odd_one_out  — categorisation-with-exclusion (4 items, 1 doesn't belong)
#   * sequence     — procedural sequencing (3-4 items in correct order)
# Each uses already-extracted objects (object_id refs match the detected list).


class ConnectLeftItem(BaseModel):
    """Image item on the left column of a connect screen."""

    object_id: str
    image: str


class ConnectRightItem(BaseModel):
    """Text description on the right column of a connect screen."""

    id: str
    text: str


class ConnectPair(BaseModel):
    """A correct (left, right) pairing the patient must form."""

    left_object_id: str
    right_id: str


class ConnectScreen(BaseModel):
    """Match each object image with the description that fits it (3-4 pairs)."""

    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["connect"]
    instruction: str
    instruction_audio: str | None = None
    tts_text: str
    left_items: list[ConnectLeftItem] = Field(min_length=3, max_length=4)
    right_items: list[ConnectRightItem] = Field(min_length=3, max_length=4)
    correct_pairs: list[ConnectPair] = Field(min_length=3, max_length=4)
    hints: list[Hint] = Field(default_factory=list)
    feedback: Feedback

    @model_validator(mode="after")
    def _check_pairs(self) -> ConnectScreen:
        if len(self.left_items) != len(self.right_items):
            raise ValueError(
                "connect: left_items and right_items must have the same length"
            )
        if len(self.correct_pairs) != len(self.left_items):
            raise ValueError(
                "connect: correct_pairs length must equal left_items length"
            )
        left_ids = {li.object_id for li in self.left_items}
        right_ids = {ri.id for ri in self.right_items}
        if len(left_ids) != len(self.left_items):
            raise ValueError("connect: duplicate left object_id values")
        if len(right_ids) != len(self.right_items):
            raise ValueError("connect: duplicate right id values")
        seen_left: set[str] = set()
        seen_right: set[str] = set()
        for p in self.correct_pairs:
            if p.left_object_id not in left_ids:
                raise ValueError(
                    f"connect: pair references unknown left_object_id "
                    f"{p.left_object_id!r}"
                )
            if p.right_id not in right_ids:
                raise ValueError(
                    f"connect: pair references unknown right_id {p.right_id!r}"
                )
            if p.left_object_id in seen_left:
                raise ValueError(
                    f"connect: left_object_id {p.left_object_id!r} appears in "
                    "more than one pair"
                )
            if p.right_id in seen_right:
                raise ValueError(
                    f"connect: right_id {p.right_id!r} appears in more than "
                    "one pair"
                )
            seen_left.add(p.left_object_id)
            seen_right.add(p.right_id)
        return self


class OddOneOutItem(BaseModel):
    """One of the 4 objects shown in an odd-one-out grid."""

    object_id: str
    image: str
    name: str
    is_odd: bool


class OddOneOutScreen(BaseModel):
    """Exactly 4 items, exactly 1 with ``is_odd=True``."""

    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["odd_one_out"]
    instruction: str
    instruction_audio: str | None = None
    tts_text: str
    items: list[OddOneOutItem] = Field(min_length=4, max_length=4)
    category_hint: str | None = None
    hints: list[Hint] = Field(default_factory=list)
    feedback: Feedback

    @model_validator(mode="after")
    def _check_one_odd(self) -> OddOneOutScreen:
        n_odd = sum(1 for it in self.items if it.is_odd)
        if n_odd != 1:
            raise ValueError(
                f"odd_one_out: must have exactly 1 odd item, found {n_odd}"
            )
        ids = {it.object_id for it in self.items}
        if len(ids) != len(self.items):
            raise ValueError("odd_one_out: duplicate object_id values")
        return self


class SequenceItem(BaseModel):
    """One step in a procedural sequence (1-indexed step number)."""

    object_id: str
    image: str
    name: str
    step: int = Field(ge=1, le=4)


class SequenceScreen(BaseModel):
    """Put 3-4 items in order. ``step`` values must form a 1..N consecutive run."""

    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["sequence"]
    instruction: str
    instruction_audio: str | None = None
    tts_text: str
    items: list[SequenceItem] = Field(min_length=3, max_length=4)
    hints: list[Hint] = Field(default_factory=list)
    feedback: Feedback

    @model_validator(mode="after")
    def _check_steps(self) -> SequenceScreen:
        n = len(self.items)
        steps = sorted(it.step for it in self.items)
        if steps != list(range(1, n + 1)):
            raise ValueError(
                f"sequence: items must use consecutive steps 1..{n}, got {steps}"
            )
        ids = {it.object_id for it in self.items}
        if len(ids) != n:
            raise ValueError("sequence: duplicate object_id values")
        return self


# === END A3 SECTION ===========================================================


class EndScreen(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    type: Literal["end"]
    title: str
    summary: dict[str, Any] = Field(default_factory=dict)
    audio: str | None = None
    tts_text: str
    cta_play_again: bool = True


Screen = (
    StartScreen
    | PhotoExploreScreen
    | NamingScreen
    | CategorizeScreen
    | ConnectScreen
    | OddOneOutScreen
    | SequenceScreen
    | EndScreen
)


class Assets(BaseModel):
    photos_base: str
    objects_base: str
    audio_base: str


class GameSettings(BaseModel):
    """Runtime knobs for the patient game (additive — must default safely)."""

    model_config = ConfigDict(extra="allow")

    highlight_mode: Literal["off", "always", "adaptive"] = "off"


# === BEGIN A1-NARRATION SECTION (per-photo warm narration overlay) =========
# A short italic-friendly sentence we play+show the FIRST time the patient
# encounters each unique photo. One entry per UNIQUE photo filename. Audio
# field is filled in by the TTS step in tts.py (alongside everything else).


class NarrationEntry(BaseModel):
    """Warm 12-25-word narration shown ONCE on first encounter of a photo."""

    model_config = ConfigDict(extra="allow")

    text: str            # human-readable narration (italic-styled in the UI)
    tts_text: str        # what TTS speaks; usually identical to ``text``
    audio: str | None = None  # tts filename, populated by the TTS step


# === END A1-NARRATION SECTION ==============================================


class GameJson(BaseModel):
    model_config = ConfigDict(extra="allow")

    schema_version: str = "1.0"
    session_id: str
    patient: Patient
    settings: GameSettings = Field(default_factory=GameSettings)
    assets: Assets
    screens: list[Screen] = Field(min_length=1)
    # === BEGIN A1-NARRATION SECTION (additive, backwards-compatible) =======
    # Map of unique photo filename -> NarrationEntry. Default empty so older
    # game.json blobs without narrations still validate cleanly.
    photo_narrations: dict[str, NarrationEntry] = Field(default_factory=dict)
    # === END A1-NARRATION SECTION ==========================================


# -- SSE event ---------------------------------------------------------------

class Event(BaseModel):
    step: Literal["vision", "segmentation", "game_gen", "tts", "done", "error"]
    status: Literal["started", "progress", "complete", "failed"]
    message: str = ""
    progress: float = 0.0
    elapsed_s: float = 0.0
    details: dict[str, Any] = Field(default_factory=dict)


# -- Results from patient ----------------------------------------------------

class ResultEvent(BaseModel):
    model_config = ConfigDict(extra="allow")

    screen_id: str
    type: str
    correct: bool | None = None
    attempts: int = 0
    hints_used: int = 0
    time_ms: int = 0


class ResultsBody(BaseModel):
    events: list[ResultEvent] = Field(default_factory=list)
    total_duration_s: float = 0.0
