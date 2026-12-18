"""Hospital search and detail."""

from __future__ import annotations

import re
from datetime import date as date_cls

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app import models as m
from app.core import ranking
from app.core import tokens as token_engine
from app.db import get_db
from app.serializers import hospital_dict

router = APIRouter(prefix="/api/hospitals", tags=["hospitals"])


@router.get("/search")
def search(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    department: str | None = Query(default=None, description="Department code"),
    max_distance_km: float | None = Query(default=None, gt=0, le=500),
    kind: str | None = Query(default=None, pattern="^(GOVERNMENT|PRIVATE)$"),
    limit: int = Query(default=ranking.DEFAULT_RESULT_COUNT, ge=1, le=20),
    db: Session = Depends(get_db),
) -> dict:
    """Nearby hospitals with a suitable doctor available, best first.

    Ranked by travel time plus waiting time, as the abstract specifies.
    """
    day = date_cls.today()
    results = ranking.search_hospitals(
        db,
        latitude=latitude,
        longitude=longitude,
        day=day,
        department_code=department,
        max_distance_km=max_distance_km,
        kind=kind,
        limit=limit,
    )
    return {
        "day": day.isoformat(),
        "count": len(results),
        "results": results,
        "ranked_by": "travel_minutes + wait_minutes",
        "filters": {
            "department": department,
            "max_distance_km": max_distance_km,
            "kind": kind,
            "limit": limit,
        },
        "assumptions": {
            "average_speed_kmph": ranking.AVERAGE_SPEED_KMPH,
            "road_detour_factor": ranking.ROAD_DETOUR_FACTOR,
            "note": (
                "Travel time is estimated from straight-line distance, not a routing "
                "service, so the prototype works without a network."
            ),
        },
    }


@router.get("/departments")
def department_list(db: Session = Depends(get_db)) -> dict:
    """Departments that actually exist in the seeded data, for the filter UI."""
    rows = db.execute(
        select(m.Department.code, m.Department.name)
        .join(m.Hospital)
        .where(m.Hospital.registration_status == m.REGISTRATION_APPROVED)
        .distinct()
        .order_by(m.Department.name)
    ).all()
    return {"departments": [{"code": code, "name": name} for code, name in rows]}


def _normalise(text: str) -> str:
    """Lower case, "K.K. Nagar" -> "kk nagar", underscores and punctuation -> spaces."""
    text = text.lower().replace(".", "")
    return re.sub(r"[^\w]+|_", " ", text).strip()


# Everyday words a patient types for a department, so "eye" finds
# Ophthalmology and "heart" finds Cardiology.
EVERYDAY_WORDS: dict[str, str] = {
    "CARDIOLOGY": "heart cardiac bp blood pressure",
    "DENTAL": "teeth tooth dentist dental gum",
    "DERMATOLOGY": "skin rash itching hair skin doctor",
    "ENT": "ear nose throat hearing",
    "GASTROENTEROLOGY": "stomach gastro digestion liver abdomen",
    "GENERAL_MEDICINE": "fever general physician medicine opd",
    "GENERAL_SURGERY": "surgery surgeon operation",
    "NEUROLOGY": "brain nerve nerves headache fits",
    "OBSTETRICS_GYNAECOLOGY": "women pregnancy pregnant maternity gynec gynaec gyno obg",
    "OPHTHALMOLOGY": "eye eyes vision sight",
    "ORTHOPAEDICS": "bone bones fracture joint ortho orthopedic",
    "PAEDIATRICS": "child children kids baby pediatric paediatric",
    "PSYCHIATRY": "mind mental stress depression",
    "PULMONOLOGY": "lungs lung chest breathing asthma tb",
    "UROLOGY": "kidney urine bladder",
}


def _starts_a_word(word: str, words: list[str]) -> bool:
    return any(candidate.startswith(word) for candidate in words)


def _department_text(department: m.Department) -> str:
    return _normalise(f"{department.name} {department.code} {EVERYDAY_WORDS.get(department.code, '')}")


