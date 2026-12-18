# -*- coding: utf-8 -*-
"""End-to-end walk of the demo path, through the real HTTP API.

speak a symptom -> department -> ranked hospitals -> book a token -> QR check-in

Plus the reception console and the host admin flows. These run against the
FastAPI app with a TestClient, so no server needs to be started.
"""

from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import models as m
from app.db import Base, SessionLocal, engine
from app.main import app


@pytest.fixture()
def api():
    """A rebuilt database plus a committed set of demo rows.

    Rows are committed, not flushed, because each request opens its own
    session through the get_db dependency.
    """
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        near = m.Hospital(
            name="Government General Hospital, Park Town",
            kind="GOVERNMENT", city="Chennai", district="Chennai",
            address="Park Town", phone="044-0000 0001",
            latitude=13.0827, longitude=80.2785,
            registration_status=m.REGISTRATION_APPROVED,
            reception_online=True, reception_pin="1234",
        )
        far = m.Hospital(
            name="Government Hospital, Tambaram",
            kind="GOVERNMENT", city="Chennai", district="Chengalpattu",
            address="Gandhi Road", phone="044-0000 0002",
            latitude=12.9249, longitude=80.1000,
            registration_status=m.REGISTRATION_APPROVED,
            reception_online=True, reception_pin="1234",
        )
        private = m.Hospital(
            name="Vaigai Multispeciality Hospital",
            kind="PRIVATE", city="Chennai", district="Chennai",
            latitude=13.0850, longitude=80.2150,
            registration_status=m.REGISTRATION_APPROVED,
            reception_online=True, reception_pin="1234",
        )
        pending = m.Hospital(
            name="Thamarai Speciality Clinic",
            kind="PRIVATE", city="Chennai", district="Chennai",
            latitude=12.9790, longitude=80.2200,
            registration_status=m.REGISTRATION_PENDING,
            reception_online=False, reception_pin="1234",
        )
        db.add_all([near, far, private, pending])
        db.flush()

        for hospital, busy in ((near, 12), (far, 2), (private, 0)):
            department = m.Department(
                hospital_id=hospital.id, code="GENERAL_MEDICINE", name="General Medicine"
            )
            db.add(department)
            db.flush()
            doctor = m.Doctor(
                department_id=department.id,
                name=f"Doctor at {hospital.name[:12]}",
                qualification="MBBS, MD",
                minutes_per_patient=5,
                daily_token_limit=60,
            )
            db.add(doctor)
            db.flush()
            doctor_day = m.DoctorDay(
                doctor_id=doctor.id, day=date.today(), doctor_available=True
            )
            db.add(doctor_day)
            db.flush()
            # Pre-existing counter walk-ins, so queues differ between hospitals.
            from app.core.tokens import issue_token

            for i in range(busy):
                issue_token(db, doctor_day, m.CHANNEL_COUNTER, walk_in_name=f"Walk-in {i + 1}")

        db.commit()
    finally:
        db.close()

    with TestClient(app) as client:
        yield client


def _sign_in(api, phone="9876500001", name="Meena Rajendran") -> str:
    api.post("/api/auth/patient/request-otp", json={"phone": phone, "name": name})
    response = api.post(
        "/api/auth/patient/verify", json={"phone": phone, "otp": "123456", "name": name}
    )
    assert response.status_code == 200, response.text
    return response.json()["token"]


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# --------------------------------------------------------------------------
# The whole demo path
# --------------------------------------------------------------------------


