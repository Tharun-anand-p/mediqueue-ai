"""SQLAlchemy models for MediQueue AI.

Enum-like columns are plain strings so the SQLite file stays easy to inspect
with any sqlite browser during the demo. The allowed values live next to each
model as module-level constants.
"""

from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    """Timezone-aware UTC now. Stored naive in SQLite, compared consistently."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


# --------------------------------------------------------------------------
# Allowed values
# --------------------------------------------------------------------------

HOSPITAL_KINDS = ("GOVERNMENT", "PRIVATE")

REGISTRATION_PENDING = "PENDING"
REGISTRATION_APPROVED = "APPROVED"
REGISTRATION_REJECTED = "REJECTED"
REGISTRATION_STATUSES = (REGISTRATION_PENDING, REGISTRATION_APPROVED, REGISTRATION_REJECTED)

CHANNEL_APP = "APP"
CHANNEL_COUNTER = "COUNTER"
CHANNELS = (CHANNEL_APP, CHANNEL_COUNTER)

TOKEN_WAITING = "WAITING"
TOKEN_CALLED = "CALLED"
TOKEN_HELD = "HELD"          # absent when called, held for three more patients
TOKEN_SERVED = "SERVED"
TOKEN_MISSED = "MISSED"      # never showed up, day closed
TOKEN_CANCELLED = "CANCELLED"
TOKEN_STATUSES = (
    TOKEN_WAITING,
    TOKEN_CALLED,
    TOKEN_HELD,
    TOKEN_SERVED,
    TOKEN_MISSED,
    TOKEN_CANCELLED,
)
#: Statuses that still occupy a place in the queue.
TOKEN_OPEN_STATUSES = (TOKEN_WAITING, TOKEN_CALLED, TOKEN_HELD)

# Cancellation / closure reasons. Only PATIENT_NO_SHOW carries a fair-use penalty.
REASON_PATIENT_ADVANCE = "PATIENT_ADVANCE_CANCEL"
REASON_PATIENT_NO_SHOW = "PATIENT_NO_SHOW"
REASON_DOCTOR_ABSENT = "DOCTOR_ABSENT"
REASON_SYSTEM_FAULT = "SYSTEM_FAULT"
NO_PENALTY_REASONS = (REASON_PATIENT_ADVANCE, REASON_DOCTOR_ABSENT, REASON_SYSTEM_FAULT)


# --------------------------------------------------------------------------
# Hospital side
# --------------------------------------------------------------------------


class Hospital(Base):
    __tablename__ = "hospitals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="GOVERNMENT")
    address: Mapped[str] = mapped_column(String(300), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    district: Mapped[str] = mapped_column(String(100), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)

    # Host-admin approval. Private hospitals are verified before they get access.
    registration_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=REGISTRATION_PENDING
    )
    verification_note: Mapped[str] = mapped_column(Text, default="")
    requested_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # Reception desk presence. App booking pauses while this is false.
    reception_online: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reception_last_seen: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # Daily 6 a.m. availability refresh.
    availability_updated_on: Mapped[date | None] = mapped_column(Date, nullable=True)

    # Crowd counting: an integer head count only. No video or image is stored.
    crowd_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    crowd_updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # Shared secret the reception console uses. Demo-grade, not production auth.
    reception_pin: Mapped[str] = mapped_column(String(20), default="1234")

    departments: Mapped[list["Department"]] = relationship(
        back_populates="hospital", cascade="all, delete-orphan"
    )

    @property
    def is_bookable(self) -> bool:
        """A hospital accepts app bookings only when approved and online."""
        return self.registration_status == REGISTRATION_APPROVED and self.reception_online


class Department(Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("hospital_id", "code", name="uq_department_per_hospital"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    hospital_id: Mapped[int] = mapped_column(
        ForeignKey("hospitals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    #: Taxonomy code shared across hospitals, e.g. "GENERAL_MEDICINE".
    code: Mapped[str] = mapped_column(String(50), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    floor: Mapped[str] = mapped_column(String(40), default="")

    hospital: Mapped[Hospital] = relationship(back_populates="departments")
    doctors: Mapped[list["Doctor"]] = relationship(
        back_populates="department", cascade="all, delete-orphan"
    )


class Doctor(Base):
    __tablename__ = "doctors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    department_id: Mapped[int] = mapped_column(
        ForeignKey("departments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    qualification: Mapped[str] = mapped_column(String(120), default="")
    languages: Mapped[str] = mapped_column(String(120), default="English")

    #: Minutes the doctor spends on one patient, used for waiting-time estimates.
    minutes_per_patient: Mapped[int] = mapped_column(Integer, nullable=False, default=6)
    session_start: Mapped[str] = mapped_column(String(5), default="09:00")
    session_end: Mapped[str] = mapped_column(String(5), default="13:00")
    #: Cap on tokens for one day across both channels.
    daily_token_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=60)

    department: Mapped[Department] = relationship(back_populates="doctors")
    days: Mapped[list["DoctorDay"]] = relationship(
        back_populates="doctor", cascade="all, delete-orphan"
    )


class DoctorDay(Base):
    """One doctor's clinic for one date: the shared token sequence lives here.

    ``last_issued_number`` is the single counter both the app and the counter
    draw from, so numbers interleave in real issue order.
    """

    __tablename__ = "doctor_days"
    __table_args__ = (UniqueConstraint("doctor_id", "day", name="uq_doctor_day"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    doctor_id: Mapped[int] = mapped_column(
        ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day: Mapped[date] = mapped_column(Date, nullable=False, index=True)

    #: Set by the hospital during the 6 a.m. availability update.
    doctor_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    availability_note: Mapped[str] = mapped_column(String(200), default="")

    #: Highest token number handed out so far today (app + counter combined).
    last_issued_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    #: Token number currently with the doctor, 0 before the clinic starts.
    current_token_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    #: How many patients have actually been seen. Drives the three-patient hold.
    served_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    #: Tail of the serving order, so a requeued patient goes behind everyone.
    last_serve_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    doctor: Mapped[Doctor] = relationship(back_populates="days")
    tokens: Mapped[list["Token"]] = relationship(
        back_populates="doctor_day", cascade="all, delete-orphan"
    )


# --------------------------------------------------------------------------
# Patient side
# --------------------------------------------------------------------------


class Patient(Base):
    __tablename__ = "patients"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(20), nullable=False, unique=True, index=True)
    #: Verified patients may hold an app token. Unverified ones must use the counter.
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    health_id: Mapped[str] = mapped_column(String(40), default="")
    preferred_language: Mapped[str] = mapped_column(String(10), default="en")

    home_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    home_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)

    #: Fair-use suspension of *app* booking. Counter booking is never suspended.
    app_booking_suspended_until: Mapped[date | None] = mapped_column(Date, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    tokens: Mapped[list["Token"]] = relationship(back_populates="patient")
    missed_days: Mapped[list["MissedDay"]] = relationship(
        back_populates="patient", cascade="all, delete-orphan"
    )


class Token(Base):
    """One place in a doctor's queue for one day.

    ``number`` is what the patient is told and never changes.
    ``serve_order`` is what the queue is sorted by; sending a patient to the
    back of the queue bumps this and leaves ``number`` alone, so a requeued
    patient keeps the same token on their phone.
    """

    __tablename__ = "tokens"
    __table_args__ = (UniqueConstraint("doctor_day_id", "number", name="uq_token_number_per_day"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    doctor_day_id: Mapped[int] = mapped_column(
        ForeignKey("doctor_days.id", ondelete="CASCADE"), nullable=False, index=True
    )
    #: Null for a walk-in the counter issued without registering the patient.
    patient_id: Mapped[int | None] = mapped_column(
        ForeignKey("patients.id", ondelete="SET NULL"), nullable=True, index=True
    )

    number: Mapped[int] = mapped_column(Integer, nullable=False)
    serve_order: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    channel: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default=TOKEN_WAITING)

    #: Opaque string encoded into the patient's QR code for check-in.
    qr_code: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)

    #: Name shown on the counter display for an unregistered walk-in.
    walk_in_name: Mapped[str] = mapped_column(String(150), default="")

    issued_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    called_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    #: Set when the patient was absent: release the hold once ``served_count``
    #: on the DoctorDay reaches this value, then move them to the end.
    hold_release_at_served: Mapped[int | None] = mapped_column(Integer, nullable=True)
    times_requeued: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    #: Set when the "five tokens ahead" alert has been raised, so it fires once.
    alerted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    closure_reason: Mapped[str | None] = mapped_column(String(30), nullable=True)

    doctor_day: Mapped[DoctorDay] = relationship(back_populates="tokens")
    patient: Mapped[Patient | None] = relationship(back_populates="tokens")

    @property
    def is_open(self) -> bool:
        return self.status in TOKEN_OPEN_STATUSES


class MissedDay(Base):
    """A day a patient held an app token and never checked in.

    Three of these inside a rolling three months suspend app booking.
    Advance cancellations, doctor absence and system faults are not recorded
    here, so they carry no penalty.
    """

    __tablename__ = "missed_days"
    __table_args__ = (UniqueConstraint("patient_id", "day", name="uq_missed_day_per_patient"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[int] = mapped_column(
        ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    token_id: Mapped[int | None] = mapped_column(
        ForeignKey("tokens.id", ondelete="SET NULL"), nullable=True
    )
    recorded_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    #: Set once this missed day has been counted towards a suspension, so the
    #: same three days cannot suspend the patient twice.
    counted_for_suspension: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )

    patient: Mapped[Patient] = relationship(back_populates="missed_days")


class Notification(Base):
    """Patient-facing alerts, e.g. "five tokens ahead of you"."""

    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[int] = mapped_column(
        ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_id: Mapped[int | None] = mapped_column(
        ForeignKey("tokens.id", ondelete="SET NULL"), nullable=True
    )
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    read_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