@router.get("/directory")
def directory(
    q: str | None = Query(default=None, max_length=80, description="Name, area or department"),
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
    kind: str | None = Query(default=None, pattern="^(GOVERNMENT|PRIVATE)$"),
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict:
    """Every approved hospital, searchable by name, area or department.

    The symptom search answers "where should I go for this?"; this answers
    "I already know which hospital, or which area" - a patient returning for a
    follow-up, or one who only trusts the hospital near home. Every word of the
    query must match the hospital's name, address, area or one of its
    departments. With a location, nearest first; otherwise best name match.
    """
    day = date_cls.today()
    words = _normalise(q or "").split()
    has_location = latitude is not None and longitude is not None

    stmt = (
        select(m.Hospital)
        .where(m.Hospital.registration_status == m.REGISTRATION_APPROVED)
        .options(selectinload(m.Hospital.departments).selectinload(m.Department.doctors))
    )
    if kind:
        stmt = stmt.where(m.Hospital.kind == kind)

    rows: list[tuple[tuple, dict]] = []
    for hospital in db.scalars(stmt):
        name = _normalise(hospital.name)
        place = _normalise(" ".join(filter(None, [hospital.address, hospital.city, hospital.district])))
        department_text = " ".join(_department_text(d) for d in hospital.departments)
        haystack = f"{name} {place} {department_text}".split()
        # Each typed word must begin a word here: "cardio" finds Cardiology,
        # but "ent" does not find every "Government" hospital.
        if not all(_starts_a_word(word, haystack) for word in words):
            continue

        # Which departments matched, so the list can say why it is shown.
        matched_departments = [
            d.name
            for d in hospital.departments
            if words and all(_starts_a_word(w, _department_text(d).split()) for w in words)
        ]

        open_departments = 0
        shortest_wait: int | None = None
        for department in hospital.departments:
            option = ranking._best_doctor_for_department(db, department, day)
            if option is None:
                continue
            open_departments += 1
            if shortest_wait is None or option.wait_minutes < shortest_wait:
                shortest_wait = option.wait_minutes

        item = hospital_dict(hospital)
        item.update(
            departments=[{"code": d.code, "name": d.name} for d in hospital.departments],
            matched_departments=matched_departments,
            doctors_listed=sum(len(d.doctors) for d in hospital.departments),
            departments_open_today=open_departments,
            shortest_wait_minutes=shortest_wait,
            distance_km=None,
            travel_minutes=None,
        )
        if has_location:
            distance = ranking.haversine_km(latitude, longitude, hospital.latitude, hospital.longitude)
            item.update(distance_km=round(distance, 1), travel_minutes=ranking.travel_minutes(distance))

        joined = " ".join(words)
        name_rank = 0 if not words or name.startswith(joined) else 1 if joined in name else 2
        rows.append(((name_rank, item["distance_km"] or 0, hospital.name), item))

    rows.sort(key=lambda row: row[0] if not has_location else (row[0][1], row[0][0], row[0][2]))
    results = [item for _, item in rows[:limit]]
    return {
        "day": day.isoformat(),
        "query": q or "",
        "count": len(results),
        "sorted_by": "distance" if has_location else "name match",
        "results": results,
    }


@router.get("/{hospital_id}")
def hospital_detail(hospital_id: int, db: Session = Depends(get_db)) -> dict:
    hospital = db.get(m.Hospital, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=404, detail="Hospital not found.")

    day = date_cls.today()
    payload = hospital_dict(hospital, with_departments=True)

    # Attach today's live queue state to every doctor.
    for department in payload["departments"]:
        for doctor_payload in department["doctors"]:
            doctor = db.get(m.Doctor, doctor_payload["id"])
            doctor_day = db.scalar(
                select(m.DoctorDay).where(
                    m.DoctorDay.doctor_id == doctor.id, m.DoctorDay.day == day
                )
            )
            if doctor_day is None:
                doctor_payload.update(
                    available_today=True,
                    people_waiting=0,
                    current_token_number=0,
                    next_token_number=1,
                    tokens_left=doctor.daily_token_limit,
                    estimated_wait_minutes=0,
                    availability_note=None,
                )
                continue
            waiting = len(token_engine.open_tokens(db, doctor_day))
            doctor_payload.update(
                available_today=doctor_day.doctor_available,
                availability_note=doctor_day.availability_note or None,
                people_waiting=waiting,
                current_token_number=doctor_day.current_token_number,
                next_token_number=doctor_day.last_issued_number + 1,
                tokens_left=max(0, doctor.daily_token_limit - doctor_day.last_issued_number),
                estimated_wait_minutes=waiting * doctor.minutes_per_patient,
            )

    payload["day"] = day.isoformat()
    return payload
