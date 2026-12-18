"""Fresh simulated data every day, for the always-on public demo.

The demo database is seeded with queues "for today". A server that restarts
often (a free host that sleeps when idle) reseeds on every start, so the data
always looks live. A server kept awake would instead keep yesterday's queues,
and a judge opening the app three days later would find every queue empty.

So, when ``MEDIQUEUE_DEMO_DAILY_RESEED`` is on, the first request of a new day
rebuilds the simulated data for that day. Off by default: a local run, the
tests and any real deployment never have their data replaced.
"""

from __future__ import annotations

import logging
import threading
from datetime import date

log = logging.getLogger(__name__)

_lock = threading.Lock()
_seeded_day: date | None = None


def mark_seeded(day: date) -> None:
    """Record that the data already belongs to ``day`` (the start command seeds)."""
    global _seeded_day
    _seeded_day = day


def seeded_day() -> date | None:
    return _seeded_day


def refresh_if_new_day(today: date | None = None) -> bool:
    """Reseed once when the day changes. Returns True if it reseeded."""
    global _seeded_day
    today = today or date.today()
    if _seeded_day == today:
        return False
    with _lock:
        # Another request may have done it while this one waited.
        if _seeded_day == today:
            return False
        from app.seed import seed  # imported here: seed imports the whole app

        log.info("New day %s: rebuilding the simulated demo data", today)
        seed(reset=True, today=today)
        _seeded_day = today
        return True
