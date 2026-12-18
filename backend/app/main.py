"""MediQueue AI backend.

    uvicorn app.main:app --reload

Interactive API docs at http://127.0.0.1:8000/docs
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date as date_cls

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.core import demo_refresh, fairuse, speech, triage
from app.core import ranking
from app.core import tokens as token_engine
from app.core.errors import DomainError
from app.db import init_db
from app.routers import admin, auth, hospitals, reception, tokens as token_routes
from app.routers import triage as triage_routes

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Create the tables on start-up so a fresh clone just works."""
    init_db()
    if settings.demo_daily_reseed:
        # The start command has just seeded today's data.
        demo_refresh.mark_seeded(date_cls.today())
    yield


app = FastAPI(
    lifespan=lifespan,
    title="MediQueue AI",
    description=(
        "Smart queue and hospital finder for government hospitals.\n\n"
        "**All hospital data served by this prototype is simulated.** Hospital "
        "names and coordinates are real public facilities so the ranking can be "
        "tested against a real map; every queue number, doctor, patient and "
        "crowd count is invented for the demo."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def fresh_demo_day(request: Request, call_next):
    """On the public demo, the first request of a new day reseeds the data."""
    if settings.demo_daily_reseed and request.method != "OPTIONS":
        await run_in_threadpool(demo_refresh.refresh_if_new_day)
    return await call_next(request)


@app.exception_handler(DomainError)
async def domain_error_handler(_request: Request, exc: DomainError) -> JSONResponse:
    """Turn a product rule into a clean JSON error the frontend can switch on."""
    return JSONResponse(status_code=exc.status, content={"detail": exc.to_dict()})


app.include_router(auth.router)
app.include_router(triage_routes.router)
app.include_router(hospitals.router)
app.include_router(token_routes.router)
app.include_router(reception.router)
app.include_router(admin.router)


@app.get("/api/health", tags=["meta"])
def health() -> dict:
    seeded = demo_refresh.seeded_day()
    return {
        "status": "ok",
        "day": date_cls.today().isoformat(),
        "demo_daily_reseed": settings.demo_daily_reseed,
        "demo_data_day": seeded.isoformat() if seeded else None,
    }


@app.get("/api/meta", tags=["meta"])
def meta() -> dict:
    """Everything the frontend needs to describe the system to the user."""
    return {
        "app": "MediQueue AI",
        "tagline": "Smart queue and hospital finder for government hospitals",
        "simulated_data": True,
        "simulated_data_notice": (
            "Demo data. Hospital names and locations are real public facilities; "
            "all queue numbers, doctors, patients and crowd counts are simulated."
        ),
        "speech": speech.describe_backend(),
        "emergency_number": triage.EMERGENCY_NUMBER,
        "triage_disclaimer": triage.DISCLAIMER,
        "rules": {
            "alert_when_tokens_ahead": token_engine.ALERT_TOKENS_AHEAD,
            "absent_hold_patients": token_engine.ABSENT_HOLD_PATIENTS,
            "missed_days_limit": fairuse.MISSED_DAYS_LIMIT,
            "missed_window_months": fairuse.MISSED_WINDOW_MONTHS,
            "suspension_months": fairuse.SUSPENSION_MONTHS,
            "one_active_token_per_patient": True,
            "counter_booking_always_open": True,
            "app_booking_pauses_when_reception_offline": True,
            "no_penalty_reasons": [
                "advance cancellation",
                "doctor absence",
                "system fault",
            ],
        },
        "search": {
            "results_shown": ranking.DEFAULT_RESULT_COUNT,
            "ranked_by": "travel_minutes + wait_minutes",
            "average_speed_kmph": ranking.AVERAGE_SPEED_KMPH,
            "road_detour_factor": ranking.ROAD_DETOUR_FACTOR,
        },
        "demo": {
            "patient_otp": "123456",
            "reception_pin": "1234",
            "patient_phones": [
                {"phone": "9876500001", "name": "Meena Rajendran", "note": "verified, no active token"},
                {"phone": "9876500003", "name": "Sunita Devi", "note": "holds a token, already checked in"},
                {"phone": "9876500004", "name": "Karthik Subramanian", "note": "holds a token, not arrived"},
                {"phone": "9876500008", "name": "Gopal Krishnan", "note": "app booking suspended by fair use"},
            ],
        },
    }