def test_full_demo_path_symptom_to_qr_check_in(api):
    # 1. Patient signs in with a phone number and the demo OTP.
    token = _sign_in(api)

    # 2. Speaks a symptom. The transcript reaches the backend as text.
    triage_response = api.post(
        "/api/triage",
        json={"text": "I have had fever for three days", "language": "en-IN"},
    )
    assert triage_response.status_code == 200, triage_response.text
    triage_body = triage_response.json()
    assert triage_body["blocked"] is False
    assert triage_body["department"] == "GENERAL_MEDICINE"
    assert "does not diagnose" in triage_body["disclaimer"]

    # 3. Searches for nearby hospitals with that department.
    search = api.get(
        "/api/hospitals/search",
        params={
            "latitude": 13.08,
            "longitude": 80.27,
            "department": triage_body["department"],
            "limit": 5,
        },
    )
    assert search.status_code == 200, search.text
    results = search.json()["results"]
    assert len(results) >= 2
    # Ranked by travel + wait, best first.
    totals = [r["total_minutes"] for r in results]
    assert totals == sorted(totals)
    for row in results:
        assert row["total_minutes"] == row["travel_minutes"] + row["wait_minutes"]

    # 4. Books a token with the best-ranked doctor.
    chosen = results[0]
    booking = api.post(
        "/api/tokens/book",
        json={"doctor_id": chosen["doctor"]["id"]},
        headers=_auth(token),
    )
    assert booking.status_code == 200, booking.text
    booked = booking.json()["token"]
    assert booked["status"] == "WAITING"
    assert booked["channel"] == "APP"
    assert booked["number"] == chosen["next_token_number"]
    assert booked["qr_code"].startswith("MQ-")

    # 5. The QR code renders as an SVG the app can show.
    qr = api.get(f"/api/tokens/{booked['id']}/qr.svg")
    assert qr.status_code == 200
    assert qr.headers["content-type"].startswith("image/svg+xml")
    assert b"<svg" in qr.content

    # 6. Checks in at the hospital by scanning that code.
    check_in = api.post("/api/tokens/check-in", json={"qr_code": booked["qr_code"]})
    assert check_in.status_code == 200, check_in.text
    assert check_in.json()["token"]["checked_in_at"] is not None

    # 7. The patient's own view shows the active token.
    me = api.get("/api/me", headers=_auth(token))
    assert me.status_code == 200
    assert me.json()["active_token"]["number"] == booked["number"]
    assert me.json()["patient"]["fair_use"]["app_booking_allowed"] is True


# --------------------------------------------------------------------------
# Danger signs
# --------------------------------------------------------------------------


def test_danger_sign_blocks_booking_and_advises_108(api):
    response = api.post("/api/triage", json={"text": "I have chest pain", "language": "en-IN"})

    assert response.status_code == 200
    body = response.json()
    assert body["blocked"] is True
    assert body["department"] is None
    assert body["emergency_number"] == "108"
    assert "108" in body["advice"]
    assert "CHEST_PAIN" in [s["code"] for s in body["danger_signs"]]


def test_danger_sign_in_tamil_blocks_booking(api):
    response = api.post(
        "/api/triage",
        json={"text": "\u0bae\u0bbe\u0bb0\u0bcd\u0baa\u0bc1 \u0bb5\u0bb2\u0bbf \u0b87\u0bb0\u0bc1\u0b95\u0bcd\u0b95\u0bbf\u0bb1\u0ba4\u0bc1", "language": "ta-IN"},
    )
    body = response.json()
    assert body["blocked"] is True
    assert body["language"] == "ta"


# --------------------------------------------------------------------------
# Search filters
# --------------------------------------------------------------------------


def test_search_filters_by_government_or_private(api):
    params = {"latitude": 13.08, "longitude": 80.27, "limit": 10}

    government = api.get("/api/hospitals/search", params={**params, "kind": "GOVERNMENT"})
    private = api.get("/api/hospitals/search", params={**params, "kind": "PRIVATE"})

    assert {r["hospital"]["kind"] for r in government.json()["results"]} == {"GOVERNMENT"}
    assert {r["hospital"]["kind"] for r in private.json()["results"]} == {"PRIVATE"}


def test_search_filters_by_distance(api):
    near_only = api.get(
        "/api/hospitals/search",
        params={"latitude": 13.08, "longitude": 80.27, "max_distance_km": 5, "limit": 10},
    )
    assert all(r["distance_km"] <= 5 for r in near_only.json()["results"])
    assert len(near_only.json()["results"]) >= 1


def test_search_returns_at_most_five_by_default(api):
    response = api.get(
        "/api/hospitals/search", params={"latitude": 13.08, "longitude": 80.27}
    )
    assert len(response.json()["results"]) <= 5
    assert response.json()["ranked_by"] == "travel_minutes + wait_minutes"


