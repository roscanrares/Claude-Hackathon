"""Tiny wrapper around the Anthropic SDK.

Tries the configured model id first; on a 404 / model-not-found falls back to
the configured fallback model and remembers the choice for the rest of the
process so we don't keep paying the round-trip on every call.
"""

from __future__ import annotations

import logging
from typing import Any

import anthropic

from app.config import (
    ANTHROPIC_API_KEY,
    ANTHROPIC_FALLBACK_MODEL,
    ANTHROPIC_MODEL,
)

log = logging.getLogger(__name__)

_client: anthropic.Anthropic | None = None
_active_model: str | None = None


def _get_client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        if not ANTHROPIC_API_KEY:
            raise RuntimeError(
                "ANTHROPIC_API_KEY is not set — "
                "make sure /Users/rares/claude-hackathon/.env exists "
                "and contains the key."
            )
        _client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    return _client


def active_model() -> str:
    """The model id that's currently being used."""
    return _active_model or ANTHROPIC_MODEL


def create_message(
    *,
    messages: list[dict[str, Any]],
    max_tokens: int = 1500,
    system: str | None = None,
) -> str:
    """Send messages to Claude, return the first text block.

    Handles model fallback transparently.
    """
    global _active_model
    client = _get_client()
    candidates = [_active_model] if _active_model else [ANTHROPIC_MODEL, ANTHROPIC_FALLBACK_MODEL]

    last_err: Exception | None = None
    for model in candidates:
        if model is None:
            continue
        try:
            kwargs: dict[str, Any] = {
                "model": model,
                "max_tokens": max_tokens,
                "messages": messages,
                "timeout": 600.0,  # 10 minutes; allows large max_tokens without triggering streaming requirement
            }
            if system:
                kwargs["system"] = system
            response = client.messages.create(**kwargs)
            _active_model = model
            for block in response.content:
                # The SDK returns typed blocks; we only care about text.
                text = getattr(block, "text", None)
                if text:
                    return text
            return ""
        except anthropic.NotFoundError as exc:
            log.warning("Model %s not found, trying fallback. (%s)", model, exc)
            last_err = exc
            continue
        except anthropic.APIStatusError as exc:
            # 404 sometimes surfaces as APIStatusError depending on SDK version
            status = getattr(exc, "status_code", None)
            if status in (400, 404) and "model" in str(exc).lower():
                log.warning("Model %s rejected (%s), trying fallback.", model, exc)
                last_err = exc
                continue
            raise

    assert last_err is not None
    raise last_err
