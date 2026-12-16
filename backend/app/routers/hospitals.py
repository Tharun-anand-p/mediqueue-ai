"""Hospital search and detail."""

from __future__ import annotations

from datetime import date as date_cls

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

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
