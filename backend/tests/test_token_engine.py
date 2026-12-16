"""Tests for the shared app/counter token sequence."""

from __future__ import annotations

import pytest

from app import models as m
from app.core.errors import DomainError
from app.core.tokens import (
    ABSENT_HOLD_PATIENTS,
    advance,
    call_next,
    cancel_token,
    check_in,
    close_day,
    current_token,
    issue_token,
    mark_absent,
    mark_served,
    open_tokens,
    tokens_ahead,
)


# --------------------------------------------------------------------------
# The shared sequence
# --------------------------------------------------------------------------


def test_app_and_counter_share_one_sequence(db, doctor_day, patient):
    """The abstract's worked example, verbatim.

    After ten walk-ins an app user gets token 11 and the counter issues 12.
    """
    for i in range(10):
        walk_in = issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name=f"Walk-in {i + 1}")
        assert walk_in.number == i + 1
        assert walk_in.channel == m.CHANNEL_COUNTER

    app_token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert app_token.number == 11
    assert app_token.channel == m.CHANNEL_APP

    next_counter = issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name="Walk-in 11")
    assert next_counter.number == 12
    assert next_counter.channel == m.CHANNEL_COUNTER

    assert doctor_day.last_issued_number == 12


def test_sequence_interleaves_in_real_issue_order(db, doctor_day, make_patient):
    """Numbers follow the order tokens were actually handed out, not the channel."""
    order = ["COUNTER", "APP", "APP", "COUNTER", "APP"]
    issued = []
    for channel in order:
        if channel == m.CHANNEL_APP:
            issued.append(issue_token(db, doctor_day, channel, patient=make_patient()))
        else:
            issued.append(issue_token(db, doctor_day, channel, walk_in_name="Walk-in"))

    assert [t.number for t in issued] == [1, 2, 3, 4, 5]
    assert [t.channel for t in issued] == order


def test_sequences_are_independent_per_doctor_and_day(db, doctor, hospital, today, make_patient):
    """Each doctor's clinic has its own sequence, and each day restarts at 1."""
    from datetime import timedelta

    from app.core.tokens import get_or_create_doctor_day

    other_doctor = m.Doctor(
        department_id=doctor.department_id, name="B. Lakshmi", minutes_per_patient=5
    )
    db.add(other_doctor)
    db.flush()

    day_one = get_or_create_doctor_day(db, doctor, today)
    day_two = get_or_create_doctor_day(db, doctor, today + timedelta(days=1))
    other_day_one = get_or_create_doctor_day(db, other_doctor, today)

    for _ in range(3):
        issue_token(db, day_one, m.CHANNEL_COUNTER, walk_in_name="W")

    assert issue_token(db, day_two, m.CHANNEL_COUNTER, walk_in_name="W").number == 1
    assert issue_token(db, other_day_one, m.CHANNEL_COUNTER, walk_in_name="W").number == 1
    assert issue_token(db, day_one, m.CHANNEL_COUNTER, walk_in_name="W").number == 4


def test_daily_token_limit_closes_the_day(db, doctor, doctor_day, patient):
    doctor.daily_token_limit = 2
    db.flush()

    issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name="W1")
    issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name="W2")

    with pytest.raises(DomainError) as exc:
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert exc.value.code == "DAY_FULL"


# --------------------------------------------------------------------------
# Who may book from the app
# --------------------------------------------------------------------------


def test_app_booking_pauses_when_reception_goes_offline(db, hospital, doctor_day, patient):
    hospital.reception_online = False
    db.flush()

    with pytest.raises(DomainError) as exc:
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert exc.value.code == "RECEPTION_OFFLINE"


def test_counter_keeps_issuing_while_reception_is_offline(db, hospital, doctor_day):
    """The counter is the hospital's own desk; it never depends on app state."""
    hospital.reception_online = False
    db.flush()

    token = issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name="Walk-in")
    assert token.number == 1


