# -*- coding: utf-8 -*-
"""Seed the database with simulated hospital data.

    python -m app.seed            # create tables and seed if empty
    python -m app.seed --reset    # drop everything and reseed

Everything in here is SIMULATED. The hospitals are real public facilities in
and around Chennai and their coordinates are real, because the ranking has to
be tested against a real map. Every queue number, doctor name, patient, token
and crowd count below is invented for the demo. The API marks every response
with ``simulated_data: true`` and the app shows a banner saying so.
"""

from __future__ import annotations

import argparse
import random
from datetime import date, datetime, timedelta

from sqlalchemy import select

from app import models as m
from app.core import fairuse
from app.core.tokens import (
    call_next,
    check_in,
    close_day,
    get_or_create_doctor_day,
    issue_token,
    mark_served,
)
from app.db import Base, SessionLocal, engine, init_db

#: Fixed so the demo looks the same every time it is seeded.
RANDOM_SEED = 20261220

DEPT = {
    "GENERAL_MEDICINE": "General Medicine",
    "PAEDIATRICS": "Paediatrics",
    "ORTHOPAEDICS": "Orthopaedics",
    "DERMATOLOGY": "Dermatology",
    "ENT": "ENT",
    "OPHTHALMOLOGY": "Ophthalmology",
    "OBSTETRICS_GYNAECOLOGY": "Obstetrics & Gynaecology",
    "DENTAL": "Dental",
    "PSYCHIATRY": "Psychiatry",
    "PULMONOLOGY": "Pulmonology",
    "CARDIOLOGY": "Cardiology",
    "GASTROENTEROLOGY": "Gastroenterology",
    "NEUROLOGY": "Neurology",
    "UROLOGY": "Urology",
    "GENERAL_SURGERY": "General Surgery",
}

#: Invented doctor names, drawn from common Tamil and north Indian surnames so
#: the demo reads naturally. No real doctor is represented.
DOCTOR_FIRST = [
    "A.", "S.", "R.", "K.", "M.", "V.", "P.", "N.", "G.", "T.", "J.", "D.",
]
DOCTOR_LAST = [
    "Ramesh", "Lakshmi", "Karthikeyan", "Priya", "Subramanian", "Anitha",
    "Venkatesan", "Meenakshi", "Raghavan", "Divya", "Arumugam", "Kavitha",
    "Natarajan", "Shalini", "Balaji", "Revathi", "Gopinath", "Sundari",
    "Manikandan", "Jayanthi", "Srinivasan", "Deepa", "Elangovan", "Vasanthi",
    "Chandrasekar", "Nithya", "Palanivel", "Hemalatha", "Thirumalai", "Saranya",
]

#: Qualifications that actually fit the department. Picking at random across
#: departments produced nonsense like a gastroenterologist running the ENT
#: clinic, which reads as careless in a demo.
QUALIFICATIONS_BY_DEPARTMENT = {
    "GENERAL_MEDICINE": ["MBBS, MD (General Medicine)", "MBBS", "MBBS, DNB (Medicine)"],
    "PAEDIATRICS": ["MBBS, DCH", "MBBS, MD (Paediatrics)", "MBBS, DNB (Paediatrics)"],
    "ORTHOPAEDICS": ["MBBS, MS (Orthopaedics)", "MBBS, D.Ortho", "MBBS, DNB (Ortho)"],
    "DERMATOLOGY": ["MBBS, DDVL", "MBBS, MD (Dermatology)"],
    "ENT": ["MBBS, MS (ENT)", "MBBS, DLO"],
    "OPHTHALMOLOGY": ["MBBS, MS (Ophthalmology)", "MBBS, DO"],
    "OBSTETRICS_GYNAECOLOGY": ["MBBS, MD (Obstetrics & Gynaecology)", "MBBS, DGO"],
    "DENTAL": ["BDS", "BDS, MDS"],
    "PSYCHIATRY": ["MBBS, MD (Psychiatry)", "MBBS, DPM"],
    "PULMONOLOGY": ["MBBS, MD (Pulmonary Medicine)", "MBBS, DTCD"],
    "CARDIOLOGY": ["MBBS, MD, DM (Cardiology)", "MBBS, DNB (Cardiology)"],
    "GASTROENTEROLOGY": ["MBBS, MD, DM (Gastroenterology)", "MBBS, DNB (Gastro)"],
    "NEUROLOGY": ["MBBS, MD, DM (Neurology)", "MBBS, DNB (Neurology)"],
    "UROLOGY": ["MBBS, MS, MCh (Urology)", "MBBS, DNB (Urology)"],
    "GENERAL_SURGERY": ["MBBS, MS (General Surgery)", "MBBS, DNB (Surgery)"],
}

