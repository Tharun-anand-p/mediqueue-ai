"""Patient-side booking, check-in and cancellation."""

from __future__ import annotations

from datetime import date as date_cls

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app import schemas
from app.core import tokens as token_engine
from app.core.auth import current_patient
from app.core.errors import DomainError
from app.db import get_db
from app.serializers import notification_dict, patient_dict, token_dict

router = APIRouter(prefix="/api", tags=["tokens"])


@router.get("/me")
def me(
    patient: m.Patient = Depends(current_patient), db: Session = Depends(get_db)
) -> dict:
    active = token_engine.active_token_for_patient(db, patient.id)
    return {
        "patient": patient_dict(db, patient),
        "active_token": token_dict(db, active, include_qr=True) if active else None,
    }


@router.get("/me/tokens")
def my_tokens(
    patient: m.Patient = Depends(current_patient), db: Session = Depends(get_db)
) -> dict:
    rows = db.scalars(
        select(m.Token)
        .where(m.Token.patient_id == patient.id)
        .order_by(m.Token.issued_at.desc())
        .limit(50)
    ).all()
    return {"tokens": [token_dict(db, t, include_qr=t.is_open) for t in rows]}


@router.get("/me/notifications")
def my_notifications(
    patient: m.Patient = Depends(current_patient), db: Session = Depends(get_db)
) -> dict:
    rows = db.scalars(
        select(m.Notification)
        .where(m.Notification.patient_id == patient.id)
        .order_by(m.Notification.created_at.desc())
        .limit(50)
    ).all()
    # An alert about a token that has since closed - "please reach the hospital
    # now" for a token that was cancelled or served - is history, not news.
    # Reporting it as unread would send the patient to the wrong hospital.
    token_ids = {n.token_id for n in rows if n.token_id is not None}
    open_ids = (
        set(
            db.scalars(
                select(m.Token.id).where(
                    m.Token.id.in_(token_ids),
                    m.Token.status.in_(m.TOKEN_OPEN_STATUSES),
                )
            ).all()
        )
        if token_ids
        else set()
    )
    notes = [
        notification_dict(n, stale=n.token_id is not None and n.token_id not in open_ids)
        for n in rows
    ]
    return {
        "notifications": notes,
        "unread": sum(1 for n in notes if not n["read"]),
    }


@router.post("/me/notifications/read")
def mark_notifications_read(
    patient: m.Patient = Depends(current_patient), db: Session = Depends(get_db)
) -> dict:
    rows = db.scalars(
        select(m.Notification).where(
            m.Notification.patient_id == patient.id, m.Notification.read_at.is_(None)
        )
    ).all()
    for note in rows:
        note.read_at = m.utcnow()
    db.commit()
    return {"marked_read": len(rows)}


@router.post("/tokens/book")
def book_token(
    body: schemas.BookingRequest,
    patient: m.Patient = Depends(current_patient),
    db: Session = Depends(get_db),
) -> dict:
    """Book a token from the app. Every rule lives in the token engine."""
    doctor = db.get(m.Doctor, body.doctor_id)
    if doctor is None:
        raise HTTPException(status_code=404, detail="Doctor not found.")

    day = date_cls.today()
    doctor_day = token_engine.get_or_create_doctor_day(db, doctor, day)

    try:
        token = token_engine.issue_token(db, doctor_day, m.CHANNEL_APP, patient=patient)
    except DomainError:
        db.rollback()
        raise
    db.commit()

    return {
        "token": token_dict(db, token, include_qr=True),
        "message": (
            f"Token {token.number} booked with Dr {doctor.name}. "
            "Show the QR code at the hospital to check in."
        ),
    }


@router.post("/tokens/check-in")
def check_in_token(body: schemas.CheckInRequest, db: Session = Depends(get_db)) -> dict:
    """Scan a QR code at the hospital.

    Left unauthenticated on purpose: the reception desk scans the patient's
    code, and the code itself is the credential.
    """
    try:
        token = token_engine.check_in(db, body.qr_code.strip())
    except DomainError:
        db.rollback()
        raise
    db.commit()
    return {
        "token": token_dict(db, token),
        "message": f"Token {token.number} checked in.",
    }


@router.post("/tokens/{token_id}/cancel")
def cancel(
    token_id: int,
    body: schemas.CancelRequest,
    patient: m.Patient = Depends(current_patient),
    db: Session = Depends(get_db),
) -> dict:
    token = db.get(m.Token, token_id)
    if token is None or token.patient_id != patient.id:
        raise HTTPException(status_code=404, detail="Token not found.")

    # A patient cancelling their own token is always an advance cancellation,
    # which carries no penalty. They cannot mark themselves a no-show.
    try:
        token_engine.cancel_token(db, token, reason=m.REASON_PATIENT_ADVANCE)
    except DomainError:
        db.rollback()
        raise
    db.commit()
    return {
        "token": token_dict(db, token),
        "message": (
            f"Token {token.number} cancelled. Cancelling in advance carries no penalty."
        ),
    }


@router.get("/tokens/{token_id}")
def token_status(
    token_id: int,
    patient: m.Patient = Depends(current_patient),
    db: Session = Depends(get_db),
) -> dict:
    token = db.get(m.Token, token_id)
    if token is None or token.patient_id != patient.id:
        raise HTTPException(status_code=404, detail="Token not found.")
    return {"token": token_dict(db, token, include_qr=token.is_open)}


@router.get("/tokens/{token_id}/qr.svg", response_class=None)
def token_qr_svg(token_id: int, db: Session = Depends(get_db)):
    """The token's QR code as an SVG.

    Unauthenticated so an <img> tag can load it; it encodes only the opaque
    check-in string, which the patient already holds.
    """
    import io

    import qrcode
    import qrcode.image.svg
    from fastapi.responses import Response

    token = db.get(m.Token, token_id)
    if token is None:
        raise HTTPException(status_code=404, detail="Token not found.")

    image = qrcode.make(token.qr_code, image_factory=qrcode.image.svg.SvgPathImage)
    buffer = io.BytesIO()
    image.save(buffer)
    return Response(
        content=buffer.getvalue(),
        media_type="image/svg+xml",
        headers={"Cache-Control": "no-store"},
    )
