"""Test fixtures: an isolated SQLite file per test session, rebuilt per test."""

from __future__ import annotations

import os
import tempfile
from datetime import date, timedelta
from pathlib import Path

import pytest

# Point the app at a scratch database *before* app.db builds its engine.
_TMP_DB = Path(tempfile.gettempdir()) / "mediqueue_test.db"
os.environ["MEDIQUEUE_DB_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"

from app import models as m  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402


@pytest.fixture()
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def today() -> date:
    return date(2026, 12, 17)


@pytest.fixture()
def hospital(db) -> m.Hospital:
    h = m.Hospital(
        name="Government General Hospital, Chennai",
        kind="GOVERNMENT",
        city="Chennai",
        district="Chennai",
        latitude=13.0827,
        longitude=80.2707,
        registration_status=m.REGISTRATION_APPROVED,
        reception_online=True,
    )
    db.add(h)
    db.flush()
    return h


@pytest.fixture()
def doctor(db, hospital) -> m.Doctor:
    dept = m.Department(
        hospital_id=hospital.id, code="GENERAL_MEDICINE", name="General Medicine"
    )
    db.add(dept)
    db.flush()
    doc = m.Doctor(
        department_id=dept.id,
        name="A. Ramesh",
        qualification="MBBS, MD",
        minutes_per_patient=6,
        daily_token_limit=60,
    )
    db.add(doc)
    db.flush()
    return doc


@pytest.fixture()
def doctor_day(db, doctor, today) -> m.DoctorDay:
    from app.core.tokens import get_or_create_doctor_day

    return get_or_create_doctor_day(db, doctor, today)


@pytest.fixture()
def make_patient(db):
    counter = {"n": 0}

    def _make(name: str = "", verified: bool = True) -> m.Patient:
        counter["n"] += 1
        n = counter["n"]
        p = m.Patient(
            name=name or f"Patient {n}",
            phone=f"90000000{n:02d}",
            verified=verified,
        )
        db.add(p)
        db.flush()
        return p

    return _make


@pytest.fixture()
def patient(make_patient) -> m.Patient:
    return make_patient("Meena R.")


@pytest.fixture()
def yesterday(today) -> date:
    return today - timedelta(days=1)
