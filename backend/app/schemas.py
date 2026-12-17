"""Request bodies. Responses are plain dicts assembled in app/serializers.py."""

from __future__ import annotations

from pydantic import BaseModel, Field


# --- Auth ------------------------------------------------------------------


class OtpRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=15)
    name: str | None = Field(default=None, max_length=150)


class OtpVerify(BaseModel):
    phone: str = Field(min_length=10, max_length=15)
    otp: str = Field(min_length=4, max_length=8)
    name: str | None = Field(default=None, max_length=150)


class ReceptionLogin(BaseModel):
    hospital_id: int
    pin: str = Field(min_length=3, max_length=20)


# --- Triage ----------------------------------------------------------------


class TriageRequest(BaseModel):
    """Either a transcript the browser produced, or plain typed text."""

    text: str = Field(default="", max_length=1000)
    language: str = Field(default="en-IN", max_length=10)
    #: Lower-ranked guesses from the speech recogniser, best first. Triage
    #: reads them too, so a mis-heard symptom still finds the right department.
    alternatives: list[str] = Field(default_factory=list, max_length=8)


# --- Booking ---------------------------------------------------------------


class BookingRequest(BaseModel):
    doctor_id: int
    #: Optional: only used to confirm the patient saw the department we suggested.
    department_code: str | None = None


class CounterBookingRequest(BaseModel):
    doctor_id: int
    walk_in_name: str = Field(default="", max_length=150)
    #: Set when the counter is booking for a patient already registered in the app.
    patient_phone: str | None = None


class CheckInRequest(BaseModel):
    qr_code: str = Field(min_length=4, max_length=64)


class ReceptionCheckIn(BaseModel):
    """What the desk scanned or typed.

    Either the QR code text (camera, or a USB scanner typing it in), or - when
    a phone screen will not scan - the doctor and the token number.
    """

    qr_code: str | None = Field(default=None, min_length=4, max_length=64)
    doctor_id: int | None = None
    number: int | None = Field(default=None, ge=1)


class CancelRequest(BaseModel):
    reason: str = Field(default="PATIENT_ADVANCE_CANCEL", max_length=30)


# --- Reception console ------------------------------------------------------


class AdvanceRequest(BaseModel):
    doctor_id: int
    outcome: str = Field(default="served", pattern="^(served|absent)$")


class DoctorAvailabilityUpdate(BaseModel):
    doctor_id: int
    available: bool
    note: str = Field(default="", max_length=200)


class DailyAvailabilityUpdate(BaseModel):
    """The 6 a.m. update: which doctors are in today."""

    available_doctor_ids: list[int] = Field(default_factory=list)
    unavailable_doctor_ids: list[int] = Field(default_factory=list)
    note: str = Field(default="", max_length=200)


class ReceptionPresence(BaseModel):
    online: bool


class CrowdCountUpdate(BaseModel):
    """An integer head count from the reception camera. No image is accepted."""

    count: int = Field(ge=0, le=10000)


# --- Host admin -------------------------------------------------------------


class RegistrationDecision(BaseModel):
    approve: bool
    note: str = Field(default="", max_length=300)


class HospitalRegistrationRequest(BaseModel):
    name: str = Field(min_length=3, max_length=200)
    kind: str = Field(default="GOVERNMENT", pattern="^(GOVERNMENT|PRIVATE)$")
    address: str = Field(default="", max_length=300)
    city: str = Field(default="", max_length=100)
    district: str = Field(default="", max_length=100)
    phone: str = Field(default="", max_length=40)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    department_codes: list[str] = Field(default_factory=list)
