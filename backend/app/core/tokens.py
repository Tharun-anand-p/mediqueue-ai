"""The shared token engine.

One sequence per doctor per day. App bookings and counter bookings both draw
from ``DoctorDay.last_issued_number``, so numbers interleave in real issue
order: after ten walk-ins an app user gets 11 and the counter issues 12.

Two different numbers live on a token:

``number``
    What the patient is told. It never changes, so a patient who is sent to the
    back of the queue still shows the same token on their phone.
``serve_order``
    What the queue is sorted by. Sending a patient to the back bumps this to
    the tail of the day and leaves ``number`` alone.
"""

from __future__ import annotations

import secrets
from datetime import date as date_cls
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import models as m
from app.core.errors import DomainError

#: How many further patients an absent patient is held for before being moved
#: to the end of the queue. From the abstract's fair-use rules.
ABSENT_HOLD_PATIENTS = 3

#: How many tokens ahead triggers the "you are nearly up" alert.
ALERT_TOKENS_AHEAD = 5


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------


def new_qr_payload() -> str:
    """Opaque, unguessable string encoded into the patient's QR code."""
    return "MQ-" + secrets.token_urlsafe(16)


def get_or_create_doctor_day(db: Session, doctor: m.Doctor, day: date_cls) -> m.DoctorDay:
    """Return the doctor's clinic row for ``day``, creating it if needed."""
    doctor_day = db.scalar(
        select(m.DoctorDay).where(m.DoctorDay.doctor_id == doctor.id, m.DoctorDay.day == day)
    )
    if doctor_day is None:
        doctor_day = m.DoctorDay(doctor_id=doctor.id, day=day, doctor_available=True)
        db.add(doctor_day)
        db.flush()
    return doctor_day


def open_tokens(db: Session, doctor_day: m.DoctorDay) -> list[m.Token]:
    """Tokens still in the queue, in serving order."""
    return list(
        db.scalars(
            select(m.Token)
            .where(
                m.Token.doctor_day_id == doctor_day.id,
                m.Token.status.in_(m.TOKEN_OPEN_STATUSES),
            )
            .order_by(m.Token.serve_order)
        )
    )


def tokens_ahead(db: Session, token: m.Token) -> int:
    """How many patients are still in front of this one."""
    if not token.is_open:
        return 0
    return (
        db.scalar(
            select(func.count())
            .select_from(m.Token)
            .where(
                m.Token.doctor_day_id == token.doctor_day_id,
                m.Token.status.in_(m.TOKEN_OPEN_STATUSES),
                m.Token.serve_order < token.serve_order,
            )
        )
        or 0
    )


def estimated_wait_minutes(db: Session, token: m.Token) -> int:
    """Rough wait for this token, from the queue in front and the doctor's pace."""
    doctor = token.doctor_day.doctor
    return tokens_ahead(db, token) * doctor.minutes_per_patient


def active_token_for_patient(db: Session, patient_id: int) -> m.Token | None:
    """The one token a patient may hold at a time, if they hold one."""
    return db.scalar(
        select(m.Token)
        .where(
            m.Token.patient_id == patient_id,
            m.Token.status.in_(m.TOKEN_OPEN_STATUSES),
        )
        .order_by(m.Token.issued_at)
    )


# --------------------------------------------------------------------------
# Issuing
# --------------------------------------------------------------------------


def check_app_booking_allowed(db: Session, patient: m.Patient, doctor_day: m.DoctorDay) -> None:
    """Raise if this patient may not book this clinic from the app.

    Counter booking deliberately skips every one of these checks except the
    daily limit and the doctor being present: the abstract keeps the counter
    open to patients the app has shut out.
    """
    from app.core import fairuse  # imported here to avoid a circular import

    doctor = doctor_day.doctor
    hospital = doctor.department.hospital

    if hospital.registration_status != m.REGISTRATION_APPROVED:
        raise DomainError(
            "HOSPITAL_NOT_APPROVED",
            "This hospital is not approved on MediQueue AI yet.",
            status=403,
        )

    if not hospital.reception_online:
        raise DomainError(
            "RECEPTION_OFFLINE",
            (
                f"{hospital.name} reception is offline, so app booking is paused. "
                "Tokens are still being issued at the hospital counter."
            ),
            status=409,
        )

    if not patient.verified:
        raise DomainError(
            "PATIENT_NOT_VERIFIED",
            "Verify your phone number before booking from the app.",
            status=403,
        )

    suspension = fairuse.active_suspension(patient, doctor_day.day)
    if suspension is not None:
        raise DomainError(
            "APP_BOOKING_SUSPENDED",
            (
                "App booking is suspended until "
                f"{suspension.isoformat()} because of three missed appointments. "
                "You can still take a token at the hospital counter."
            ),
            status=403,
            suspended_until=suspension.isoformat(),
        )

    existing = active_token_for_patient(db, patient.id)
    if existing is not None:
        raise DomainError(
            "ACTIVE_TOKEN_EXISTS",
            (
                f"You already hold token {existing.number} at "
                f"{existing.doctor_day.doctor.department.hospital.name}. "
                "Cancel it before booking another."
            ),
            status=409,
            active_token_id=existing.id,
            active_token_number=existing.number,
        )


