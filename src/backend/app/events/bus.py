"""In-memory pub/sub keyed by session_id, used to fan out SSE events.

For each session we keep:
  - a rolling history of the last 200 events (so late joiners can replay)
  - a set of subscriber asyncio.Queues that receive new events live

Producers (the orchestrator) call ``publish``.
Consumers (the SSE endpoint) call ``subscribe`` to get a queue + history snapshot.
"""

from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from threading import Lock
from typing import Any

_HISTORY_LIMIT = 200

_lock = Lock()
_history: dict[str, deque[dict[str, Any]]] = defaultdict(
    lambda: deque(maxlen=_HISTORY_LIMIT)
)
_subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)


def publish(session_id: str, event: dict[str, Any]) -> None:
    """Append event to history and forward to live subscribers (non-blocking)."""
    with _lock:
        _history[session_id].append(event)
        subs = list(_subscribers.get(session_id, set()))
    for q in subs:
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            # If a consumer is too slow, just drop the event — they'll catch up via history.
            pass


def subscribe(
    session_id: str,
) -> tuple[asyncio.Queue[dict[str, Any]], list[dict[str, Any]]]:
    """Return (queue, history_snapshot) for an SSE consumer."""
    q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=512)
    with _lock:
        _subscribers[session_id].add(q)
        history = list(_history[session_id])
    return q, history


def unsubscribe(session_id: str, queue: asyncio.Queue[dict[str, Any]]) -> None:
    with _lock:
        _subscribers.get(session_id, set()).discard(queue)


def history(session_id: str) -> list[dict[str, Any]]:
    with _lock:
        return list(_history[session_id])
