"""Voice and text symptom search."""

from __future__ import annotations

from fastapi import APIRouter

from app import schemas
from app.core import languages, speech, triage

router = APIRouter(prefix="/api/triage", tags=["triage"])


@router.get("/config")
def triage_config() -> dict:
    """What the voice search UI needs to configure itself."""
    return {
        "speech": speech.describe_backend(),
        "departments": [
            {"code": d.code, "name": d.name, "description": d.description}
            for d in triage.DEPARTMENTS.values()
        ],
        "languages": languages.as_dicts(),
        "default_language": languages.DEFAULT_LANGUAGE,
        "emergency_number": triage.EMERGENCY_NUMBER,
        "disclaimer": triage.DISCLAIMER,
        "disclaimers": triage.DISCLAIMERS,
        "department_names": triage.DEPARTMENT_NAMES,
        "examples": [
            {"language": "en", "text": "I have had fever for three days"},
            {"language": "ta", "text": "மூன்று நாட்களாக காய்ச்சல் இருக்கிறது"},
            {"language": "ml", "text": "മൂന്ന് ദിവസമായി പനി ഉണ്ട്"},
            {"language": "kn", "text": "ಮೂರು ದಿನಗಳಿಂದ ಜ್ವರ ಇದೆ"},
            {"language": "te", "text": "మూడు రోజులుగా జ్వరం ఉంది"},
            {"language": "hi", "text": "तीन दिन से बुखार है"},
        ],
    }


@router.post("")
def run_triage(body: schemas.TriageRequest) -> dict:
    """Turn what the patient said into a department, or block on a danger sign.

    The transcript arrives as text. Where it came from - the browser's Web
    Speech API, a cloud provider or an on-device model - is decided entirely
    inside app/core/speech.py.
    """
    recognizer = speech.get_recognizer()
    transcript = recognizer.accept_text(body.text, body.language)
    candidates = [transcript.text] + [
        recognizer.accept_text(alt, body.language).text
        for alt in body.alternatives[:8]
    ]

    result = triage.triage_best_of(
        candidates, language=languages.normalise_code(body.language)
    )
    result["speech"] = {
        "engine": transcript.engine,
        "on_device": transcript.on_device,
        "language": transcript.language,
    }
    return result