def issue_token(
    db: Session,
    doctor_day: m.DoctorDay,
    channel: str,
    patient: m.Patient | None = None,
    walk_in_name: str = "",
    now: datetime | None = None,
) -> m.Token:
    """Hand out the next number in this clinic's shared sequence.

    ``channel`` is ``APP`` or ``COUNTER``. Both advance the same counter.
    """
    if channel not in m.CHANNELS:
        raise DomainError("BAD_CHANNEL", f"Unknown booking channel {channel!r}.", status=400)

    doctor = doctor_day.doctor

    if not doctor_day.doctor_available:
        raise DomainError(
            "DOCTOR_UNAVAILABLE",
            (
                f"Dr {doctor.name} is not available on {doctor_day.day.isoformat()}"
                + (f": {doctor_day.availability_note}" if doctor_day.availability_note else "")
            ),
            status=409,
        )

    if doctor_day.last_issued_number >= doctor.daily_token_limit:
        raise DomainError(
            "DAY_FULL",
            f"All {doctor.daily_token_limit} tokens for Dr {doctor.name} are taken today.",
            status=409,
        )

    if channel == m.CHANNEL_APP:
        if patient is None:
            raise DomainError("PATIENT_REQUIRED", "App booking needs a patient.", status=400)
        check_app_booking_allowed(db, patient, doctor_day)
    elif patient is not None:
        # The counter may book on behalf of a registered patient; the one
        # active token rule still holds for them.
        existing = active_token_for_patient(db, patient.id)
        if existing is not None:
            raise DomainError(
                "ACTIVE_TOKEN_EXISTS",
                f"{patient.name} already holds token {existing.number}.",
                status=409,
                active_token_id=existing.id,
            )

    doctor_day.last_issued_number += 1
    doctor_day.last_serve_order += 1

    token = m.Token(
        doctor_day_id=doctor_day.id,
        patient_id=patient.id if patient is not None else None,
        number=doctor_day.last_issued_number,
        serve_order=doctor_day.last_serve_order,
        channel=channel,
        status=m.TOKEN_WAITING,
        qr_code=new_qr_payload(),
        walk_in_name=walk_in_name,
        issued_at=now or m.utcnow(),
    )
    db.add(token)
    db.flush()
    # A late arrival can already be inside the alert window.
    raise_due_alerts(db, doctor_day)
    return token


# --------------------------------------------------------------------------
# Check-in
# --------------------------------------------------------------------------


def check_in(db: Session, qr_code: str, now: datetime | None = None) -> m.Token:
    """Patient scans their QR code at the hospital.

    A patient who is on hold after being absent goes straight back into the
    queue at their original place, so they are called next rather than waiting
    out the rest of the hold.
    """
    token = db.scalar(select(m.Token).where(m.Token.qr_code == qr_code))
    if token is None:
        raise DomainError("TOKEN_NOT_FOUND", "That QR code does not match any token.", status=404)

    if token.status in (m.TOKEN_CANCELLED, m.TOKEN_MISSED):
        raise DomainError(
            "TOKEN_CLOSED",
            f"Token {token.number} is no longer active ({token.status.lower()}).",
            status=409,
        )

    if token.checked_in_at is None:
        token.checked_in_at = now or m.utcnow()

    if token.status == m.TOKEN_HELD:
        # Arrived during the grace window: back in line at the original place.
        token.status = m.TOKEN_WAITING
        token.hold_release_at_served = None

    db.flush()
    return token


# --------------------------------------------------------------------------
# Reception: moving the queue along
# --------------------------------------------------------------------------


