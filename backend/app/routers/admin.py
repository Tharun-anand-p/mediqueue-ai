"""The platform host console: approve hospital registrations."""

from __future__ import annotations

from datetime import date as date_cls

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app import schemas
from app.core import triage
from app.db import get_db
from app.core.auth import require_host_admin
from app.serializers import hospital_dict

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/hospitals")
def list_hospitals(
    status_filter: str | None = None,
    _: str = Depends(require_host_admin),
    db: Session = Depends(get_db),
) -> dict:
    stmt = select(m.Hospital).order_by(
        m.Hospital.registration_status, m.Hospital.name
    )
    if status_filter:
        stmt = stmt.where(m.Hospital.registration_status == status_filter.upper())

    hospitals = db.scalars(stmt).all()
    return {
        "hospitals": [hospital_dict(h, with_departments=True) for h in hospitals],
        "counts": {
            status: len(
                [h for h in db.scalars(select(m.Hospital)).all() if h.registration_status == status]
            )
            for status in m.REGISTRATION_STATUSES
        },
    }


@router.get("/registrations/pending")
def pending_registrations(
    _: str = Depends(require_host_admin), db: Session = Depends(get_db)
) -> dict:
    """Registrations waiting for a decision.

    Private hospitals are flagged as needing verification before access, which
    is what the abstract requires.
    """
    hospitals = db.scalars(
        select(m.Hospital)
        .where(m.Hospital.registration_status == m.REGISTRATION_PENDING)
        .order_by(m.Hospital.requested_at)
    ).all()
    return {
        "pending": [
            {
                **hospital_dict(h, with_departments=True),
                "requires_verification": h.kind == "PRIVATE",
                "verification_checklist": (
                    [
                        "Clinical establishment registration number",
                        "Current licence and renewal date",
                        "Listed consultants match the submitted departments",
                        "Physical address verified",
                    ]
                    if h.kind == "PRIVATE"
                    else [
                        "Listed in the state directory of government hospitals",
                        "Facility code matches the district health office record",
                    ]
                ),
            }
            for h in hospitals
        ],
        "count": len(hospitals),
    }


@router.post("/registrations/{hospital_id}/decide")
def decide_registration(
    hospital_id: int,
    body: schemas.RegistrationDecision,
    _: str = Depends(require_host_admin),
    db: Session = Depends(get_db),
) -> dict:
    hospital = db.get(m.Hospital, hospital_id)
    if hospital is None:
        raise HTTPException(status_code=404, detail="Hospital not found.")
    if hospital.registration_status != m.REGISTRATION_PENDING:
        raise HTTPException(
            status_code=409,
            detail=f"This registration is already {hospital.registration_status.lower()}.",
        )

    hospital.registration_status = (
        m.REGISTRATION_APPROVED if body.approve else m.REGISTRATION_REJECTED
    )
    hospital.verification_note = body.note or (
        "Approved by the platform host" if body.approve else "Rejected by the platform host"
    )
    hospital.decided_at = m.utcnow()
    db.commit()

    return {
        "hospital": hospital_dict(hospital),
        "message": (
            f"{hospital.name} approved. Its reception desk can now sign in."
            if body.approve
            else f"{hospital.name} rejected."
        ),
    }


@router.post("/registrations")
def submit_registration(
    body: schemas.HospitalRegistrationRequest, db: Session = Depends(get_db)
) -> dict:
    """A hospital asks to join. Open endpoint: anyone may apply, nobody is
    approved without the host. Private hospitals are verified first."""
    existing = db.scalar(select(m.Hospital).where(m.Hospital.name == body.name.strip()))
    if existing is not None:
        raise HTTPException(
            status_code=409, detail="A hospital with that name has already applied."
        )

    unknown = [c for c in body.department_codes if c not in triage.DEPARTMENTS]
    if unknown:
        raise HTTPException(status_code=400, detail=f"Unknown department codes: {unknown}")

    hospital = m.Hospital(
        name=body.name.strip(),
        kind=body.kind,
        address=body.address,
        city=body.city,
        district=body.district,
        phone=body.phone,
        latitude=body.latitude,
        longitude=body.longitude,
        registration_status=m.REGISTRATION_PENDING,
        reception_online=False,
        verification_note=(
            "Awaiting host verification"
            if body.kind == "PRIVATE"
            else "Awaiting host approval"
        ),
    )
    db.add(hospital)
    db.flush()

    for code in body.department_codes:
        db.add(
            m.Department(
                hospital_id=hospital.id, code=code, name=triage.DEPARTMENTS[code].name
            )
        )
    db.commit()

    return {
        "hospital": hospital_dict(hospital, with_departments=True),
        "message": (
            "Registration submitted. A private hospital is verified by the platform host "
            "before it gets access."
            if body.kind == "PRIVATE"
            else "Registration submitted for host approval."
        ),
    }


@router.get("/overview")
def overview(
    _: str = Depends(require_host_admin), db: Session = Depends(get_db)
) -> dict:
    """Platform-wide numbers for the host dashboard."""
    day = date_cls.today()
    hospitals = db.scalars(select(m.Hospital)).all()
    tokens_today = db.scalars(
        select(m.Token).join(m.DoctorDay).where(m.DoctorDay.day == day)
    ).all()

    return {
        "day": day.isoformat(),
        "hospitals_total": len(hospitals),
        "hospitals_approved": sum(
            1 for h in hospitals if h.registration_status == m.REGISTRATION_APPROVED
        ),
        "hospitals_pending": sum(
            1 for h in hospitals if h.registration_status == m.REGISTRATION_PENDING
        ),
        "government": sum(1 for h in hospitals if h.kind == "GOVERNMENT"),
        "private": sum(1 for h in hospitals if h.kind == "PRIVATE"),
        "receptions_online": sum(1 for h in hospitals if h.reception_online),
        "doctors": len(db.scalars(select(m.Doctor)).all()),
        "patients": len(db.scalars(select(m.Patient)).all()),
        "tokens_today": len(tokens_today),
        "tokens_today_app": sum(1 for t in tokens_today if t.channel == m.CHANNEL_APP),
        "tokens_today_counter": sum(
            1 for t in tokens_today if t.channel == m.CHANNEL_COUNTER
        ),
        "served_today": sum(1 for t in tokens_today if t.status == m.TOKEN_SERVED),
        "no_shows_today": sum(1 for t in tokens_today if t.status == m.TOKEN_MISSED),
        "suspended_patients": len(
            [
                p
                for p in db.scalars(select(m.Patient)).all()
                if p.app_booking_suspended_until and p.app_booking_suspended_until > day
            ]
        ),
    }
