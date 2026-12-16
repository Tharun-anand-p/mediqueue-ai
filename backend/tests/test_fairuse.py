"""Tests for the fair-use rules: missed days, suspension window, no-penalty cases."""

from __future__ import annotations

from datetime import date, timedelta

import pytest

from app import models as m
from app.core import fairuse
from app.core.errors import DomainError
from app.core.tokens import (
    call_next,
    cancel_clinic_for_doctor_absence,
    cancel_token,
    check_in,
    close_day,
    get_or_create_doctor_day,
    issue_token,
    mark_absent,
    mark_served,
)


# --------------------------------------------------------------------------
# Calendar helper
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("start", "months", "expected"),
    [
        (date(2026, 1, 10), 1, date(2026, 2, 10)),
        (date(2026, 1, 31), 1, date(2026, 2, 28)),      # clamps to end of February
        (date(2028, 1, 31), 1, date(2028, 2, 29)),      # leap year
        (date(2026, 12, 15), 1, date(2027, 1, 15)),     # crosses the year
        (date(2026, 3, 15), -3, date(2025, 12, 15)),    # window start, back a quarter
        (date(2026, 5, 31), -3, date(2026, 2, 28)),
    ],
)
def test_add_months_clamps_the_day_of_month(start, months, expected):
    assert fairuse.add_months(start, months) == expected


# --------------------------------------------------------------------------
# Helpers for these tests
# --------------------------------------------------------------------------


def _miss_a_day(db, doctor, patient, day, channel=m.CHANNEL_APP):
    """Book a token on ``day``, never check in, and close the clinic."""
    doctor_day = get_or_create_doctor_day(db, doctor, day)
    issue_token(db, doctor_day, channel, patient=patient)
    return close_day(db, doctor_day)


# --------------------------------------------------------------------------
# Counting missed days
# --------------------------------------------------------------------------


def test_one_missed_day_is_recorded_against_the_patient(db, doctor, patient, today):
    _miss_a_day(db, doctor, patient, today)

    rows = db.query(m.MissedDay).all()
    assert len(rows) == 1
    assert rows[0].patient_id == patient.id
    assert rows[0].day == today
    assert patient.app_booking_suspended_until is None


def test_two_missed_days_do_not_suspend(db, doctor, patient, today):
    _miss_a_day(db, doctor, patient, today - timedelta(days=40))
    _miss_a_day(db, doctor, patient, today - timedelta(days=20))

    assert db.query(m.MissedDay).count() == 2
    assert patient.app_booking_suspended_until is None
    assert fairuse.active_suspension(patient, today) is None


def test_three_missed_days_in_three_months_suspend_app_booking_for_one_month(
    db, doctor, patient, today
):
    _miss_a_day(db, doctor, patient, date(2026, 10, 20))
    _miss_a_day(db, doctor, patient, date(2026, 11, 14))
    assert patient.app_booking_suspended_until is None

    _miss_a_day(db, doctor, patient, date(2026, 12, 15))

    assert patient.app_booking_suspended_until == date(2027, 1, 15)
    assert fairuse.active_suspension(patient, date(2026, 12, 20)) == date(2027, 1, 15)


def test_missed_days_older_than_the_window_do_not_count(db, doctor, patient):
    """Three misses, but the first is more than three months before the third."""
    _miss_a_day(db, doctor, patient, date(2026, 5, 1))     # outside the window
    _miss_a_day(db, doctor, patient, date(2026, 11, 10))
    _miss_a_day(db, doctor, patient, date(2026, 12, 15))

    assert db.query(m.MissedDay).count() == 3
    assert patient.app_booking_suspended_until is None, (
        "only two misses fall inside the rolling three months"
    )


def test_suspension_ends_after_one_month(db, doctor, patient):
    for day in (date(2026, 10, 20), date(2026, 11, 14), date(2026, 12, 15)):
        _miss_a_day(db, doctor, patient, day)

    until = patient.app_booking_suspended_until
    assert until == date(2027, 1, 15)

    assert fairuse.active_suspension(patient, date(2027, 1, 14)) == until
    assert fairuse.active_suspension(patient, date(2027, 1, 15)) is None, (
        "the suspension_until date is the first day booking works again"
    )
    assert fairuse.active_suspension(patient, date(2027, 2, 1)) is None


def test_the_same_three_missed_days_cannot_suspend_twice(db, doctor, patient):
    for day in (date(2026, 10, 20), date(2026, 11, 14), date(2026, 12, 15)):
        _miss_a_day(db, doctor, patient, day)
    first_until = patient.app_booking_suspended_until

    # Re-running the rule finds nothing uncounted left.
    fairuse.apply_suspension_if_due(db, patient, as_of=date(2026, 12, 16))
    assert patient.app_booking_suspended_until == first_until

    counted = db.query(m.MissedDay).filter(m.MissedDay.counted_for_suspension.is_(True)).count()
    assert counted == 3


def test_a_fourth_miss_does_not_extend_the_ban_on_its_own(db, doctor, patient):
    for day in (date(2026, 10, 20), date(2026, 11, 14), date(2026, 12, 15)):
        _miss_a_day(db, doctor, patient, day)
    first_until = patient.app_booking_suspended_until

    # A suspended patient can only use the counter, and missing one of those
    # is still recorded, but three fresh misses are needed for a new ban.
    _miss_a_day(db, doctor, patient, date(2026, 12, 16), channel=m.CHANNEL_COUNTER)
    assert db.query(m.MissedDay).count() == 4
    assert patient.app_booking_suspended_until == first_until