def current_token(db: Session, doctor_day: m.DoctorDay) -> m.Token | None:
    """The token the doctor is with right now, if any."""
    return db.scalar(
        select(m.Token).where(
            m.Token.doctor_day_id == doctor_day.id, m.Token.status == m.TOKEN_CALLED
        )
    )


def call_next(db: Session, doctor_day: m.DoctorDay, now: datetime | None = None) -> m.Token | None:
    """Call the next patient. Returns ``None`` when the queue is empty."""
    if current_token(db, doctor_day) is not None:
        raise DomainError(
            "PATIENT_IN_PROGRESS",
            "Finish with the current patient before calling the next one.",
            status=409,
        )

    nxt = db.scalar(
        select(m.Token)
        .where(m.Token.doctor_day_id == doctor_day.id, m.Token.status == m.TOKEN_WAITING)
        .order_by(m.Token.serve_order)
    )
    if nxt is None:
        return None

    nxt.status = m.TOKEN_CALLED
    nxt.called_at = now or m.utcnow()
    doctor_day.current_token_number = nxt.number
    db.flush()
    raise_due_alerts(db, doctor_day)
    return nxt


def mark_served(db: Session, doctor_day: m.DoctorDay, now: datetime | None = None) -> m.Token:
    """The called patient has been seen."""
    token = current_token(db, doctor_day)
    if token is None:
        raise DomainError("NO_CURRENT_PATIENT", "No patient has been called.", status=409)

    token.status = m.TOKEN_SERVED
    token.finished_at = now or m.utcnow()
    if token.checked_in_at is None:
        # Seen at the desk without scanning; still counts as having turned up.
        token.checked_in_at = token.finished_at
    doctor_day.served_count += 1
    db.flush()

    _release_expired_holds(db, doctor_day)
    raise_due_alerts(db, doctor_day)
    return token


def mark_absent(db: Session, doctor_day: m.DoctorDay, now: datetime | None = None) -> m.Token:
    """The called patient did not answer.

    They are held for ``ABSENT_HOLD_PATIENTS`` more patients and then moved to
    the end of the queue. A patient who was already moved to the end once and
    is absent again is closed as a no-show, which is what feeds the fair-use
    missed-day count; the abstract does not say what happens on a second
    absence, and cycling them forever is clearly not the intent.
    """
    token = current_token(db, doctor_day)
    if token is None:
        raise DomainError("NO_CURRENT_PATIENT", "No patient has been called.", status=409)

    doctor_day.current_token_number = token.number

    if token.times_requeued >= 1:
        from app.core import fairuse

        token.status = m.TOKEN_MISSED
        token.finished_at = now or m.utcnow()
        token.closure_reason = m.REASON_PATIENT_NO_SHOW
        db.flush()
        fairuse.record_no_show(db, token, now=now)
        _release_expired_holds(db, doctor_day)
        raise_due_alerts(db, doctor_day)
        return token

    token.status = m.TOKEN_HELD
    token.hold_release_at_served = doctor_day.served_count + ABSENT_HOLD_PATIENTS
    db.flush()
    raise_due_alerts(db, doctor_day)
    return token


def _release_expired_holds(db: Session, doctor_day: m.DoctorDay) -> list[m.Token]:
    """Move still-absent held patients to the end once their hold is up."""
    moved: list[m.Token] = []
    held = db.scalars(
        select(m.Token)
        .where(m.Token.doctor_day_id == doctor_day.id, m.Token.status == m.TOKEN_HELD)
        .order_by(m.Token.serve_order)
    )
    for token in held:
        if token.hold_release_at_served is None:
            continue
        if doctor_day.served_count < token.hold_release_at_served:
            continue
        doctor_day.last_serve_order += 1
        token.serve_order = doctor_day.last_serve_order
        token.status = m.TOKEN_WAITING
        token.hold_release_at_served = None
        token.times_requeued += 1
        # Let the alert fire again from the new position.
        token.alerted_at = None
        moved.append(token)
    if moved:
        db.flush()
    return moved


def advance(
    db: Session, doctor_day: m.DoctorDay, outcome: str, now: datetime | None = None
) -> dict:
    """Close the current patient with ``outcome`` then call the next one.

    ``outcome`` is ``served`` or ``absent``. This is what the reception console
    calls; the pieces above are also exposed so tests can drive them directly.
    """
    if outcome == "served":
        closed = mark_served(db, doctor_day, now=now)
    elif outcome == "absent":
        closed = mark_absent(db, doctor_day, now=now)
    else:
        raise DomainError("BAD_OUTCOME", f"Unknown outcome {outcome!r}.", status=400)

    nxt = call_next(db, doctor_day, now=now)
    return {"closed": closed, "called": nxt}


