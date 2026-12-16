"""Fair-use rules.

From the abstract:

* Patients are alerted when five tokens remain ahead  (in ``core.tokens``).
* A patient absent when called is held for three more patients, then moved to
  the end                                              (in ``core.tokens``).
* Three missed days without check-in within three months suspend app booking
  for one month; counter booking stays open             (here).
* Advance cancellations, doctor absence and system faults carry no penalty
                                                        (here and in ``core.tokens``).
"""

from __future__ import annotations

import calendar
from datetime import date as date_cls
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m

#: Missed days inside the window that trigger a suspension.
MISSED_DAYS_LIMIT = 3

#: Length of the rolling window the missed days are counted over, in months.
MISSED_WINDOW_MONTHS = 3

#: How long app booking is suspended for, in months.
SUSPENSION_MONTHS = 1


def add_months(start: date_cls, months: int) -> date_cls:
    """Shift a date by whole calendar months, clamping the day of month.

    31 January plus one month is 28 (or 29) February. Written out rather than
    pulling in dateutil for one function.
    """
    total = start.month - 1 + months
    year = start.year + total // 12
    month = total % 12 + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return date_cls(year, month, day)


def active_suspension(patient: m.Patient, on_day: date_cls) -> date_cls | None:
    """The date app booking reopens, or ``None`` if the patient is not suspended.

    ``app_booking_suspended_until`` is the first day booking works again, so a
    patient suspended on 10 January is free from 10 February.
    """
    until = patient.app_booking_suspended_until
    if until is None:
        return None
    if on_day >= until:
        return None
    return until


def countable_missed_days(
    db: Session, patient: m.Patient, as_of: date_cls
) -> list[m.MissedDay]:
    """Missed days inside the rolling window that have not been counted yet."""
    window_start = add_months(as_of, -MISSED_WINDOW_MONTHS)
    return list(
        db.scalars(
            select(m.MissedDay)
            .where(
                m.MissedDay.patient_id == patient.id,
                m.MissedDay.counted_for_suspension.is_(False),
                m.MissedDay.day > window_start,
                m.MissedDay.day <= as_of,
            )
            .order_by(m.MissedDay.day)
        )
    )


def record_no_show(
    db: Session, token: m.Token, now: datetime | None = None
) -> m.MissedDay | None:
    """Record that a patient held a token and never checked in.

    Only called for genuine no-shows. Returns ``None`` for walk-in tokens with
    no registered patient, or when that day is already recorded.
    """
    if token.patient_id is None:
        return None

    day = token.doctor_day.day
    existing = db.scalar(
        select(m.MissedDay).where(
            m.MissedDay.patient_id == token.patient_id, m.MissedDay.day == day
        )
    )
    if existing is not None:
        return existing

    missed = m.MissedDay(
        patient_id=token.patient_id,
        day=day,
        token_id=token.id,
        recorded_at=now or m.utcnow(),
    )
    db.add(missed)
    db.flush()

    apply_suspension_if_due(db, token.patient, as_of=day, now=now)
    return missed


def apply_suspension_if_due(
    db: Session,
    patient: m.Patient,
    as_of: date_cls,
    now: datetime | None = None,
) -> date_cls | None:
    """Suspend app booking when three missed days fall inside the window.

    The days that caused the suspension are marked as counted, so serving the
    same three days again cannot extend the ban. Counter booking is untouched:
    nothing here writes to any counter path.
    """
    missed = countable_missed_days(db, patient, as_of)
    if len(missed) < MISSED_DAYS_LIMIT:
        return None

    for day_row in missed[:MISSED_DAYS_LIMIT]:
        day_row.counted_for_suspension = True

    until = add_months(as_of, SUSPENSION_MONTHS)
    # Never shorten a suspension already running.
    if patient.app_booking_suspended_until is None or until > patient.app_booking_suspended_until:
        patient.app_booking_suspended_until = until

    db.add(
        m.Notification(
            patient_id=patient.id,
            kind="APP_BOOKING_SUSPENDED",
            message=(
                f"App booking is suspended until {patient.app_booking_suspended_until.isoformat()} "
                f"after {MISSED_DAYS_LIMIT} missed appointments in "
                f"{MISSED_WINDOW_MONTHS} months. You can still take a token at the "
                "hospital counter."
            ),
            created_at=now or m.utcnow(),
        )
    )
    db.flush()
    return patient.app_booking_suspended_until


def fair_use_status(db: Session, patient: m.Patient, as_of: date_cls | None = None) -> dict:
    """What the patient app shows on the fair-use card."""
    as_of = as_of or date_cls.today()
    suspension = active_suspension(patient, as_of)
    pending = countable_missed_days(db, patient, as_of)
    window_start = add_months(as_of, -MISSED_WINDOW_MONTHS)
    return {
        "app_booking_allowed": suspension is None,
        "suspended_until": suspension.isoformat() if suspension else None,
        "counter_booking_allowed": True,
        "missed_days_in_window": len(pending),
        "missed_days_limit": MISSED_DAYS_LIMIT,
        "window_start": window_start.isoformat(),
        "window_end": as_of.isoformat(),
        "missed_dates": [d.day.isoformat() for d in pending],
    }