def test_unapproved_hospital_never_appears_in_search(api):
    response = api.get(
        "/api/hospitals/search",
        params={"latitude": 13.0, "longitude": 80.2, "limit": 20},
    )
    names = {r["hospital"]["name"] for r in response.json()["results"]}
    assert "Thamarai Speciality Clinic" not in names


# --------------------------------------------------------------------------
# Shared sequence through the API
# --------------------------------------------------------------------------


def test_app_and_counter_tokens_interleave_through_the_api(api):
    reception = api.post(
        "/api/auth/reception/login", json={"hospital_id": 3, "pin": "1234"}
    )
    assert reception.status_code == 200, reception.text
    reception_token = reception.json()["token"]

    dashboard = api.get("/api/reception/dashboard", headers=_auth(reception_token))
    doctor_id = dashboard.json()["departments"][0]["doctors"][0]["doctor"]["id"]

    # Ten walk-ins from the counter.
    numbers = []
    for i in range(10):
        response = api.post(
            "/api/reception/tokens/counter",
            json={"doctor_id": doctor_id, "walk_in_name": f"Walk-in {i + 1}"},
            headers=_auth(reception_token),
        )
        assert response.status_code == 200, response.text
        numbers.append(response.json()["token"]["number"])
    assert numbers == list(range(1, 11))

    # The app user gets 11.
    patient_token = _sign_in(api, phone="9876500011", name="App User")
    app_booking = api.post(
        "/api/tokens/book", json={"doctor_id": doctor_id}, headers=_auth(patient_token)
    )
    assert app_booking.status_code == 200, app_booking.text
    assert app_booking.json()["token"]["number"] == 11

    # The counter issues 12.
    nxt = api.post(
        "/api/reception/tokens/counter",
        json={"doctor_id": doctor_id, "walk_in_name": "Walk-in 11"},
        headers=_auth(reception_token),
    )
    assert nxt.json()["token"]["number"] == 12


# --------------------------------------------------------------------------
# Reception gating
# --------------------------------------------------------------------------


def test_app_booking_pauses_when_reception_goes_offline(api):
    reception_token = api.post(
        "/api/auth/reception/login", json={"hospital_id": 1, "pin": "1234"}
    ).json()["token"]

    dashboard = api.get("/api/reception/dashboard", headers=_auth(reception_token))
    doctor_id = dashboard.json()["departments"][0]["doctors"][0]["doctor"]["id"]

    offline = api.post(
        "/api/reception/presence", json={"online": False}, headers=_auth(reception_token)
    )
    assert offline.json()["app_booking_open"] is False

    patient_token = _sign_in(api, phone="9876500012", name="Blocked User")
    blocked = api.post(
        "/api/tokens/book", json={"doctor_id": doctor_id}, headers=_auth(patient_token)
    )
    assert blocked.status_code == 409
    assert blocked.json()["detail"]["code"] == "RECEPTION_OFFLINE"

    # The counter is unaffected.
    counter = api.post(
        "/api/reception/tokens/counter",
        json={"doctor_id": doctor_id, "walk_in_name": "Walk-in"},
        headers=_auth(reception_token),
    )
    assert counter.status_code == 200

    # Back online, and booking works again.
    api.post("/api/reception/presence", json={"online": True}, headers=_auth(reception_token))
    allowed = api.post(
        "/api/tokens/book", json={"doctor_id": doctor_id}, headers=_auth(patient_token)
    )
    assert allowed.status_code == 200, allowed.text


def test_reception_cannot_sign_in_to_an_unapproved_hospital(api):
    response = api.post("/api/auth/reception/login", json={"hospital_id": 4, "pin": "1234"})
    assert response.status_code == 403


def test_reception_rejects_a_wrong_pin(api):
    response = api.post("/api/auth/reception/login", json={"hospital_id": 1, "pin": "9999"})
    assert response.status_code == 401


# --------------------------------------------------------------------------
# Reception queue control
# --------------------------------------------------------------------------


