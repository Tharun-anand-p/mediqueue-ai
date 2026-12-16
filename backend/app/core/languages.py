# -*- coding: utf-8 -*-
"""The six languages MediQueue AI understands, in one place.

Everything that needs to know about a language reads it from here: the triage
tables, the speech recogniser, the API's ``/api/triage/config`` response and,
through that endpoint, the web app's language picker. Adding a seventh
language means adding one entry here and one column to the triage tables.

``speech_tag`` is the BCP-47 tag handed to the speech recogniser. ``script``
is the Unicode block used to detect which language the patient typed in.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Language:
    code: str
    #: English name, for logs and the hospital-facing side.
    name: str
    #: The language's own name, for the patient-facing picker.
    native_name: str
    #: BCP-47 tag for the speech recogniser.
    speech_tag: str
    #: Unicode range that identifies the script, or None for Latin.
    script_range: tuple[str, str] | None


LANGUAGES: tuple[Language, ...] = (
    Language("en", "English", "English", "en-IN", None),
    Language("ta", "Tamil", "தமிழ்", "ta-IN", ("஀", "௿")),
    Language("ml", "Malayalam", "മലയാളം", "ml-IN", ("ഀ", "ൿ")),
    Language("kn", "Kannada", "ಕನ್ನಡ", "kn-IN", ("ಀ", "೿")),
    Language("te", "Telugu", "తెలుగు", "te-IN", ("ఀ", "౿")),
    Language("hi", "Hindi", "हिन्दी", "hi-IN", ("ऀ", "ॿ")),
)

#: Language codes in picker order.
LANGUAGE_CODES: tuple[str, ...] = tuple(l.code for l in LANGUAGES)

#: Every code except English, i.e. the ones written in their own script.
INDIC_CODES: tuple[str, ...] = tuple(l.code for l in LANGUAGES if l.script_range)

BY_CODE: dict[str, Language] = {l.code: l for l in LANGUAGES}

#: BCP-47 tags the speech recogniser accepts.
SPEECH_TAGS: dict[str, str] = {l.code: l.speech_tag for l in LANGUAGES}

DEFAULT_LANGUAGE = "en"


def detect_language(text: str) -> str:
    """Which language the text is written in, from its script.

    Script detection, not language identification: Devanagari means Hindi here
    because Hindi is the only Devanagari language in the list. The result only
    decides which language we reply in, never which department is chosen, so a
    wrong guess costs a translation and nothing clinical.
    """
    for ch in text or "":
        for lang in LANGUAGES:
            if lang.script_range and lang.script_range[0] <= ch <= lang.script_range[1]:
                return lang.code
    return DEFAULT_LANGUAGE


def normalise_code(code: str | None) -> str:
    """Accept 'ta', 'ta-IN', 'TA_in' and so on; fall back to English."""
    if not code:
        return DEFAULT_LANGUAGE
    head = str(code).replace("_", "-").split("-")[0].strip().lower()
    return head if head in BY_CODE else DEFAULT_LANGUAGE


def as_dicts() -> list[dict]:
    """The picker payload the web app renders."""
    return [
        {
            "code": l.code,
            "name": l.name,
            "native_name": l.native_name,
            "speech_tag": l.speech_tag,
        }
        for l in LANGUAGES
    ]
