"""Demo-grade authentication.

This is a prototype for a hackathon, and the auth is scoped to match: HMAC
signed bearer tokens over a secret from the environment, a fixed demo OTP, and
a shared PIN per reception desk. It is enough to keep the three roles apart and
to make the API usable from a phone, and it is NOT enough for a real
deployment. The README says so plainly.

What a pilot would need instead: real OTP delivery, per-user reception
accounts with hashed passwords, token expiry and refresh, and rate limiting.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app import models as m
from app.config import get_settings
from app.db import get_db

#: Demo OTP. Any patient can verify with this; there is no SMS gateway here.
DEMO_OTP = "123456"

#: Tokens last a day, which is as long as a token in a queue is useful.
TOKEN_TTL_SECONDS = 24 * 60 * 60


def _secret() -> bytes:
    return get_settings().admin_token.encode("utf-8") + b"::mediqueue-signing"


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def make_token(role: str, subject_id: int, extra: dict | None = None) -> str:
    """Sign a small JSON payload. ``role`` is ``patient``, ``reception`` or ``host``."""
    payload = {"role": role, "sub": subject_id, "iat": int(time.time())}
    if extra:
        payload.update(extra)
    body = _b64(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signature = _b64(hmac.new(_secret(), body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{signature}"


def read_token(token: str) -> dict:
    """Verify the signature and the age, and return the payload."""
    try:
        body, signature = token.split(".", 1)
        expected = _b64(hmac.new(_secret(), body.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError("bad signature")
        payload = json.loads(_unb64(body))
    except Exception as exc:  # noqa: BLE001 - any malformed token is just invalid
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session token."
        ) from exc

    if int(time.time()) - int(payload.get("iat", 0)) > TOKEN_TTL_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired, sign in again."
        )
    return payload


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in to continue."
        )
    return authorization.split(" ", 1)[1].strip()


# --------------------------------------------------------------------------
# Dependencies
# --------------------------------------------------------------------------


def current_patient(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> m.Patient:
    payload = read_token(_bearer(authorization))
    if payload.get("role") != "patient":
        raise HTTPException(status_code=403, detail="This endpoint is for patients.")
    patient = db.get(m.Patient, payload["sub"])
    if patient is None:
        raise HTTPException(status_code=401, detail="Patient account not found.")
    return patient


def current_reception(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> m.Hospital:
    payload = read_token(_bearer(authorization))
    if payload.get("role") != "reception":
        raise HTTPException(status_code=403, detail="This endpoint is for reception staff.")
    hospital = db.get(m.Hospital, payload["sub"])
    if hospital is None:
        raise HTTPException(status_code=401, detail="Hospital not found.")
    if hospital.registration_status != m.REGISTRATION_APPROVED:
        raise HTTPException(
            status_code=403, detail="This hospital's registration is not approved yet."
        )
    return hospital


def require_host_admin(authorization: str | None = Header(default=None)) -> str:
    """The platform host. Authenticates with the shared admin token directly."""
    token = _bearer(authorization)
    settings = get_settings()
    # Accept either the raw admin token or a signed host session token.
    if hmac.compare_digest(token, settings.admin_token):
        return "host"
    payload = read_token(token)
    if payload.get("role") != "host":
        raise HTTPException(status_code=403, detail="Host administrator access only.")
    return "host"