def test_unapproved_hospital_rejects_app_booking(db, hospital, doctor_day, patient):
    hospital.registration_status = m.REGISTRATION_PENDING
    db.flush()

    with pytest.raises(DomainError) as exc:
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert exc.value.code == "HOSPITAL_NOT_APPROVED"


def test_unverified_patient_cannot_book_from_the_app(db, doctor_day, make_patient):
    unverified = make_patient("Unverified", verified=False)

    with pytest.raises(DomainError) as exc:
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=unverified)
    assert exc.value.code == "PATIENT_NOT_VERIFIED"


def test_unavailable_doctor_rejects_both_channels(db, doctor_day, patient):
    doctor_day.doctor_available = False
    doctor_day.availability_note = "On leave"
    db.flush()

    for channel in (m.CHANNEL_APP, m.CHANNEL_COUNTER):
        with pytest.raises(DomainError) as exc:
            issue_token(db, doctor_day, channel, patient=patient, walk_in_name="W")
        assert exc.value.code == "DOCTOR_UNAVAILABLE"


# --------------------------------------------------------------------------
# One active token per verified patient
# --------------------------------------------------------------------------


def test_patient_holds_only_one_active_token(db, doctor_day, patient):
    first = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)

    with pytest.raises(DomainError) as exc:
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert exc.value.code == "ACTIVE_TOKEN_EXISTS"
    assert exc.value.extra["active_token_number"] == first.number


def test_one_active_token_spans_hospitals(db, doctor_day, hospital, patient, today):
    """The limit is one token in the whole system, not one per hospital."""
    from app.core.tokens import get_or_create_doctor_day

    other_hospital = m.Hospital(
        name="District Headquarters Hospital, Vellore",
        kind="GOVERNMENT",
        latitude=12.9165,
        longitude=79.1325,
        registration_status=m.REGISTRATION_APPROVED,
        reception_online=True,
    )
    db.add(other_hospital)
    db.flush()
    dept = m.Department(hospital_id=other_hospital.id, code="ENT", name="ENT")
    db.add(dept)
    db.flush()
    doc = m.Doctor(department_id=dept.id, name="C. Kumar", minutes_per_patient=7)
    db.add(doc)
    db.flush()
    other_day = get_or_create_doctor_day(db, doc, today)

    issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)

    with pytest.raises(DomainError) as exc:
        issue_token(db, other_day, m.CHANNEL_APP, patient=patient)
    assert exc.value.code == "ACTIVE_TOKEN_EXISTS"


def test_cancelling_frees_the_patient_to_book_again(db, doctor_day, patient):
    first = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    cancel_token(db, first, reason=m.REASON_PATIENT_ADVANCE)

    second = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert second.number == 2
    assert first.status == m.TOKEN_CANCELLED


# --------------------------------------------------------------------------
# Serving the queue
# --------------------------------------------------------------------------


def test_queue_is_served_in_number_order(db, doctor_day, make_patient):
    for _ in range(3):
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())

    served_numbers = []
    for _ in range(3):
        called = call_next(db, doctor_day)
        served_numbers.append(called.number)
        mark_served(db, doctor_day)

    assert served_numbers == [1, 2, 3]
    assert doctor_day.served_count == 3
    assert call_next(db, doctor_day) is None


def test_cannot_call_next_while_a_patient_is_with_the_doctor(db, doctor_day, make_patient):
    issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())
    issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())

    call_next(db, doctor_day)
    with pytest.raises(DomainError) as exc:
        call_next(db, doctor_day)
    assert exc.value.code == "PATIENT_IN_PROGRESS"


def test_tokens_ahead_counts_only_open_tokens(db, doctor_day, make_patient):
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(4)]

    assert tokens_ahead(db, tokens[3]) == 3
    cancel_token(db, tokens[0], reason=m.REASON_PATIENT_ADVANCE)
    assert tokens_ahead(db, tokens[3]) == 2