LANGUAGE_SETS = [
    "Tamil, English", "Tamil, English, Hindi", "Tamil, Telugu, English",
    "Hindi, English", "Tamil, Malayalam, English",
]


# --------------------------------------------------------------------------
# Hospitals
# --------------------------------------------------------------------------
# (name, kind, address, city, district, lat, lon, phone, departments, status)

GOVERNMENT_HOSPITALS = [
    (
        "Rajiv Gandhi Government General Hospital",
        "Park Town, Opposite Chennai Central", "Chennai", "Chennai",
        13.0827, 80.2785, "044-2530 5000",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS", "CARDIOLOGY",
         "GENERAL_SURGERY", "DERMATOLOGY", "ENT", "OPHTHALMOLOGY",
         "NEUROLOGY", "GASTROENTEROLOGY", "UROLOGY"],
    ),
    (
        "Government Stanley Medical College Hospital",
        "Old Jail Road, Royapuram", "Chennai", "Chennai",
        13.1067, 80.2897, "044-2528 1351",
        ["GENERAL_MEDICINE", "ORTHOPAEDICS", "GENERAL_SURGERY", "DERMATOLOGY",
         "ENT", "PAEDIATRICS", "GASTROENTEROLOGY", "PSYCHIATRY"],
    ),
    (
        "Government Kilpauk Medical College Hospital",
        "Poonamallee High Road, Kilpauk", "Chennai", "Chennai",
        13.0797, 80.2419, "044-2644 0601",
        ["GENERAL_MEDICINE", "ORTHOPAEDICS", "PSYCHIATRY", "DERMATOLOGY",
         "OPHTHALMOLOGY", "ENT", "CARDIOLOGY", "GENERAL_SURGERY"],
    ),
    (
        "Government Royapettah Hospital",
        "Westcott Road, Royapettah", "Chennai", "Chennai",
        13.0545, 80.2638, "044-2848 1000",
        ["GENERAL_MEDICINE", "ORTHOPAEDICS", "OBSTETRICS_GYNAECOLOGY",
         "PAEDIATRICS", "ENT", "DENTAL", "GENERAL_SURGERY"],
    ),
    (
        "Institute of Child Health and Hospital for Children",
        "Halls Road, Egmore", "Chennai", "Chennai",
        13.0732, 80.2609, "044-2819 0767",
        ["PAEDIATRICS", "GENERAL_SURGERY", "ORTHOPAEDICS", "DERMATOLOGY"],
    ),
    (
        "Government Medical College Hospital, Omandurar Estate",
        "Walajah Road, Omandurar Government Estate", "Chennai", "Chennai",
        13.0620, 80.2730, "044-2859 0000",
        ["GENERAL_MEDICINE", "CARDIOLOGY", "NEUROLOGY", "ORTHOPAEDICS",
         "GASTROENTEROLOGY", "UROLOGY", "DENTAL"],
    ),
    (
        "Government Peripheral Hospital, Anna Nagar",
        "Shanthi Colony, Anna Nagar", "Chennai", "Chennai",
        13.0878, 80.2101, "044-2626 1234",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS", "DENTAL",
         "OBSTETRICS_GYNAECOLOGY"],
    ),
    (
        "Government Peripheral Hospital, K.K. Nagar",
        "Munusamy Salai, K.K. Nagar", "Chennai", "Chennai",
        13.0397, 80.1986, "044-2474 1234",
        ["GENERAL_MEDICINE", "ORTHOPAEDICS", "DERMATOLOGY", "ENT", "DENTAL"],
    ),
    (
        "Government Peripheral Hospital, Tondiarpet",
        "Thiruvottiyur High Road, Tondiarpet", "Chennai", "Chennai",
        13.1300, 80.2900, "044-2591 1234",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS",
         "OBSTETRICS_GYNAECOLOGY"],
    ),
    (
        "Government Hospital, Ambattur",
        "Ambattur Industrial Estate Road", "Chennai", "Tiruvallur",
        13.0980, 80.1610, "044-2625 4321",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS", "DENTAL",
         "DERMATOLOGY"],
    ),
    (
        "Government Hospital, Avadi",
        "Thirumullaivoyal, Avadi", "Chennai", "Tiruvallur",
        13.1150, 80.1020, "044-2655 4321",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS",
         "OBSTETRICS_GYNAECOLOGY", "ENT"],
    ),
    (
        "Government Hospital, Poonamallee",
        "Trunk Road, Poonamallee", "Chennai", "Tiruvallur",
        13.0480, 80.0950, "044-2627 4321",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS", "DENTAL"],
    ),
    (
        "Government Hospital, Tambaram",
        "Gandhi Road, West Tambaram", "Chennai", "Chengalpattu",
        12.9249, 80.1000, "044-2226 1234",
        ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS", "DERMATOLOGY",
         "OBSTETRICS_GYNAECOLOGY", "DENTAL", "ENT"],
    ),
    (
        "Government Hospital for Thoracic Medicine, Tambaram Sanatorium",
        "GST Road, Tambaram Sanatorium", "Chennai", "Chengalpattu",
        12.9200, 80.1270, "044-2239 1134",
        ["PULMONOLOGY", "GENERAL_MEDICINE", "GENERAL_SURGERY"],
    ),
    (
        "Government Hospital, Chromepet",
        "Pallavaram-Thoraipakkam Road, Chromepet", "Chennai", "Chengalpattu",
        12.9516, 80.1462, "044-2265 4321",
        ["GENERAL_MEDICINE", "ORTHOPAEDICS", "PAEDIATRICS", "DENTAL"],
    ),
]

