"""Shared dict builders, so every router describes a token the same way."""

from __future__ import annotations

from datetime import date as date_cls

from sqlalchemy.orm import Session

from app import models as m
from app.core import fairuse
from app.core import tokens as token_engine


def _iso(value) -> str | None:
    return value.isoformat() if value is not None else None


def patient_dict(db: Session, patient: m.Patient, as_of: date_cls | None = None) -> dict:
    as_of = as_of or date_cls.today()
    return {
        "id": patient.id,
        "name": patient.name,
        "phone": patient.phone,
        "verified": patient.verified,
        "health_id": patient.health_id,
        "preferred_language": patient.preferred_language,
        "home_latitude": patient.home_latitude,
        "home_longitude": patient.home_longitude,
        "fair_use": fairuse.fair_use_status(db, patient, as_of=as_of),
    }


def token_dict(db: Session, token: m.Token, include_qr: bool = False) -> dict:
    doctor_day = token.doctor_day
    doctor = doctor_day.doctor
    department = doctor.department
    hospital = department.hospital

    ahead = token_engine.tokens_ahead(db, token) if token.is_open else 0

    payload = {
        "id": token.id,
        "number": token.number,
        "channel": token.channel,
        "status": token.status,
        "walk_in_name": token.walk_in_name or None,
        "issued_at": _iso(token.issued_at),
        "called_at": _iso(token.called_at),
        "checked_in_at": _iso(token.checked_in_at),
        "finished_at": _iso(token.finished_at),
        "closure_reason": token.closure_reason,
        "times_requeued": token.times_requeued,
        "is_open": token.is_open,
        "tokens_ahead": ahead,
        "estimated_wait_minutes": ahead * doctor.minutes_per_patient,
        "alerted": token.alerted_at is not None,
        "alert_threshold": token_engine.ALERT_TOKENS_AHEAD,
        "held_until_served_count": token.hold_release_at_served,
        "day": doctor_day.day.isoformat(),
        "current_token_number": doctor_day.current_token_number,
        "last_issued_number": doctor_day.last_issued_number,
        "doctor": {
            "id": doctor.id,
            "name": doctor.name,
            "qualification": doctor.qualification,
            "languages": doctor.languages,
            "session_start": doctor.session_start,
            "session_end": doctor.session_end,
            "minutes_per_patient": doctor.minutes_per_patient,
            "available_today": doctor_day.doctor_available,
            "availability_note": doctor_day.availability_note or None,
        },
        "department": {
            "id": department.id,
            "code": department.code,
            "name": department.name,
            "floor": department.floor,
        },
        "hospital": {
            "id": hospital.id,
            "name": hospital.name,
            "kind": hospital.kind,
            "address": hospital.address,
            "city": hospital.city,
            "phone": hospital.phone,
            "latitude": hospital.latitude,
            "longitude": hospital.longitude,
            "reception_online": hospital.reception_online,
            "crowd_count": hospital.crowd_count,
        },
    }
    if include_qr:
        payload["qr_code"] = token.qr_code
    return payload


def doctor_queue_dict(db: Session, doctor: m.Doctor, day: date_cls) -> dict:
    """What the reception console shows for one doctor."""
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)
    queue = token_engine.open_tokens(db, doctor_day)
    current = token_engine.current_token(db, doctor_day)

    return {
        "doctor": {
            "id": doctor.id,
            "name": doctor.name,
            "qualification": doctor.qualification,
            "languages": doctor.languages,
            "session_start": doctor.session_start,
            "session_end": doctor.session_end,
            "minutes_per_patient": doctor.minutes_per_patient,
            "daily_token_limit": doctor.daily_token_limit,
        },
        "department": {
            "id": doctor.department.id,
            "code": doctor.department.code,
            "name": doctor.department.name,
            "floor": doctor.department.floor,
        },
        "day": doctor_day.day.isoformat(),
        "available_today": doctor_day.doctor_available,
        "availability_note": doctor_day.availability_note or None,
        "last_issued_number": doctor_day.last_issued_number,
        "current_token_number": doctor_day.current_token_number,
        "served_count": doctor_day.served_count,
        "people_waiting": len(queue),
        "tokens_left": max(0, doctor.daily_token_limit - doctor_day.last_issued_number),
        "current": (
            {
                "id": current.id,
                "number": current.number,
                "channel": current.channel,
                "patient_name": (
                    current.patient.name if current.patient else current.walk_in_name or "Walk-in"
                ),
                "checked_in": current.checked_in_at is not None,
            }
            if current
            else None
        ),
        "queue": [
            {
                "id": t.id,
                "number": t.number,
                "channel": t.channel,
                "status": t.status,
                "patient_name": (
                    t.patient.name if t.patient else t.walk_in_name or "Walk-in"
                ),
                "checked_in": t.checked_in_at is not None,
                "times_requeued": t.times_requeued,
                "held_until_served_count": t.hold_release_at_served,
            }
            for t in queue
        ],
    }


def hospital_dict(hospital: m.Hospital, with_departments: bool = False) -> dict:
    payload = {
        "id": hospital.id,
        "name": hospital.name,
        "kind": hospital.kind,
        "address": hospital.address,
        "city": hospital.city,
        "district": hospital.district,
        "phone": hospital.phone,
        "latitude": hospital.latitude,
        "longitude": hospital.longitude,
        "registration_status": hospital.registration_status,
        "verification_note": hospital.verification_note,
        "requested_at": _iso(hospital.requested_at),
        "decided_at": _iso(hospital.decided_at),
        "reception_online": hospital.reception_online,
        "reception_last_seen": _iso(hospital.reception_last_seen),
        "availability_updated_on": _iso(hospital.availability_updated_on),
        "crowd_count": hospital.crowd_count,
        "crowd_updated_at": _iso(hospital.crowd_updated_at),
        "app_booking_open": hospital.is_bookable,
    }
    if with_departments:
        payload["departments"] = [
            {
                "id": d.id,
                "code": d.code,
                "name": d.name,
                "floor": d.floor,
                "doctors": [
                    {
                        "id": doc.id,
                        "name": doc.name,
                        "qualification": doc.qualification,
                        "languages": doc.languages,
                        "session_start": doc.session_start,
                        "session_end": doc.session_end,
                        "minutes_per_patient": doc.minutes_per_patient,
                        "daily_token_limit": doc.daily_token_limit,
                    }
                    for doc in d.doctors
                ],
            }
            for d in hospital.departments
        ]
    return payload


def notification_dict(note: m.Notification, stale: bool = False) -> dict:
    """`stale`: the token it is about has closed, so it counts as read."""
    return {
        "id": note.id,
        "kind": note.kind,
        "message": note.message,
        "created_at": _iso(note.created_at),
        "read": note.read_at is not None or stale,
        "stale": stale,
        "token_id": note.token_id,
    }