# --------------------------------------------------------------------------
# Absent patient: held for three more, then moved to the end
# --------------------------------------------------------------------------


def test_absent_patient_is_held_for_three_more_patients_then_moved_to_the_end(
    db, doctor_day, make_patient
):
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(6)]
    absentee = tokens[0]

    call_next(db, doctor_day)
    mark_absent(db, doctor_day)
    assert absentee.status == m.TOKEN_HELD
    assert absentee.hold_release_at_served == ABSENT_HOLD_PATIENTS

    # Three more patients are seen while the hold runs.
    for expected in (2, 3, 4):
        called = call_next(db, doctor_day)
        assert called.number == expected, "the held patient must not be called during the hold"
        assert absentee.status == m.TOKEN_HELD
        mark_served(db, doctor_day)

    # The third completion releases the hold and sends them to the back.
    assert absentee.status == m.TOKEN_WAITING
    assert absentee.times_requeued == 1

    remaining = [t.number for t in open_tokens(db, doctor_day)]
    assert remaining == [5, 6, 1], "token 1 keeps its number but is now last"

    assert call_next(db, doctor_day).number == 5
    mark_served(db, doctor_day)
    assert call_next(db, doctor_day).number == 6
    mark_served(db, doctor_day)
    assert call_next(db, doctor_day).number == 1


def test_token_number_never_changes_when_moved_to_the_end(db, doctor_day, make_patient):
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(5)]
    absentee = tokens[0]
    original_number = absentee.number
    original_qr = absentee.qr_code

    call_next(db, doctor_day)
    mark_absent(db, doctor_day)
    for _ in range(3):
        call_next(db, doctor_day)
        mark_served(db, doctor_day)

    assert absentee.number == original_number
    assert absentee.qr_code == original_qr, "the patient's QR code must stay valid"
    assert absentee.serve_order > tokens[4].serve_order


def test_patient_who_arrives_during_the_hold_is_called_next(db, doctor_day, make_patient):
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(5)]
    absentee = tokens[0]

    call_next(db, doctor_day)
    mark_absent(db, doctor_day)
    assert absentee.status == m.TOKEN_HELD

    # Patient turns up and scans their QR code before the hold runs out.
    check_in(db, absentee.qr_code)
    assert absentee.status == m.TOKEN_WAITING
    assert absentee.hold_release_at_served is None

    # They keep their original place, so they are called before token 2.
    assert call_next(db, doctor_day).number == 1
    assert absentee.times_requeued == 0


def test_second_absence_after_requeue_closes_the_token_as_missed(db, doctor_day, make_patient):
    """Documented choice: the abstract does not cover a second absence, and
    cycling a patient forever is not the intent, so it becomes a no-show."""
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(4)]
    absentee = tokens[0]

    call_next(db, doctor_day)
    mark_absent(db, doctor_day)
    for _ in range(3):
        call_next(db, doctor_day)
        mark_served(db, doctor_day)
    assert absentee.times_requeued == 1

    called = call_next(db, doctor_day)
    assert called.number == 1
    mark_absent(db, doctor_day)
    assert absentee.status == m.TOKEN_MISSED
    assert absentee.closure_reason == m.REASON_PATIENT_NO_SHOW


def test_hold_survives_an_empty_queue(db, doctor_day, make_patient):
    """A held patient with nobody behind them is still released eventually."""
    held_token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())
    call_next(db, doctor_day)
    mark_absent(db, doctor_day)

    # Nobody else to serve, so the hold never expires on its own.
    assert call_next(db, doctor_day) is None
    assert held_token.status == m.TOKEN_HELD

    # Closing the clinic records the no-show.
    result = close_day(db, doctor_day)
    assert held_token in result["missed"]
    assert held_token.status == m.TOKEN_MISSED


def test_advance_closes_the_current_patient_and_calls_the_next(db, doctor_day, make_patient):
    for _ in range(3):
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())

    call_next(db, doctor_day)
    result = advance(db, doctor_day, "served")
    assert result["closed"].number == 1
    assert result["called"].number == 2
    assert current_token(db, doctor_day).number == 2