#: Fictional private hospitals. Named so nobody mistakes them for a real brand.
#: The abstract says private hospitals may request access and are verified
#: first, so two of these are approved and two are still pending.
PRIVATE_HOSPITALS = [
    (
        "Vaigai Multispeciality Hospital",
        "2nd Avenue, Anna Nagar", "Chennai", "Chennai",
        13.0850, 80.2150, "044-4000 1100",
        ["GENERAL_MEDICINE", "ORTHOPAEDICS", "CARDIOLOGY", "DERMATOLOGY",
         "PAEDIATRICS", "ENT"],
        m.REGISTRATION_APPROVED,
    ),
    (
        "Marina Care Hospital",
        "Kamarajar Salai, Triplicane", "Chennai", "Chennai",
        13.0530, 80.2810, "044-4000 2200",
        ["GENERAL_MEDICINE", "GASTROENTEROLOGY", "UROLOGY", "DENTAL"],
        m.REGISTRATION_APPROVED,
    ),
    (
        "Thamarai Speciality Clinic",
        "Velachery Main Road, Velachery", "Chennai", "Chennai",
        12.9790, 80.2200, "044-4000 3300",
        ["GENERAL_MEDICINE", "DERMATOLOGY", "PSYCHIATRY"],
        m.REGISTRATION_PENDING,
    ),
    (
        "Nila Women and Child Hospital",
        "Medavakkam Main Road, Sholinganallur", "Chennai", "Chengalpattu",
        12.9010, 80.2270, "044-4000 4400",
        ["OBSTETRICS_GYNAECOLOGY", "PAEDIATRICS", "GENERAL_MEDICINE"],
        m.REGISTRATION_PENDING,
    ),
]

#: One government hospital still waiting for the host to approve it, so the
#: admin console has something to act on during the demo.
PENDING_GOVERNMENT = (
    "Government Hospital, Gummidipoondi",
    "Kavarapettai Road, Gummidipoondi", "Chennai", "Tiruvallur",
    13.4080, 80.1080, "044-2792 4321",
    ["GENERAL_MEDICINE", "PAEDIATRICS", "ORTHOPAEDICS"],
)


# --------------------------------------------------------------------------
# Seeding
# --------------------------------------------------------------------------


