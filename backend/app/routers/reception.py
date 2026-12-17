"""The reception desk console, run on the hospital's own computer."""

from __future__ import annotations

from datetime import date as date_cls

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app import schemas
from app.core import tokens as token_engine
from app.core.auth import current_reception
from app.core.errors import DomainError
from app.db import get_db
from app.serializers import doctor_queue_dict, hospital_dict, token_dict

router = APIRouter(prefix="/api/reception", tags=["reception"])


def _doctor_of_hospital(db: Session, hospital: m.Hospital, doctor_id: int) -> m.Doctor:
    doctor = db.get(m.Doctor, doctor_id)
    if doctor is None or doctor.department.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Doctor not found at this hospital.")
    return doctor


@router.get("/dashboard")
def dashboard(
    hospital: m.Hospital = Depends(current_reception), db: Session = Depends(get_db)
) -> dict:
    """Everything the desk needs: departments, doctors and every live queue."""
    day = date_cls.today()
    departments = []
    for department in hospital.departments:
        departments.append(
            {
                "id": department.id,
                "code": department.code,
                "name": department.name,
                "floor": department.floor,
                "doctors": [doctor_queue_dict(db, doc, day) for doc in department.doctors],
            }
        )
    db.commit()  # get_or_create_doctor_day may have created today's rows

    return {
        "hospital": hospital_dict(hospital),
        "day": day.isoformat(),
        "availability_updated_today": hospital.availability_updated_on == day,
        "departments": departments,
    }


@router.post("/presence")
def set_presence(
    body: schemas.ReceptionPresence,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Go online or offline. App booking pauses while the desk is offline."""
    hospital.reception_online = body.online
    hospital.reception_last_seen = m.utcnow()
    db.commit()
    return {
        "reception_online": hospital.reception_online,
        "app_booking_open": hospital.is_bookable,
        "message": (
            "Reception is online. App booking is open."
            if body.online
            else "Reception is offline. App booking is paused; the counter still issues tokens."
        ),
    }


@router.post("/heartbeat")
def heartbeat(
    hospital: m.Hospital = Depends(current_reception), db: Session = Depends(get_db)
) -> dict:
    """The console calls this periodically so the desk shows as live."""
    hospital.reception_last_seen = m.utcnow()
    db.commit()
    return {"ok": True, "reception_online": hospital.reception_online}


@router.post("/availability/daily")
def daily_availability(
    body: schemas.DailyAvailabilityUpdate,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """The 6 a.m. daily availability update.

    The abstract says hospitals update availability at 6 a.m. daily. This is
    the endpoint that does it; the console prompts for it on the first sign-in
    of the day and the dashboard shows whether it has been done.
    """
    day = date_cls.today()
    hospital_doctor_ids = {
        doc.id for dept in hospital.departments for doc in dept.doctors
    }

    unknown = (
        set(body.available_doctor_ids) | set(body.unavailable_doctor_ids)
    ) - hospital_doctor_ids
    if unknown:
        raise HTTPException(
            status_code=400, detail=f"Doctors {sorted(unknown)} are not at this hospital."
        )

    updated = 0
    for doctor_id in body.available_doctor_ids:
        doctor = db.get(m.Doctor, doctor_id)
        doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)
        doctor_day.doctor_available = True
        doctor_day.availability_note = ""
        updated += 1

    for doctor_id in body.unavailable_doctor_ids:
        doctor = db.get(m.Doctor, doctor_id)
        doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)
        # Anyone already holding a token for an absent doctor is cancelled
        # without penalty, as the fair-use rules require.
        token_engine.cancel_clinic_for_doctor_absence(
            db, doctor_day, note=body.note or "Not available today"
        )
        updated += 1

    hospital.availability_updated_on = day
    db.commit()
    return {
        "day": day.isoformat(),
        "doctors_updated": updated,
        "availability_updated_today": True,
    }


@router.post("/availability/doctor")
def set_doctor_availability(
    body: schemas.DoctorAvailabilityUpdate,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Change one doctor's status mid-day, e.g. called into surgery."""
    doctor = _doctor_of_hospital(db, hospital, body.doctor_id)
    day = date_cls.today()
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)

    if body.available:
        doctor_day.doctor_available = True
        doctor_day.availability_note = ""
        cancelled = 0
    else:
        cancelled = len(
            token_engine.cancel_clinic_for_doctor_absence(
                db, doctor_day, note=body.note or "Not available"
            )
        )
    db.commit()

    return {
        "doctor": doctor_queue_dict(db, doctor, day),
        "tokens_cancelled_without_penalty": cancelled,
    }


@router.post("/tokens/counter")
def issue_counter_token(
    body: schemas.CounterBookingRequest,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Issue a walk-in token at the counter.

    Draws from the same sequence as the app, so numbers interleave in real
    issue order.
    """
    doctor = _doctor_of_hospital(db, hospital, body.doctor_id)
    day = date_cls.today()
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)

    patient = None
    if body.patient_phone:
        patient = db.scalar(
            select(m.Patient).where(m.Patient.phone == body.patient_phone.strip())
        )
        if patient is None:
            raise HTTPException(
                status_code=404, detail="No app account for that phone number."
            )

    try:
        token = token_engine.issue_token(
            db,
            doctor_day,
            m.CHANNEL_COUNTER,
            patient=patient,
            walk_in_name=body.walk_in_name.strip(),
        )
    except DomainError:
        db.rollback()
        raise
    db.commit()

    return {
        "token": token_dict(db, token, include_qr=True),
        "message": f"Counter token {token.number} issued.",
    }


@router.post("/queue/call-next")
def call_next_patient(
    body: schemas.AdvanceRequest,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Call the next patient without closing anybody first."""
    doctor = _doctor_of_hospital(db, hospital, body.doctor_id)
    day = date_cls.today()
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)

    try:
        called = token_engine.call_next(db, doctor_day)
    except DomainError:
        db.rollback()
        raise
    db.commit()

    return {
        "called": token_dict(db, called) if called else None,
        "doctor": doctor_queue_dict(db, doctor, day),
        "message": (
            f"Token {called.number} called." if called else "Nobody is waiting."
        ),
    }