def test_reception_serves_the_queue_and_holds_an_absent_patient(api):
    reception_token = api.post(
        "/api/auth/reception/login", json={"hospital_id": 2, "pin": "1234"}
    ).json()["token"]
    dashboard = api.get("/api/reception/dashboard", headers=_auth(reception_token))
    doctor_id = dashboard.json()["departments"][0]["doctors"][0]["doctor"]["id"]

    # Enough patients to see a hold through.
    for i in range(5):
        api.post(
            "/api/reception/tokens/counter",
            json={"doctor_id": doctor_id, "walk_in_name": f"Extra {i}"},
            headers=_auth(reception_token),
        )

    called = api.post(
        "/api/reception/queue/call-next",
        json={"doctor_id": doctor_id, "outcome": "served"},
        headers=_auth(reception_token),
    )
    assert called.status_code == 200, called.text
    first_number = called.json()["called"]["number"]

    absent = api.post(
        "/api/reception/queue/advance",
        json={"doctor_id": doctor_id, "outcome": "absent"},
        headers=_auth(reception_token),
    )
    assert absent.status_code == 200, absent.text
    assert absent.json()["closed"]["status"] == "HELD"
    assert "held for 3 more patients" in absent.json()["message"]
    assert absent.json()["called"]["number"] != first_number

    # Serve three more; the held token returns at the end with its own number.
    for _ in range(3):
        api.post(
            "/api/reception/queue/advance",
            json={"doctor_id": doctor_id, "outcome": "served"},
            headers=_auth(reception_token),
        )

    dashboard = api.get("/api/reception/dashboard", headers=_auth(reception_token))
    queues = dashboard.json()["departments"][0]["doctors"][0]["queue"]
    requeued = [row for row in queues if row["number"] == first_number]
    assert requeued and requeued[0]["times_requeued"] == 1
    assert queues[-1]["number"] == first_number, "the held patient is now last"


def test_reception_crowd_count_accepts_only_an_integer(api):
    reception_token = api.post(
        "/api/auth/reception/login", json={"hospital_id": 1, "pin": "1234"}
    ).json()["token"]

    response = api.post(
        "/api/reception/crowd", json={"count": 23}, headers=_auth(reception_token)
    )
    assert response.status_code == 200
    assert response.json()["crowd_count"] == 23
    assert response.json()["stores_video"] is False

    # The endpoint has no field for image data at all.
    rejected = api.post(
        "/api/reception/crowd",
        json={"count": -1},
        headers=_auth(reception_token),
    )
    assert rejected.status_code == 422


# --------------------------------------------------------------------------
# One active token, and cancellation
# --------------------------------------------------------------------------


def test_second_booking_is_refused_then_allowed_after_cancelling(api):
    token = _sign_in(api, phone="9876500013", name="Single Token User")
    search = api.get(
        "/api/hospitals/search", params={"latitude": 13.08, "longitude": 80.27, "limit": 5}
    )
    doctor_ids = [r["doctor"]["id"] for r in search.json()["results"]]

    first = api.post(
        "/api/tokens/book", json={"doctor_id": doctor_ids[0]}, headers=_auth(token)
    )
    assert first.status_code == 200, first.text

    second = api.post(
        "/api/tokens/book", json={"doctor_id": doctor_ids[1]}, headers=_auth(token)
    )
    assert second.status_code == 409
    assert second.json()["detail"]["code"] == "ACTIVE_TOKEN_EXISTS"

    cancelled = api.post(
        f"/api/tokens/{first.json()['token']['id']}/cancel",
        json={"reason": "PATIENT_ADVANCE_CANCEL"},
        headers=_auth(token),
    )
    assert cancelled.status_code == 200
    assert "no penalty" in cancelled.json()["message"]

    retry = api.post(
        "/api/tokens/book", json={"doctor_id": doctor_ids[1]}, headers=_auth(token)
    )
    assert retry.status_code == 200, retry.text


def test_booking_needs_a_signed_in_patient(api):
    response = api.post("/api/tokens/book", json={"doctor_id": 1})
    assert response.status_code == 401


# --------------------------------------------------------------------------
# Host admin
# --------------------------------------------------------------------------