def _make_doctors(rng: random.Random, db, department: m.Department, count: int) -> list[m.Doctor]:
    doctors = []
    for _ in range(count):
        name = f"{rng.choice(DOCTOR_FIRST)} {rng.choice(DOCTOR_LAST)}"
        start_hour = rng.choice([8, 9, 9, 10])
        session_hours = rng.choice([3, 4, 4, 5])
        doctor = m.Doctor(
            department_id=department.id,
            name=name,
            qualification=rng.choice(
                QUALIFICATIONS_BY_DEPARTMENT.get(department.code, ["MBBS"])
            ),
            languages=rng.choice(LANGUAGE_SETS),
            minutes_per_patient=rng.choice([4, 5, 6, 6, 7, 8]),
            session_start=f"{start_hour:02d}:00",
            session_end=f"{start_hour + session_hours:02d}:00",
            daily_token_limit=rng.choice([40, 50, 60, 60, 80, 100]),
        )
        db.add(doctor)
        doctors.append(doctor)
    db.flush()
    return doctors


def _add_hospital(
    rng: random.Random,
    db,
    *,
    name: str,
    kind: str,
    address: str,
    city: str,
    district: str,
    lat: float,
    lon: float,
    phone: str,
    department_codes: list[str],
    status: str,
    reception_online: bool,
) -> m.Hospital:
    hospital = m.Hospital(
        name=name,
        kind=kind,
        address=address,
        city=city,
        district=district,
        phone=phone,
        latitude=lat,
        longitude=lon,
        registration_status=status,
        reception_online=reception_online,
        reception_last_seen=m.utcnow() if reception_online else None,
        reception_pin="1234",
        verification_note=(
            "Verified against the Directorate of Medical and Rural Health Services list"
            if kind == "GOVERNMENT" and status == m.REGISTRATION_APPROVED
            else "Private hospital: registration and licence checked by the platform host"
            if status == m.REGISTRATION_APPROVED
            else "Awaiting host verification"
        ),
        decided_at=m.utcnow() if status != m.REGISTRATION_PENDING else None,
    )
    db.add(hospital)
    db.flush()

    for code in department_codes:
        department = m.Department(
            hospital_id=hospital.id,
            code=code,
            name=DEPT[code],
            floor=rng.choice(["Ground floor", "First floor", "Second floor", "Block B"]),
        )
        db.add(department)
        db.flush()
        _make_doctors(rng, db, department, rng.choice([1, 1, 2, 2, 3]))

    return hospital


def _simulate_today(rng: random.Random, db, today: date) -> None:
    """Give every approved hospital a believable live queue for today.

    Walk-in tokens are issued from the counter and some are already served, so
    the app's "next token" numbers look like a real morning rather than a fresh
    database.
    """
    hospitals = db.scalars(
        select(m.Hospital).where(m.Hospital.registration_status == m.REGISTRATION_APPROVED)
    ).all()

    for hospital in hospitals:
        hospital.availability_updated_on = today
        # Crowd counting runs on the reception computer, so only online
        # receptions report a head count.
        if hospital.reception_online and rng.random() < 0.8:
            hospital.crowd_count = rng.randint(4, 70)
            hospital.crowd_updated_at = m.utcnow() - timedelta(minutes=rng.randint(0, 9))

        for department in hospital.departments:
            for doctor in department.doctors:
                doctor_day = get_or_create_doctor_day(db, doctor, today)

                # One doctor in roughly fifteen is away today.
                if rng.random() < 0.07:
                    doctor_day.doctor_available = False
                    doctor_day.availability_note = rng.choice(
                        ["On leave", "Attending a camp", "In surgery all day",
                         "Deputed to district duty"]
                    )
                    continue

                issued = rng.randint(0, min(28, doctor.daily_token_limit - 12))
                for i in range(issued):
                    issue_token(
                        db,
                        doctor_day,
                        m.CHANNEL_COUNTER,
                        walk_in_name=f"Walk-in {i + 1}",
                    )

                # Work partway through the morning's queue.
                to_serve = rng.randint(0, max(0, issued - 2))
                for _ in range(to_serve):
                    called = call_next(db, doctor_day)
                    if called is None:
                        break
                    mark_served(db, doctor_day)

    db.flush()


