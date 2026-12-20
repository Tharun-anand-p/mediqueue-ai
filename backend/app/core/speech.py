"""Speech to text, behind one swappable interface.

This is the seam the project notes call out. Everything else in MediQueue AI
asks for a ``SpeechRecognizer`` and gets a transcript back; nothing else knows
or cares where the transcript came from.

Three backends, chosen by ``MEDIQUEUE_STT_BACKEND``:

``browser``   The Web Speech API runs in the patient's browser. The backend
              only ever receives finished text. This is the prototype default:
              no key, and no audio reaches our server. The browser itself may
              use its vendor's cloud (Chrome uses Google's), so this is not
              claimed as on-device.
``cloud``     Audio is sent to a cloud provider. This is what the project
              abstract specifies for the prototype.
``ondevice``  The seam for running a speech model on the device itself, which
              on a Snapdragon machine would mean the Hexagon NPU. Not
              implemented here; see ``OnDeviceSpeechRecognizer`` below for
              exactly what a drop-in would have to provide.

Swapping cloud for on-device is a change to this one file plus one environment
variable. No router, no component and no database column refers to a provider.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable

from app.config import get_settings
from app.core.errors import DomainError
from app.core.languages import LANGUAGES as _LANGUAGES

#: Languages the patient app offers. BCP-47 tags, as the Web Speech API wants.
#: Derived from the one language table in app/core/languages.py, so the
#: recogniser and the triage tables cannot drift apart.
SUPPORTED_LANGUAGES: dict[str, str] = {
    lang.speech_tag: lang.name for lang in _LANGUAGES
}

DEFAULT_LANGUAGE = "en-IN"


@dataclass(frozen=True)
class Transcript:
    """What every backend returns, whatever it is underneath."""

    text: str
    language: str
    confidence: float | None = None
    #: Which backend produced this, for the UI badge and for debugging.
    engine: str = "unknown"
    #: True when the audio never left the patient's device.
    on_device: bool = False


@runtime_checkable
class SpeechRecognizer(Protocol):
    """The whole interface. Implement this and the app works unchanged."""

    name: str
    on_device: bool

    def transcribe(self, audio: bytes, language: str = DEFAULT_LANGUAGE) -> Transcript:
        """Turn spoken audio into text."""
        ...

    def accept_text(self, text: str, language: str = DEFAULT_LANGUAGE) -> Transcript:
        """Accept a transcript produced somewhere else (e.g. in the browser)."""
        ...


# --------------------------------------------------------------------------
# Browser backend: the prototype default
# --------------------------------------------------------------------------


class BrowserSpeechRecognizer:
    """The browser did the recognising; this just validates and labels it.

    Chosen as the prototype default because it needs no API key and no audio
    ever reaches our server.
    """

    name = "browser-web-speech-api"
    on_device = False  # Chrome and Android may recognise in Google's cloud

    def transcribe(self, audio: bytes, language: str = DEFAULT_LANGUAGE) -> Transcript:
        raise DomainError(
            "STT_BACKEND_TAKES_NO_AUDIO",
            "The browser backend recognises speech in the browser. "
            "Send the transcript text, not audio.",
            status=400,
        )

    def accept_text(self, text: str, language: str = DEFAULT_LANGUAGE) -> Transcript:
        cleaned = (text or "").strip()
        if not cleaned:
            raise DomainError("EMPTY_TRANSCRIPT", "Nothing was heard. Please speak again.", 400)
        return Transcript(
            text=cleaned,
            language=language,
            confidence=None,
            engine=self.name,
            on_device=self.on_device,
        )


# --------------------------------------------------------------------------
# Cloud backend: what the abstract specifies
# --------------------------------------------------------------------------


class CloudSpeechRecognizer:
    """Send audio to a cloud speech provider.

    Left as an explicit, clearly-marked integration point rather than a half
    implementation against a provider nobody has credentials for. The call site
    and the data flow are real; only the HTTP request is missing, and the error
    below says exactly what to add.
    """

    name = "cloud-stt"
    on_device = False

    def __init__(self, api_key: str = "", region: str = "") -> None:
        self.api_key = api_key
        self.region = region

    def transcribe(self, audio: bytes, language: str = DEFAULT_LANGUAGE) -> Transcript:
        if not self.api_key:
            raise DomainError(
                "STT_NOT_CONFIGURED",
                "Cloud speech recognition needs MEDIQUEUE_STT_API_KEY in .env. "
                "Set MEDIQUEUE_STT_BACKEND=browser to use in-browser recognition instead.",
                status=503,
            )
        raise DomainError(
            "STT_NOT_IMPLEMENTED",
            "Add the provider's HTTP call in CloudSpeechRecognizer.transcribe. "
            "It receives audio bytes and must return a Transcript.",
            status=501,
        )

    def accept_text(self, text: str, language: str = DEFAULT_LANGUAGE) -> Transcript:
        cleaned = (text or "").strip()
        if not cleaned:
            raise DomainError("EMPTY_TRANSCRIPT", "Nothing was heard. Please speak again.", 400)
        return Transcript(cleaned, language, None, self.name, self.on_device)


# --------------------------------------------------------------------------
# On-device backend: the Hexagon NPU seam
# --------------------------------------------------------------------------


class OnDeviceSpeechRecognizer:
    """Run a speech model on the device, e.g. on a Snapdragon Hexagon NPU.

    Not implemented in this prototype: the abstract specifies cloud speech
    recognition, and that decision was made deliberately. This class exists so
    the swap is a one-file change rather than a refactor.

    A drop-in replacement needs to:

    1. Load a quantised model (for example Whisper-small INT8) through the
       Qualcomm AI Engine Direct / QNN execution provider.
    2. Accept 16 kHz mono PCM in ``transcribe`` and return a ``Transcript``
       with ``on_device=True``.
    3. Handle every tag in SUPPORTED_LANGUAGES, which is what the patient
       app offers.

    Nothing else in the codebase changes: set MEDIQUEUE_STT_BACKEND=ondevice.
    """

    name = "ondevice-hexagon-npu"
    on_device = True

    def transcribe(self, audio: bytes, language: str = DEFAULT_LANGUAGE) -> Transcript:
        raise DomainError(
            "STT_NOT_IMPLEMENTED",
            "On-device speech recognition is a documented seam, not a built feature. "
            "See OnDeviceSpeechRecognizer in app/core/speech.py.",
            status=501,
        )

    def accept_text(self, text: str, language: str = DEFAULT_LANGUAGE) -> Transcript:
        cleaned = (text or "").strip()
        if not cleaned:
            raise DomainError("EMPTY_TRANSCRIPT", "Nothing was heard. Please speak again.", 400)
        return Transcript(cleaned, language, None, self.name, self.on_device)


# --------------------------------------------------------------------------
# Factory
# --------------------------------------------------------------------------

_BACKENDS = {
    "browser": BrowserSpeechRecognizer,
    "cloud": CloudSpeechRecognizer,
    "ondevice": OnDeviceSpeechRecognizer,
}


def get_recognizer(backend: str | None = None) -> SpeechRecognizer:
    """Build the configured recogniser. The only place a backend is chosen."""
    settings = get_settings()
    key = (backend or settings.stt_backend or "browser").strip().lower()
    cls = _BACKENDS.get(key)
    if cls is None:
        raise DomainError(
            "UNKNOWN_STT_BACKEND",
            f"MEDIQUEUE_STT_BACKEND={key!r} is not one of {sorted(_BACKENDS)}.",
            status=500,
        )
    if cls is CloudSpeechRecognizer:
        return cls(api_key=settings.stt_api_key, region=settings.stt_region)
    return cls()


def describe_backend() -> dict:
    """What the frontend shows on its speech badge."""
    recognizer = get_recognizer()
    return {
        "backend": get_settings().stt_backend,
        "engine": recognizer.name,
        "on_device": recognizer.on_device,
        "supported_languages": SUPPORTED_LANGUAGES,
        "default_language": DEFAULT_LANGUAGE,
        "note": (
            "Speech recognition sits behind one interface in app/core/speech.py. "
            "Swapping cloud recognition for an on-device model on the Hexagon NPU "
            "is a change to that single file plus one environment variable."
        ),
    }