def test_host_approves_a_pending_private_hospital(api):
    host = api.post("/api/auth/host/login", json={"token": "demo-host-admin-token"})
    assert host.status_code == 200, host.text
    host_token = host.json()["token"]

    pending = api.get("/api/admin/registrations/pending", headers=_auth(host_token))
    assert pending.status_code == 200, pending.text
    names = [h["name"] for h in pending.json()["pending"]]
    assert "Thamarai Speciality Clinic" in names

    private_entry = next(
        h for h in pending.json()["pending"] if h["name"] == "Thamarai Speciality Clinic"
    )
    assert private_entry["requires_verification"] is True
    assert private_entry["verification_checklist"]

    decision = api.post(
        f"/api/admin/registrations/{private_entry['id']}/decide",
        json={"approve": True, "note": "Licence verified"},
        headers=_auth(host_token),
    )
    assert decision.status_code == 200, decision.text
    assert decision.json()["hospital"]["registration_status"] == "APPROVED"

    # Now its reception can sign in, which it could not before.
    login = api.post(
        "/api/auth/reception/login",
        json={"hospital_id": private_entry["id"], "pin": "1234"},
    )
    assert login.status_code == 200


def test_admin_endpoints_reject_an_unauthenticated_caller(api):
    assert api.get("/api/admin/registrations/pending").status_code == 401
    assert api.get("/api/admin/overview").status_code == 401
    assert (
        api.get(
            "/api/admin/overview", headers={"Authorization": "Bearer wrong-token"}
        ).status_code
        == 401
    )


