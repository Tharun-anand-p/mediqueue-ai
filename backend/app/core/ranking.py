"""Rank nearby hospitals by travel time plus waiting time.

The abstract asks for five nearby hospitals that have a suitable doctor
available, ranked by travel plus waiting time, with filters for distance,
department, and government or private.

Travel time is estimated from straight-line distance, not a routing API: the
prototype runs on simulated data and must work with no network. The constants
below are deliberately visible so a pilot can replace them with real numbers.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date as date_cls

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app import models as m
from app.core import tokens as token_engine

#: Roads are longer than the straight line between two points. 1.35 is a common
#: detour factor for Indian cities.
ROAD_DETOUR_FACTOR = 1.35

#: Average door-to-door speed in km/h, including traffic and parking.
AVERAGE_SPEED_KMPH = 22.0

#: How many hospitals the patient app shows.
DEFAULT_RESULT_COUNT = 5

EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points, in kilometres."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    d_phi = p2 - p1
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def travel_minutes(distance_km: float) -> int:
    """Rough door-to-door travel time for a straight-line distance."""
    road_km = distance_km * ROAD_DETOUR_FACTOR
    return max(1, round(road_km / AVERAGE_SPEED_KMPH * 60))


@dataclass
class DoctorOption:
    doctor: m.Doctor
    doctor_day: m.DoctorDay
    people_waiting: int
    wait_minutes: int
    next_token_number: int
    tokens_left: int


def _best_doctor_for_department(
    db: Session, department: m.Department, day: date_cls
) -> DoctorOption | None:
    """The doctor in this department a new patient would wait least for."""
    best: DoctorOption | None = None

    for doctor in department.doctors:
        doctor_day = db.scalar(
            select(m.DoctorDay).where(
                m.DoctorDay.doctor_id == doctor.id, m.DoctorDay.day == day
            )
        )
        if doctor_day is None:
            # No clinic row yet today: the doctor is listed as working and the
            # queue is empty until the 6 a.m. update says otherwise.
            people_waiting = 0
            next_number = 1
            tokens_left = doctor.daily_token_limit
            available = True
            doctor_day_obj = None
        else:
            if not doctor_day.doctor_available:
                continue
            people_waiting = len(token_engine.open_tokens(db, doctor_day))
            next_number = doctor_day.last_issued_number + 1
            tokens_left = doctor.daily_token_limit - doctor_day.last_issued_number
            available = True
            doctor_day_obj = doctor_day

        if not available or tokens_left <= 0:
            continue

        option = DoctorOption(
            doctor=doctor,
            doctor_day=doctor_day_obj,
            people_waiting=people_waiting,
            wait_minutes=people_waiting * doctor.minutes_per_patient,
            next_token_number=next_number,
            tokens_left=tokens_left,
        )
        if best is None or option.wait_minutes < best.wait_minutes:
            best = option

    return best


def search_hospitals(
    db: Session,
    latitude: float,
    longitude: float,
    day: date_cls,
    department_code: str | None = None,
    max_distance_km: float | None = None,
    kind: str | None = None,
    limit: int = DEFAULT_RESULT_COUNT,
    include_unbookable: bool = True,
) -> list[dict]:
    """Hospitals with a suitable doctor available, ranked by travel + wait.

    ``kind`` filters to ``GOVERNMENT`` or ``PRIVATE``; ``None`` means both.
    ``include_unbookable`` keeps hospitals whose reception is offline in the
    list, flagged, rather than hiding them: the patient can still go to the
    counter, and hiding them would make the app look broken.
    """
    stmt = (
        select(m.Hospital)
        .where(m.Hospital.registration_status == m.REGISTRATION_APPROVED)
        .options(selectinload(m.Hospital.departments).selectinload(m.Department.doctors))
    )
    if kind:
        stmt = stmt.where(m.Hospital.kind == kind.upper())

    results: list[dict] = []

    for hospital in db.scalars(stmt):
        distance = haversine_km(latitude, longitude, hospital.latitude, hospital.longitude)
        if max_distance_km is not None and distance > max_distance_km:
            continue

        departments = hospital.departments
        if department_code:
            departments = [d for d in departments if d.code == department_code]
        if not departments:
            continue

        best_option: DoctorOption | None = None
        best_department: m.Department | None = None
        for department in departments:
            option = _best_doctor_for_department(db, department, day)
            if option is None:
                continue
            if best_option is None or option.wait_minutes < best_option.wait_minutes:
                best_option, best_department = option, department

        if best_option is None or best_department is None:
            # No suitable doctor available: the abstract asks for hospitals
            # *with* a doctor available, so leave it out.
            continue

        travel = travel_minutes(distance)
        bookable = hospital.is_bookable

        if not bookable and not include_unbookable:
            continue

        results.append(
            {
                "hospital": {
                    "id": hospital.id,
                    "name": hospital.name,
                    "kind": hospital.kind,
                    "address": hospital.address,
                    "city": hospital.city,
                    "district": hospital.district,
                    "phone": hospital.phone,
                    "latitude": hospital.latitude,
                    "longitude": hospital.longitude,
                    "reception_online": hospital.reception_online,
                    "crowd_count": hospital.crowd_count,
                    "crowd_updated_at": (
                        hospital.crowd_updated_at.isoformat()
                        if hospital.crowd_updated_at
                        else None
                    ),
                    "availability_updated_on": (
                        hospital.availability_updated_on.isoformat()
                        if hospital.availability_updated_on
                        else None
                    ),
                },
                "department": {
                    "id": best_department.id,
                    "code": best_department.code,
                    "name": best_department.name,
                    "floor": best_department.floor,
                },
                "doctor": {
                    "id": best_option.doctor.id,
                    "name": best_option.doctor.name,
                    "qualification": best_option.doctor.qualification,
                    "languages": best_option.doctor.languages,
                    "session_start": best_option.doctor.session_start,
                    "session_end": best_option.doctor.session_end,
                    "minutes_per_patient": best_option.doctor.minutes_per_patient,
                },
                "distance_km": round(distance, 1),
                "travel_minutes": travel,
                "wait_minutes": best_option.wait_minutes,
                "total_minutes": travel + best_option.wait_minutes,
                "people_waiting": best_option.people_waiting,
                "next_token_number": best_option.next_token_number,
                "tokens_left": best_option.tokens_left,
                "app_booking_open": bookable,
                "booking_blocked_reason": (
                    None
                    if bookable
                    else "Reception is offline, so app booking is paused. "
                    "Tokens are still available at the hospital counter."
                ),
            }
        )

    # Travel plus wait is the ranking key. Distance breaks ties so the order is
    # stable and sensible when two hospitals score the same.
    results.sort(key=lambda r: (r["total_minutes"], r["distance_km"], r["hospital"]["name"]))
    return results[:limit]