@router.post("/queue/advance")
def advance_queue(
    body: schemas.AdvanceRequest,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Close the current patient as served or absent, then call the next.

    An absent patient is held for three more patients and then moved to the
    end of the queue, keeping their token number.
    """
    doctor = _doctor_of_hospital(db, hospital, body.doctor_id)
    day = date_cls.today()
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)

    try:
        result = token_engine.advance(db, doctor_day, body.outcome)
    except DomainError:
        db.rollback()
        raise
    db.commit()

    closed = result["closed"]
    called = result["called"]
    if body.outcome == "absent":
        if closed.status == m.TOKEN_HELD:
            note = (
                f"Token {closed.number} was absent and is held for "
                f"{token_engine.ABSENT_HOLD_PATIENTS} more patients."
            )
        else:
            note = f"Token {closed.number} was absent again and is closed as a no-show."
    else:
        note = f"Token {closed.number} served."

    return {
        "closed": token_dict(db, closed),
        "called": token_dict(db, called) if called else None,
        "doctor": doctor_queue_dict(db, doctor, day),
        "message": note,
    }


@router.post("/queue/close-day")
def close_day(
    body: schemas.AdvanceRequest,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """End a doctor's clinic for the day."""
    doctor = _doctor_of_hospital(db, hospital, body.doctor_id)
    day = date_cls.today()
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)

    result = token_engine.close_day(db, doctor_day)
    db.commit()

    return {
        "no_shows": len(result["missed"]),
        "checked_in_but_not_reached": len(result["not_reached"]),
        "doctor": doctor_queue_dict(db, doctor, day),
        "message": (
            f"{len(result['missed'])} patients did not turn up. "
            f"{len(result['not_reached'])} had checked in and were not reached; "
            "they carry no penalty."
        ),
    }


@router.post("/crowd")
def update_crowd_count(
    body: schemas.CrowdCountUpdate,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Store a head count from the reception camera.

    Only an integer is accepted. No image or video is sent to or stored by the
    server; see app/core/crowd.py for the camera side.
    """
    hospital.crowd_count = body.count
    hospital.crowd_updated_at = m.utcnow()
    db.commit()
    return {
        "crowd_count": hospital.crowd_count,
        "crowd_updated_at": hospital.crowd_updated_at.isoformat(),
        "stores_video": False,
    }


# --------------------------------------------------------------------------
# Checking patients in at the desk
# --------------------------------------------------------------------------


@router.post("/check-in")
def reception_check_in(
    body: schemas.ReceptionCheckIn,
    hospital: m.Hospital = Depends(current_reception),
    db: Session = Depends(get_db),
) -> dict:
    """Check a patient in from the desk: camera scan, USB scanner or typed number.

    Stricter than the open patient check-in. The token must be for this
    hospital and for today, so a code from another hospital, or yesterday's,
    is caught at the desk instead of slipping into the wrong queue. The reply
    says who has arrived and where to send them.
    """
    today = date_cls.today()

    if body.qr_code:
        token = db.scalar(select(m.Token).where(m.Token.qr_code == body.qr_code.strip()))
    elif body.doctor_id and body.number:
        doctor = _doctor_of_hospital(db, hospital, body.doctor_id)
        token = db.scalar(
            select(m.Token)
            .join(m.DoctorDay)
            .where(
                m.DoctorDay.doctor_id == doctor.id,
                m.DoctorDay.day == today,
                m.Token.number == body.number,
            )
        )
    else:
        raise DomainError(
            "CHECK_IN_NEEDS_CODE",
            "Scan the QR code, or choose the doctor and type the token number.",
            status=422,
        )

    if token is None:
        raise DomainError("TOKEN_NOT_FOUND", "No token matches that code.", status=404)

    doctor_day = token.doctor_day
    token_hospital = doctor_day.doctor.department.hospital
    if token_hospital.id != hospital.id:
        raise DomainError(
            "WRONG_HOSPITAL",
            f"Token {token.number} is for {token_hospital.name}, not this hospital.",
            status=409,
        )
    if doctor_day.day != today:
        raise DomainError(
            "TOKEN_NOT_TODAY",
            f"Token {token.number} was for {doctor_day.day.isoformat()}, not today.",
            status=409,
        )
    if token.status == m.TOKEN_SERVED:
        raise DomainError(
            "ALREADY_SEEN",
            f"Token {token.number} has already been seen by the doctor.",
            status=409,
        )

    already = token.checked_in_at is not None
    was_held = token.status == m.TOKEN_HELD
    try:
        token = token_engine.check_in(db, token.qr_code)
    except DomainError:
        db.rollback()
        raise
    db.commit()

    patient_name = (token.patient.name if token.patient else None) or token.walk_in_name or "Walk-in"
    payload = token_dict(db, token)
    if was_held:
        message = f"{patient_name} is back. Token {token.number} rejoins the queue at its place."
    elif already:
        message = f"Token {token.number} was already checked in."
    else:
        message = f"Welcome, {patient_name}. Token {token.number} is checked in."
    return {
        "token": payload,
        "patient_name": patient_name,
        "already_checked_in": already,
        "was_held": was_held,
        "message": message,
    }
