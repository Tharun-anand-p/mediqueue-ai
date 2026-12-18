"""Application settings, read from the environment (and .env when present)."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

# Repository root is two levels up from this file: backend/app/config.py
BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent

# Load .env from the repo root if it exists, then from backend/ as a fallback.
for candidate in (REPO_ROOT / ".env", BACKEND_DIR / ".env"):
    if candidate.exists():
        load_dotenv(candidate, override=False)


class Settings:
    """Plain settings object. Deliberately simple so the prototype has no
    surprising start-up failures when an env var is missing."""

    def __init__(self) -> None:
        self.db_url: str = os.getenv(
            "MEDIQUEUE_DB_URL", f"sqlite:///{(BACKEND_DIR / 'mediqueue.db').as_posix()}"
        )
        # Who may call the API from a browser. The three dev servers proxy
        # /api, so locally this hardly matters; deployed, the patient,
        # reception and host sites are three different origins, and the
        # Android app's WebView calls from https://localhost.
        raw_origins = os.getenv(
            "MEDIQUEUE_CORS_ORIGINS",
            "http://localhost:5173,http://localhost:5174,http://localhost:5175,"
            "http://127.0.0.1:5173,http://localhost:4173,https://localhost",
        )
        self.cors_origins: list[str] = [o.strip() for o in raw_origins.split(",") if o.strip()]
        # Optional pattern, e.g. ^https://mediqueue-ai-[a-z0-9-]+\.onrender\.com$ so a
        # host that adds a random suffix to a service name still matches.
        self.cors_origin_regex: str | None = os.getenv("MEDIQUEUE_CORS_ORIGIN_REGEX") or None
        self.admin_token: str = os.getenv("MEDIQUEUE_ADMIN_TOKEN", "demo-host-admin-token")

        # Speech-to-text backend: "browser" | "cloud" | "ondevice"
        self.stt_backend: str = os.getenv("MEDIQUEUE_STT_BACKEND", "browser").strip().lower()
        self.stt_api_key: str = os.getenv("MEDIQUEUE_STT_API_KEY", "")
        self.stt_region: str = os.getenv("MEDIQUEUE_STT_REGION", "")

        self.crowd_camera_index: int = int(os.getenv("MEDIQUEUE_CROWD_CAMERA_INDEX", "0"))

        # Public demo only: rebuild the simulated data on the first request of
        # each new day (app/core/demo_refresh.py). Never on for real data.
        self.demo_daily_reseed: bool = os.getenv("MEDIQUEUE_DEMO_DAILY_RESEED", "").strip().lower() in {
            "1",
            "true",
            "yes",
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