# --------------------------------------------------------------------------
# Check-in
# --------------------------------------------------------------------------


def test_check_in_by_qr_code(db, doctor_day, patient):
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert token.checked_in_at is None

    checked = check_in(db, token.qr_code)
    assert checked.id == token.id
    assert token.checked_in_at is not None


def test_check_in_rejects_an_unknown_qr_code(db):
    with pytest.raises(DomainError) as exc:
        check_in(db, "MQ-not-a-real-code")
    assert exc.value.code == "TOKEN_NOT_FOUND"


def test_check_in_rejects_a_cancelled_token(db, doctor_day, patient):
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    cancel_token(db, token, reason=m.REASON_PATIENT_ADVANCE)

    with pytest.raises(DomainError) as exc:
        check_in(db, token.qr_code)
    assert exc.value.code == "TOKEN_CLOSED"


# --------------------------------------------------------------------------
# Alerts
# --------------------------------------------------------------------------


def test_patient_is_alerted_when_five_tokens_remain_ahead(db, doctor_day, make_patient):
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(9)]
    watched = tokens[8]  # token 9, eight patients ahead

    def alerts_for(token):
        return [
            n
            for n in db.query(m.Notification).all()
            if n.token_id == token.id and n.kind == "QUEUE_NEARLY_UP"
        ]

    assert alerts_for(watched) == []

    # Serve patients until exactly five remain ahead.
    for _ in range(3):
        call_next(db, doctor_day)
        mark_served(db, doctor_day)

    assert tokens_ahead(db, watched) == 5
    assert len(alerts_for(watched)) == 1
    assert "5 patients ahead" in alerts_for(watched)[0].message


def test_the_five_ahead_alert_fires_only_once(db, doctor_day, make_patient):
    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(8)]
    watched = tokens[7]

    for _ in range(4):
        call_next(db, doctor_day)
        mark_served(db, doctor_day)

    alerts = [n for n in db.query(m.Notification).all() if n.token_id == watched.id]
    assert len(alerts) == 1


def test_walk_in_tokens_raise_no_alerts(db, doctor_day):
    """A counter walk-in has no registered patient and no phone to alert."""
    for _ in range(7):
        issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name="Walk-in")

    for _ in range(2):
        call_next(db, doctor_day)
        mark_served(db, doctor_day)

    assert db.query(m.Notification).count() == 0


# --------------------------------------------------------------------------
# Closing the day
# --------------------------------------------------------------------------


def test_close_day_separates_no_shows_from_patients_never_reached(
    db, doctor_day, make_patient
):
    no_show = issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())
    arrived = issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient())
    check_in(db, arrived.qr_code)

    result = close_day(db, doctor_day)

    assert no_show.status == m.TOKEN_MISSED
    assert no_show.closure_reason == m.REASON_PATIENT_NO_SHOW
    assert arrived.status == m.TOKEN_CANCELLED
    assert arrived.closure_reason == m.REASON_SYSTEM_FAULT
    assert [t.id for t in result["missed"]] == [no_show.id]
    assert [t.id for t in result["not_reached"]] == [arrived.id]


def test_doctor_absence_cancels_every_token_without_penalty(db, doctor_day, make_patient):
    from app.core.tokens import cancel_clinic_for_doctor_absence

    tokens = [issue_token(db, doctor_day, m.CHANNEL_APP, patient=make_patient()) for _ in range(3)]

    cancelled = cancel_clinic_for_doctor_absence(db, doctor_day, note="Emergency surgery")

    assert len(cancelled) == 3
    assert all(t.status == m.TOKEN_CANCELLED for t in tokens)
    assert all(t.closure_reason == m.REASON_DOCTOR_ABSENT for t in tokens)
    assert db.query(m.MissedDay).count() == 0
    assert doctor_day.doctor_available is False