def test_a_hospital_can_apply_and_starts_pending(api):
    response = api.post(
        "/api/admin/registrations",
        json={
            "name": "Government Hospital, Gummidipoondi",
            "kind": "GOVERNMENT",
            "city": "Chennai",
            "district": "Tiruvallur",
            "latitude": 13.408,
            "longitude": 80.108,
            "department_codes": ["GENERAL_MEDICINE", "PAEDIATRICS"],
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["hospital"]["registration_status"] == "PENDING"
    assert len(response.json()["hospital"]["departments"]) == 2

    # Not approved, so it must not be bookable or searchable.
    search = api.get(
        "/api/hospitals/search",
        params={"latitude": 13.408, "longitude": 80.108, "limit": 20},
    )
    names = {r["hospital"]["name"] for r in search.json()["results"]}
    assert "Government Hospital, Gummidipoondi" not in names


# --------------------------------------------------------------------------
# Meta
# --------------------------------------------------------------------------


def test_meta_declares_simulated_data_and_the_speech_seam(api):
    body = api.get("/api/meta").json()

    assert body["simulated_data"] is True
    assert "simulated" in body["simulated_data_notice"].lower()
    assert body["speech"]["backend"] in ("browser", "cloud", "ondevice")
    assert "one interface" in body["speech"]["note"]
    assert body["rules"]["alert_when_tokens_ahead"] == 5
    assert body["rules"]["absent_hold_patients"] == 3
    assert body["rules"]["missed_days_limit"] == 3
    assert body["rules"]["counter_booking_always_open"] is True


def test_health_endpoint(api):
    assert api.get("/api/health").json()["status"] == "ok"


def test_an_alert_goes_stale_when_its_token_closes(api):
    """Regression: a "please reach the hospital now" alert outlived its token.

    It was still shown as unread after the patient cancelled and booked
    elsewhere, naming the wrong hospital.
    """
    token = _sign_in(api, phone="9876500014", name="Alert User")
    search = api.get(
        "/api/hospitals/search", params={"latitude": 13.08, "longitude": 80.27, "limit": 5}
    )
    doctor_id = search.json()["results"][0]["doctor"]["id"]
    booked = api.post("/api/tokens/book", json={"doctor_id": doctor_id}, headers=_auth(token))
    assert booked.status_code == 200, booked.text
    token_id = booked.json()["token"]["id"]

    # The fixture's queue is too long to trigger the five-ahead alert, so
    # write the alert the queue engine would have written.
    db = SessionLocal()
    try:
        patient_id = db.get(m.Token, token_id).patient_id
        db.add(m.Notification(
            patient_id=patient_id, token_id=token_id, kind="QUEUE_NEARLY_UP",
            message="3 patients ahead of you. Please reach the hospital now.",
        ))
        db.commit()
    finally:
        db.close()

    before = api.get("/api/me/notifications", headers=_auth(token)).json()
    mine = [n for n in before["notifications"] if n["token_id"] == token_id]
    assert mine
    assert all(not n["read"] and not n["stale"] for n in mine)
    assert before["unread"] >= 1

    api.post(
        f"/api/tokens/{token_id}/cancel",
        json={"reason": "PATIENT_ADVANCE_CANCEL"},
        headers=_auth(token),
    )

    after = api.get("/api/me/notifications", headers=_auth(token)).json()
    mine = [n for n in after["notifications"] if n["token_id"] == token_id]
    assert mine and all(n["read"] and n["stale"] for n in mine)
    assert after["unread"] == 0


def test_cors_allows_a_deployed_site_matching_the_pattern(monkeypatch):
    """The three sites are separate origins; a pattern admits all of them."""
    import importlib

    import app.config as config
    import app.main as main

    monkeypatch.setenv("MEDIQUEUE_CORS_ORIGIN_REGEX", r"^https://mediqueue-ai-[a-z0-9-]+\.onrender\.com$")
    config.get_settings.cache_clear()
    try:
        fresh = importlib.reload(main)
        with TestClient(fresh.app) as client:
            def preflight(origin):
                return client.options(
                    "/api/health",
                    headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
                )

            ok = preflight("https://mediqueue-ai-reception-x1y2.onrender.com")
            assert ok.headers.get("access-control-allow-origin") == "https://mediqueue-ai-reception-x1y2.onrender.com"
            android = preflight("https://localhost")
            assert android.headers.get("access-control-allow-origin") == "https://localhost"
            bad = preflight("https://evil.example.com")
            assert "access-control-allow-origin" not in bad.headers
    finally:
        monkeypatch.delenv("MEDIQUEUE_CORS_ORIGIN_REGEX", raising=False)
        config.get_settings.cache_clear()
        importlib.reload(main)


def _book_first_result(api, phone, name):
    token = _sign_in(api, phone=phone, name=name)
    row = api.get(
        "/api/hospitals/search", params={"latitude": 13.08, "longitude": 80.27, "limit": 5}
    ).json()["results"][0]
    booked = api.post(
        "/api/tokens/book", json={"doctor_id": row["doctor"]["id"]}, headers=_auth(token)
    )
    assert booked.status_code == 200, booked.text
    return row, booked.json()["token"]


def _desk(api, hospital_id):
    response = api.post(
        "/api/auth/reception/login", json={"hospital_id": hospital_id, "pin": "1234"}
    )
    assert response.status_code == 200, response.text
    return _auth(response.json()["token"])


def test_desk_scan_checks_in_and_says_who_arrived(api):
    row, booked = _book_first_result(api, "9876500021", "Scan Patient")
    desk = _desk(api, row["hospital"]["id"])

    scanned = api.post("/api/reception/check-in", json={"qr_code": booked["qr_code"]}, headers=desk)
    assert scanned.status_code == 200, scanned.text
    body = scanned.json()
    assert body["patient_name"] == "Scan Patient"
    assert body["already_checked_in"] is False
    assert body["token"]["number"] == booked["number"]
    assert body["token"]["checked_in_at"]
    assert body["token"]["department"]["name"]

    again = api.post("/api/reception/check-in", json={"qr_code": booked["qr_code"]}, headers=desk)
    assert again.status_code == 200
    assert again.json()["already_checked_in"] is True


def test_desk_scan_refuses_a_token_from_another_hospital(api):
    row, booked = _book_first_result(api, "9876500022", "Wrong Desk")
    others = [h for h in (1, 2, 3) if h != row["hospital"]["id"]]
    desk = _desk(api, others[0])

    response = api.post("/api/reception/check-in", json={"qr_code": booked["qr_code"]}, headers=desk)
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "WRONG_HOSPITAL"
    assert row["hospital"]["name"] in response.json()["detail"]["message"]


def test_desk_can_check_in_by_doctor_and_number_when_a_screen_will_not_scan(api):
    row, booked = _book_first_result(api, "9876500023", "Typed Number")
    desk = _desk(api, row["hospital"]["id"])

    response = api.post(
        "/api/reception/check-in",
        json={"doctor_id": row["doctor"]["id"], "number": booked["number"]},
        headers=desk,
    )
    assert response.status_code == 200, response.text
    assert response.json()["patient_name"] == "Typed Number"


def test_desk_check_in_rejects_unknown_codes_and_empty_requests(api):
    desk = _desk(api, 1)
    unknown = api.post("/api/reception/check-in", json={"qr_code": "MQ-not-a-real-code"}, headers=desk)
    assert unknown.status_code == 404
    empty = api.post("/api/reception/check-in", json={}, headers=desk)
    assert empty.status_code == 422
    anonymous = api.post("/api/reception/check-in", json={"qr_code": "MQ-whatever"})
    assert anonymous.status_code == 401


# --- hospital directory: search by name, area or department ----------------


def test_directory_lists_every_approved_hospital_and_hides_pending_ones(api):
    body = api.get("/api/hospitals/directory").json()
    names = [h["name"] for h in body["results"]]
    assert "Thamarai Speciality Clinic" not in names  # still awaiting approval
    assert len(names) == body["count"] >= 3
    first = body["results"][0]
    assert {"departments", "departments_open_today", "shortest_wait_minutes", "doctors_listed"} <= first.keys()
    assert first["distance_km"] is None  # no location given


def test_directory_finds_a_hospital_by_name_area_and_department(api):
    by_name = api.get("/api/hospitals/directory", params={"q": "tambaram"}).json()["results"]
    assert [h["name"] for h in by_name] == ["Government Hospital, Tambaram"]

    by_area = api.get("/api/hospitals/directory", params={"q": "Park town"}).json()["results"]
    assert by_area[0]["name"] == "Government General Hospital, Park Town"

    by_department = api.get("/api/hospitals/directory", params={"q": "general med"}).json()["results"]
    assert by_department, "a department word should find the hospitals that have it"
    assert all(h["matched_departments"] == ["General Medicine"] for h in by_department)

    assert api.get("/api/hospitals/directory", params={"q": "zzzz"}).json()["count"] == 0


def test_directory_sorts_by_distance_and_filters_by_kind(api):
    near_park_town = {"latitude": 13.0827, "longitude": 80.2785}
    results = api.get("/api/hospitals/directory", params=near_park_town).json()["results"]
    distances = [h["distance_km"] for h in results]
    assert distances == sorted(distances)
    assert results[0]["name"] == "Government General Hospital, Park Town"
    assert results[0]["travel_minutes"] >= 1

    private = api.get("/api/hospitals/directory", params={"kind": "PRIVATE"}).json()["results"]
    assert private and all(h["kind"] == "PRIVATE" for h in private)


# --- always-on demo: fresh simulated data each day -------------------------


def test_demo_data_is_rebuilt_once_on_a_new_day(api):
    from datetime import timedelta

    from app.core import demo_refresh

    today = date.today()
    demo_refresh.mark_seeded(today - timedelta(days=1))
    try:
        assert demo_refresh.refresh_if_new_day(today) is True
        assert demo_refresh.seeded_day() == today
        # Same day again: nothing to do.
        assert demo_refresh.refresh_if_new_day(today) is False
        # The rebuilt demo has today's hospitals and live queues.
        results = api.get("/api/hospitals/directory").json()["results"]
        assert len(results) >= 10
    finally:
        demo_refresh.mark_seeded(None)


def test_health_reports_whether_daily_reseed_is_on(api):
    body = api.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["demo_daily_reseed"] is False  # off unless the demo host turns it on


def test_first_request_of_a_new_day_refreshes_the_demo_when_switched_on(api, monkeypatch):
    from datetime import timedelta

    from app import main
    from app.core import demo_refresh

    monkeypatch.setattr(main.settings, "demo_daily_reseed", True)
    demo_refresh.mark_seeded(date.today() - timedelta(days=1))
    try:
        body = api.get("/api/health").json()
        assert body["demo_daily_reseed"] is True
        assert body["demo_data_day"] == date.today().isoformat()
    finally:
        demo_refresh.mark_seeded(None)