def test_one_missed_day_per_patient_per_date(db, doctor, patient, today):
    """Two tokens on the same day cannot cost the patient two missed days."""
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    first = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    cancel_token(db, first, reason=m.REASON_PATIENT_NO_SHOW)
    second = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    cancel_token(db, second, reason=m.REASON_PATIENT_NO_SHOW)

    assert db.query(m.MissedDay).count() == 1


# --------------------------------------------------------------------------
# What a suspension actually blocks
# --------------------------------------------------------------------------


def test_suspension_blocks_app_booking(db, doctor, patient, today):
    patient.app_booking_suspended_until = today + timedelta(days=20)
    db.flush()

    doctor_day = get_or_create_doctor_day(db, doctor, today)
    with pytest.raises(DomainError) as exc:
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    assert exc.value.code == "APP_BOOKING_SUSPENDED"
    assert exc.value.extra["suspended_until"] == (today + timedelta(days=20)).isoformat()


def test_counter_booking_stays_open_during_a_suspension(db, doctor, patient, today):
    """The abstract is explicit: counter booking stays open."""
    patient.app_booking_suspended_until = today + timedelta(days=20)
    db.flush()

    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_COUNTER, patient=patient)

    assert token.number == 1
    assert token.channel == m.CHANNEL_COUNTER
    assert token.status == m.TOKEN_WAITING


def test_suspended_patient_can_book_again_once_the_month_is_up(db, doctor, patient):
    patient.app_booking_suspended_until = date(2027, 1, 15)
    db.flush()

    reopened_day = get_or_create_doctor_day(db, doctor, date(2027, 1, 15))
    token = issue_token(db, reopened_day, m.CHANNEL_APP, patient=patient)
    assert token.number == 1


# --------------------------------------------------------------------------
# No-penalty cases
# --------------------------------------------------------------------------


def test_advance_cancellation_carries_no_penalty(db, doctor, patient, today):
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)

    cancel_token(db, token, reason=m.REASON_PATIENT_ADVANCE)

    assert token.status == m.TOKEN_CANCELLED
    assert db.query(m.MissedDay).count() == 0


def test_three_advance_cancellations_never_suspend(db, doctor, patient):
    for day in (date(2026, 10, 20), date(2026, 11, 14), date(2026, 12, 15)):
        doctor_day = get_or_create_doctor_day(db, doctor, day)
        token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
        cancel_token(db, token, reason=m.REASON_PATIENT_ADVANCE)

    assert db.query(m.MissedDay).count() == 0
    assert patient.app_booking_suspended_until is None


def test_doctor_absence_carries_no_penalty(db, doctor, patient, today):
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)

    cancel_clinic_for_doctor_absence(db, doctor_day, note="Called to emergency")

    assert token.closure_reason == m.REASON_DOCTOR_ABSENT
    assert db.query(m.MissedDay).count() == 0


def test_system_fault_carries_no_penalty(db, doctor, patient, today):
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)

    cancel_token(db, token, reason=m.REASON_SYSTEM_FAULT)

    assert db.query(m.MissedDay).count() == 0


def test_patient_who_checked_in_but_was_never_reached_is_not_penalised(
    db, doctor, patient, today
):
    """Turning up and not being seen is the clinic's fault, not the patient's."""
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    check_in(db, token.qr_code)

    close_day(db, doctor_day)

    assert token.closure_reason == m.REASON_SYSTEM_FAULT
    assert db.query(m.MissedDay).count() == 0


def test_a_served_patient_is_never_penalised(db, doctor, patient, today):
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    check_in(db, token.qr_code)
    call_next(db, doctor_day)
    mark_served(db, doctor_day)

    close_day(db, doctor_day)

    assert token.status == m.TOKEN_SERVED
    assert db.query(m.MissedDay).count() == 0


def test_being_absent_twice_records_exactly_one_missed_day(db, doctor, patient, today):
    """Held, moved to the end, absent again: one day missed, not two."""
    doctor_day = get_or_create_doctor_day(db, doctor, today)
    token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    for _ in range(3):
        issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name="Walk-in")

    call_next(db, doctor_day)
    mark_absent(db, doctor_day)
    for _ in range(3):
        call_next(db, doctor_day)
        mark_served(db, doctor_day)

    call_next(db, doctor_day)
    mark_absent(db, doctor_day)

    assert token.status == m.TOKEN_MISSED
    assert db.query(m.MissedDay).count() == 1


# --------------------------------------------------------------------------
# The status the app shows
# --------------------------------------------------------------------------


def test_fair_use_status_reports_the_window_and_the_count(db, doctor, patient):
    _miss_a_day(db, doctor, patient, date(2026, 11, 10))
    _miss_a_day(db, doctor, patient, date(2026, 12, 15))

    status = fairuse.fair_use_status(db, patient, as_of=date(2026, 12, 17))

    assert status["app_booking_allowed"] is True
    assert status["counter_booking_allowed"] is True
    assert status["missed_days_in_window"] == 2
    assert status["missed_days_limit"] == 3
    assert status["window_start"] == "2026-09-17"
    assert status["missed_dates"] == ["2026-11-10", "2026-12-15"]


def test_fair_use_status_reports_a_live_suspension(db, patient, today):
    patient.app_booking_suspended_until = date(2027, 1, 15)
    db.flush()

    status = fairuse.fair_use_status(db, patient, as_of=today)

    assert status["app_booking_allowed"] is False
    assert status["suspended_until"] == "2027-01-15"
    assert status["counter_booking_allowed"] is True, "counter booking is never suspended"
