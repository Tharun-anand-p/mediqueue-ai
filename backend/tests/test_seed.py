"""The demo rests on the seed, so the seed gets tested like anything else."""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy import select

from app import models as m
from app.core import fairuse, ranking, triage
from app.core.tokens import open_tokens
from app.db import SessionLocal
from app.seed import seed


@pytest.fixture(scope="module")
def seeded():
    """Seed once for the whole module: it builds a few thousand rows."""
    summary = seed(reset=True, today=date(2026, 12, 17))
    db = SessionLocal()
    try:
        yield summary, db
    finally:
        db.close()


def test_seed_builds_a_generous_dataset(seeded):
    summary, _ = seeded
    assert summary["hospitals"] >= 15
    assert summary["departments"] >= 50
    assert summary["doctors"] >= 100
    assert summary["tokens"] >= 500, "queues must look like a real morning"
    assert summary["patients"] >= 5


def test_both_government_and_private_hospitals_exist(seeded):
    _, db = seeded
    hospitals = db.scalars(select(m.Hospital)).all()
    kinds = {h.kind for h in hospitals}
    assert kinds == {"GOVERNMENT", "PRIVATE"}
    assert sum(1 for h in hospitals if h.kind == "GOVERNMENT") >= 10
    assert sum(1 for h in hospitals if h.kind == "PRIVATE") >= 2


def test_some_registrations_are_pending_for_the_host_to_decide(seeded):
    summary, db = seeded
    assert summary["pending_registrations"] >= 2
    pending = db.scalars(
        select(m.Hospital).where(
            m.Hospital.registration_status == m.REGISTRATION_PENDING
        )
    ).all()
    assert any(h.kind == "PRIVATE" for h in pending), (
        "a pending private hospital shows the verification step"
    )


def test_at_least_one_reception_is_offline(seeded):
    """So the 'app booking pauses' rule is visible without staging it."""
    _, db = seeded
    approved = db.scalars(
        select(m.Hospital).where(
            m.Hospital.registration_status == m.REGISTRATION_APPROVED
        )
    ).all()
    assert any(not h.reception_online for h in approved)
    assert any(h.reception_online for h in approved)


def test_a_patient_is_suspended_by_the_rules_not_by_hand(seeded):
    """The suspended patient must have three real missed days behind them."""
    summary, db = seeded
    assert summary["suspended_patients"], "the fair-use demo needs a suspended patient"

    suspended = [
        p
        for p in db.scalars(select(m.Patient)).all()
        if fairuse.active_suspension(p, date(2026, 12, 17))
    ]
    assert suspended
    for patient in suspended:
        missed = db.scalars(
            select(m.MissedDay).where(m.MissedDay.patient_id == patient.id)
        ).all()
        assert len(missed) >= fairuse.MISSED_DAYS_LIMIT


def test_every_department_code_is_in_the_taxonomy(seeded):
    _, db = seeded
    for department in db.scalars(select(m.Department)).all():
        assert department.code in triage.DEPARTMENTS, department.code


def test_doctor_qualifications_match_their_department(seeded):
    """A gastroenterologist must not be running the ENT clinic."""
    _, db = seeded
    from app.seed import QUALIFICATIONS_BY_DEPARTMENT

    for doctor in db.scalars(select(m.Doctor)).all():
        allowed = QUALIFICATIONS_BY_DEPARTMENT.get(doctor.department.code)
        assert allowed is not None, doctor.department.code
        assert doctor.qualification in allowed, (
            f"Dr {doctor.name} in {doctor.department.code} has {doctor.qualification!r}"
        )


def test_token_sequences_are_internally_consistent(seeded):
    """Numbers are unique and never exceed what the day has issued."""
    _, db = seeded
    for doctor_day in db.scalars(select(m.DoctorDay)).all():
        tokens = db.scalars(
            select(m.Token).where(m.Token.doctor_day_id == doctor_day.id)
        ).all()
        numbers = [t.number for t in tokens]
        assert len(numbers) == len(set(numbers)), "duplicate token number"
        if numbers:
            assert max(numbers) <= doctor_day.last_issued_number
            assert sorted(numbers) == list(range(1, len(numbers) + 1)), (
                "the shared sequence must have no gaps"
            )
        assert doctor_day.served_count <= len(tokens)
        assert (
            doctor_day.last_issued_number <= doctor_day.doctor.daily_token_limit
        )


def test_no_patient_holds_two_active_tokens(seeded):
    _, db = seeded
    seen: set[int] = set()
    for token in db.scalars(
        select(m.Token).where(m.Token.status.in_(m.TOKEN_OPEN_STATUSES))
    ).all():
        if token.patient_id is None:
            continue
        assert token.patient_id not in seen, (
            f"patient {token.patient_id} holds more than one active token"
        )
        seen.add(token.patient_id)


def test_search_finds_five_hospitals_from_the_city_centre(seeded):
    """The demo's opening move must work against the seeded data."""
    _, db = seeded
    results = ranking.search_hospitals(
        db,
        latitude=13.0827,
        longitude=80.2707,
        day=date(2026, 12, 17),
        department_code="GENERAL_MEDICINE",
        limit=5,
    )
    assert len(results) == 5
    totals = [r["total_minutes"] for r in results]
    assert totals == sorted(totals), "results must be ranked by travel + wait"
    for row in results:
        assert row["total_minutes"] == row["travel_minutes"] + row["wait_minutes"]
        assert row["hospital"]["name"]
        assert row["doctor"]["name"]
        assert row["tokens_left"] > 0


def test_search_covers_every_department_the_triage_can_return(seeded):
    """Nobody should be routed to a department no seeded hospital offers."""
    _, db = seeded
    offered = {
        d.code
        for d in db.scalars(
            select(m.Department)
            .join(m.Hospital)
            .where(m.Hospital.registration_status == m.REGISTRATION_APPROVED)
        ).all()
    }
    missing = set(triage.DEPARTMENTS) - offered
    assert not missing, f"no approved hospital offers: {sorted(missing)}"


def test_unapproved_hospitals_never_surface_in_search(seeded):
    _, db = seeded
    results = ranking.search_hospitals(
        db, latitude=13.0827, longitude=80.2707, day=date(2026, 12, 17), limit=50
    )
    pending_names = {
        h.name
        for h in db.scalars(
            select(m.Hospital).where(
                m.Hospital.registration_status != m.REGISTRATION_APPROVED
            )
        ).all()
    }
    found = {r["hospital"]["name"] for r in results}
    assert not (found & pending_names)


def test_queues_are_partly_worked_through(seeded):
    """Some doctors have served patients, so the demo is not a blank slate."""
    _, db = seeded
    days = db.scalars(select(m.DoctorDay)).all()
    assert any(d.served_count > 0 for d in days)
    assert any(len(open_tokens(db, d)) > 0 for d in days)


def test_seeding_is_deterministic():
    """A fixed random seed, so the demo looks the same every run."""
    first = seed(reset=True, today=date(2026, 12, 17))
    second = seed(reset=True, today=date(2026, 12, 17))
    for key in ("hospitals", "departments", "doctors", "tokens", "patients"):
        assert first[key] == second[key], f"{key} changed between seed runs"