def _seed_patients(db, today: date) -> dict[str, m.Patient]:
    """A small cast of patients, including the edge cases worth demonstrating."""
    people = [
        # name, phone, verified, language, home coordinates
        ("Meena Rajendran", "9876500001", True, "ta", 13.0700, 80.2500),
        ("Arun Kumar", "9876500002", True, "ta", 13.0900, 80.2200),
        ("Sunita Devi", "9876500003", True, "hi", 13.0600, 80.2700),
        ("Karthik Subramanian", "9876500004", True, "ta", 12.9500, 80.1400),
        ("Fatima Begum", "9876500005", True, "en", 13.1100, 80.2800),
        ("Ravi Shankar", "9876500006", True, "hi", 13.0400, 80.2000),
        # Not verified: must use the counter.
        ("Selvam Pandian", "9876500007", False, "ta", 13.0800, 80.1700),
        # Suspended by the fair-use rule; see below.
        ("Gopal Krishnan", "9876500008", True, "ta", 13.0750, 80.2400),
    ]
    patients: dict[str, m.Patient] = {}
    for name, phone, verified, language, lat, lon in people:
        patient = m.Patient(
            name=name,
            phone=phone,
            verified=verified,
            preferred_language=language,
            health_id=f"MQ{phone[-4:]}-{today.year}",
            home_latitude=lat,
            home_longitude=lon,
        )
        db.add(patient)
        patients[phone] = patient
    db.flush()
    return patients


def _simulate_fair_use_history(db, patients: dict[str, m.Patient], today: date) -> None:
    """Give one patient a real suspension, built by the rules, not by hand.

    Gopal Krishnan misses three appointments inside three months. The missed
    days are produced by actually booking and closing clinics, so the demo
    shows the rule working rather than a column that was set directly.
    """
    gopal = patients["9876500008"]
    doctor = db.scalars(select(m.Doctor)).first()

    for offset in (70, 40, 9):
        day = today - timedelta(days=offset)
        doctor_day = get_or_create_doctor_day(db, doctor, day)
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=gopal)
        close_day(db, doctor_day)

    # Another patient misses one day only: the fair-use card shows 1 of 3.
    arun = patients["9876500002"]
    day = today - timedelta(days=25)
    doctor_day = get_or_create_doctor_day(db, doctor, day)
    issue_token(db, doctor_day, m.CHANNEL_APP, patient=arun)
    close_day(db, doctor_day)

    db.flush()


def _seed_live_app_tokens(rng: random.Random, db, patients: dict[str, m.Patient], today: date) -> None:
    """A couple of app tokens already live today, so the demo has state.

    Deliberately leaves the primary demo patient (Meena) with no token, so the
    booking flow can be walked through from the start.
    """
    # Sunita holds an app token and has already checked in by QR.
    hospital = db.scalar(
        select(m.Hospital).where(m.Hospital.name == "Government Royapettah Hospital")
    )
    department = next(d for d in hospital.departments if d.code == "GENERAL_MEDICINE")
    doctor = next(
        (d for d in department.doctors
         if get_or_create_doctor_day(db, d, today).doctor_available),
        None,
    )
    if doctor is not None:
        doctor_day = get_or_create_doctor_day(db, doctor, today)
        token = issue_token(db, doctor_day, m.CHANNEL_APP, patient=patients["9876500003"])
        check_in(db, token.qr_code)

    # Karthik holds an app token at a hospital near him and has not arrived yet.
    hospital = db.scalar(
        select(m.Hospital).where(m.Hospital.name == "Government Hospital, Tambaram")
    )
    department = next(d for d in hospital.departments if d.code == "ORTHOPAEDICS")
    doctor = next(
        (d for d in department.doctors
         if get_or_create_doctor_day(db, d, today).doctor_available),
        None,
    )
    if doctor is not None:
        doctor_day = get_or_create_doctor_day(db, doctor, today)
        issue_token(db, doctor_day, m.CHANNEL_APP, patient=patients["9876500004"])

    db.flush()