# --------------------------------------------------------------------------
# Cancelling and closing the day
# --------------------------------------------------------------------------


def cancel_token(
    db: Session,
    token: m.Token,
    reason: str = m.REASON_PATIENT_ADVANCE,
    now: datetime | None = None,
) -> m.Token:
    """Close a token early.

    Advance cancellation, doctor absence and system faults carry no fair-use
    penalty; only ``PATIENT_NO_SHOW`` records a missed day.
    """
    from app.core import fairuse

    if not token.is_open:
        raise DomainError(
            "TOKEN_CLOSED", f"Token {token.number} is already {token.status.lower()}.", status=409
        )

    doctor_day = token.doctor_day
    was_called = token.status == m.TOKEN_CALLED

    token.status = m.TOKEN_MISSED if reason == m.REASON_PATIENT_NO_SHOW else m.TOKEN_CANCELLED
    token.finished_at = now or m.utcnow()
    token.closure_reason = reason
    token.hold_release_at_served = None
    db.flush()

    if reason == m.REASON_PATIENT_NO_SHOW:
        fairuse.record_no_show(db, token, now=now)

    if was_called:
        doctor_day.current_token_number = token.number

    _release_expired_holds(db, doctor_day)
    raise_due_alerts(db, doctor_day)
    return token


def close_day(db: Session, doctor_day: m.DoctorDay, now: datetime | None = None) -> dict:
    """End the clinic. Anyone still waiting is recorded as a no-show.

    A patient who checked in but was never reached is not penalised: that is a
    system or clinic fault, not the patient's.
    """
    from app.core import fairuse

    missed: list[m.Token] = []
    not_reached: list[m.Token] = []

    for token in open_tokens(db, doctor_day):
        token.finished_at = now or m.utcnow()
        token.hold_release_at_served = None
        if token.checked_in_at is not None:
            token.status = m.TOKEN_CANCELLED
            token.closure_reason = m.REASON_SYSTEM_FAULT
            not_reached.append(token)
        else:
            token.status = m.TOKEN_MISSED
            token.closure_reason = m.REASON_PATIENT_NO_SHOW
            missed.append(token)
    db.flush()

    for token in missed:
        fairuse.record_no_show(db, token, now=now)

    return {"missed": missed, "not_reached": not_reached}


def cancel_clinic_for_doctor_absence(
    db: Session, doctor_day: m.DoctorDay, note: str = "", now: datetime | None = None
) -> list[m.Token]:
    """The doctor is not coming. Every token is cancelled, nobody is penalised."""
    doctor_day.doctor_available = False
    doctor_day.availability_note = note or "Doctor unavailable"
    cancelled = []
    for token in open_tokens(db, doctor_day):
        token.status = m.TOKEN_CANCELLED
        token.closure_reason = m.REASON_DOCTOR_ABSENT
        token.finished_at = now or m.utcnow()
        token.hold_release_at_served = None
        cancelled.append(token)
    db.flush()
    return cancelled


# --------------------------------------------------------------------------
# Alerts
# --------------------------------------------------------------------------


def raise_due_alerts(db: Session, doctor_day: m.DoctorDay, now: datetime | None = None) -> list[m.Notification]:
    """Alert patients once five tokens remain ahead of them.

    ``<=`` rather than ``==`` so a cancellation that drops someone from six
    ahead to four still alerts them.
    """
    created: list[m.Notification] = []
    hospital_name = doctor_day.doctor.department.hospital.name

    for token in open_tokens(db, doctor_day):
        if token.patient_id is None or token.alerted_at is not None:
            continue
        ahead = tokens_ahead(db, token)
        if 0 < ahead <= ALERT_TOKENS_AHEAD:
            token.alerted_at = now or m.utcnow()
            note = m.Notification(
                patient_id=token.patient_id,
                token_id=token.id,
                kind="QUEUE_NEARLY_UP",
                message=(
                    f"{ahead} patient{'s' if ahead != 1 else ''} ahead of you for token "
                    f"{token.number} with Dr {doctor_day.doctor.name} at {hospital_name}. "
                    "Please reach the hospital now."
                ),
                created_at=now or m.utcnow(),
            )
            db.add(note)
            created.append(note)
    if created:
        db.flush()
    return created
