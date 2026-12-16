"""Sign-in for the three roles. Demo-grade; see app/core/auth.py."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app import schemas
from app.config import get_settings
from app.core import auth
from app.db import get_db
from app.serializers import patient_dict

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/patient/request-otp")
def request_otp(body: schemas.OtpRequest, db: Session = Depends(get_db)) -> dict:
    """Start phone verification.

    There is no SMS gateway in the prototype, so the OTP is returned in the
    response and the field name says so. A pilot replaces this one function.
    """
    phone = body.phone.strip()
    patient = db.scalar(select(m.Patient).where(m.Patient.phone == phone))
    if patient is None:
        patient = m.Patient(name=(body.name or "").strip() or "New patient", phone=phone)
        db.add(patient)
        db.commit()

    return {
        "phone": phone,
        "otp_sent": True,
        "demo_otp": auth.DEMO_OTP,
        "note": "Prototype only: the OTP is returned here instead of being sent by SMS.",
    }


@router.post("/patient/verify")
def verify_otp(body: schemas.OtpVerify, db: Session = Depends(get_db)) -> dict:
    phone = body.phone.strip()
    patient = db.scalar(select(m.Patient).where(m.Patient.phone == phone))
    if patient is None:
        raise HTTPException(status_code=404, detail="Ask for an OTP first.")
    if body.otp.strip() != auth.DEMO_OTP:
        raise HTTPException(status_code=401, detail="That OTP is not correct.")

    if body.name and patient.name in ("", "New patient"):
        patient.name = body.name.strip()
    patient.verified = True
    db.commit()

    return {
        "token": auth.make_token("patient", patient.id),
        "patient": patient_dict(db, patient),
    }


@router.post("/reception/login")
def reception_login(body: schemas.ReceptionLogin, db: Session = Depends(get_db)) -> dict:
    hospital = db.get(m.Hospital, body.hospital_id)
    if hospital is None:
        raise HTTPException(status_code=404, detail="Hospital not found.")
    if hospital.registration_status != m.REGISTRATION_APPROVED:
        raise HTTPException(
            status_code=403,
            detail="This hospital's registration has not been approved by the platform host.",
        )
    if body.pin.strip() != hospital.reception_pin:
        raise HTTPException(status_code=401, detail="That reception PIN is not correct.")

    return {
        "token": auth.make_token("reception", hospital.id),
        "hospital": {"id": hospital.id, "name": hospital.name, "kind": hospital.kind},
    }


@router.get("/reception/hospitals")
def reception_hospital_list(db: Session = Depends(get_db)) -> dict:
    """Hospitals a reception desk can sign in to, for the demo's dropdown."""
    hospitals = db.scalars(
        select(m.Hospital)
        .where(m.Hospital.registration_status == m.REGISTRATION_APPROVED)
        .order_by(m.Hospital.name)
    ).all()
    return {
        "hospitals": [
            {
                "id": h.id,
                "name": h.name,
                "kind": h.kind,
                "city": h.city,
                "reception_online": h.reception_online,
            }
            for h in hospitals
        ],
        "demo_pin": "1234",
    }


@router.post("/host/login")
def host_login(body: dict) -> dict:
    """The platform host signs in with the admin token from .env."""
    supplied = str(body.get("token", "")).strip()
    if supplied != get_settings().admin_token:
        raise HTTPException(status_code=401, detail="That host token is not correct.")
    return {"token": auth.make_token("host", 0)}