def seed(reset: bool = False, today: date | None = None) -> dict:
    """Build the demo database. Returns a summary for the console output."""
    today = today or date.today()
    rng = random.Random(RANDOM_SEED)

    if reset:
        Base.metadata.drop_all(bind=engine)
    init_db()

    db = SessionLocal()
    try:
        if db.scalar(select(m.Hospital).limit(1)) is not None and not reset:
            return {"skipped": True, "reason": "database already has data; use --reset to rebuild"}

        # Government hospitals. Two receptions are deliberately offline so the
        # "app booking pauses if reception goes offline" rule is visible.
        offline_names = {
            "Government Peripheral Hospital, Tondiarpet",
            "Government Hospital, Poonamallee",
        }
        for (name, address, city, district, lat, lon, phone, codes) in GOVERNMENT_HOSPITALS:
            _add_hospital(
                rng, db,
                name=name, kind="GOVERNMENT", address=address, city=city, district=district,
                lat=lat, lon=lon, phone=phone, department_codes=codes,
                status=m.REGISTRATION_APPROVED,
                reception_online=name not in offline_names,
            )

        for (name, address, city, district, lat, lon, phone, codes, status) in PRIVATE_HOSPITALS:
            _add_hospital(
                rng, db,
                name=name, kind="PRIVATE", address=address, city=city, district=district,
                lat=lat, lon=lon, phone=phone, department_codes=codes,
                status=status,
                reception_online=status == m.REGISTRATION_APPROVED,
            )

        name, address, city, district, lat, lon, phone, codes = PENDING_GOVERNMENT
        _add_hospital(
            rng, db,
            name=name, kind="GOVERNMENT", address=address, city=city, district=district,
            lat=lat, lon=lon, phone=phone, department_codes=codes,
            status=m.REGISTRATION_PENDING, reception_online=False,
        )

        patients = _seed_patients(db, today)
        _simulate_fair_use_history(db, patients, today)
        _simulate_today(rng, db, today)
        _seed_live_app_tokens(rng, db, patients, today)

        db.commit()

        summary = {
            "skipped": False,
            "day": today.isoformat(),
            "hospitals": len(db.scalars(select(m.Hospital)).all()),
            "departments": len(db.scalars(select(m.Department)).all()),
            "doctors": len(db.scalars(select(m.Doctor)).all()),
            "doctor_days": len(db.scalars(select(m.DoctorDay)).all()),
            "tokens": len(db.scalars(select(m.Token)).all()),
            "patients": len(db.scalars(select(m.Patient)).all()),
            "missed_days": len(db.scalars(select(m.MissedDay)).all()),
            "pending_registrations": len(
                db.scalars(
                    select(m.Hospital).where(
                        m.Hospital.registration_status == m.REGISTRATION_PENDING
                    )
                ).all()
            ),
            "suspended_patients": [
                p.name
                for p in db.scalars(select(m.Patient)).all()
                if fairuse.active_suspension(p, today)
            ],
        }
        return summary
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed MediQueue AI with simulated data.")
    parser.add_argument(
        "--reset", action="store_true", help="drop every table first, then reseed"
    )
    parser.add_argument(
        "--day", default=None, help="date to simulate as today, YYYY-MM-DD (default: today)"
    )
    args = parser.parse_args()

    day = datetime.strptime(args.day, "%Y-%m-%d").date() if args.day else None
    summary = seed(reset=args.reset, today=day)

    if summary.get("skipped"):
        print(f"Nothing to do: {summary['reason']}")
        return

    print("MediQueue AI demo database seeded with SIMULATED data.")
    print(f"  simulated day         : {summary['day']}")
    print(f"  hospitals             : {summary['hospitals']}")
    print(f"  departments           : {summary['departments']}")
    print(f"  doctors               : {summary['doctors']}")
    print(f"  doctor-days           : {summary['doctor_days']}")
    print(f"  tokens already issued : {summary['tokens']}")
    print(f"  patients              : {summary['patients']}")
    print(f"  missed days recorded  : {summary['missed_days']}")
    print(f"  pending registrations : {summary['pending_registrations']}")
    print(f"  suspended patients    : {', '.join(summary['suspended_patients']) or 'none'}")


if __name__ == "__main__":
    main()
