# -*- coding: utf-8 -*-
"""Choosing between the speech recogniser's competing guesses.

A recogniser returns a ranked list of readings, and for medical words its top
reading is often wrong. These tests pin the two rules in
:func:`app.core.triage.triage_best_of`: a danger sign in *any* reading blocks
the booking, and otherwise the reading that matches the symptom table most
strongly wins.
"""

import pytest
from fastapi.testclient import TestClient

from app.core import languages
from app.core.triage import triage, triage_best_of
from app.main import app


@pytest.fixture()
def client():
    """Triage is pure: it reads no tables, so no database is needed here."""
    with TestClient(app) as test_client:
        yield test_client


class TestPickingTheBestReading:
    def test_a_misheard_first_guess_loses_to_a_better_one(self):
        result = triage_best_of(
            ["I have favour for three days", "I have fever for three days"]
        )
        assert result["department"] == "GENERAL_MEDICINE"
        assert result["chosen_alternative"] == 1
        assert result["transcript"] == "I have fever for three days"

    def test_the_recognisers_own_first_guess_wins_a_tie(self):
        result = triage_best_of(["my tooth is paining", "my teeth are paining"])
        assert result["department"] == "DENTAL"
        assert result["chosen_alternative"] == 0

    def test_every_reading_considered_is_reported_back(self):
        result = triage_best_of(["knee pain", "need pain"])
        assert result["considered"] == ["knee pain", "need pain"]

    def test_a_single_reading_behaves_exactly_like_plain_triage(self):
        once = triage("my ear is paining")
        best = triage_best_of(["my ear is paining"])
        assert best["department"] == once["department"]
        assert best["confidence"] == once["confidence"]

    def test_empty_input_falls_back_instead_of_crashing(self):
        result = triage_best_of([])
        assert result["department"] == "GENERAL_MEDICINE"
        assert result["confidence"] == "fallback"

    def test_blank_strings_are_ignored(self):
        result = triage_best_of(["", "   ", "stomach pain"])
        assert result["department"] == "GASTROENTEROLOGY"


class TestSafetyBeatsRanking:
    """A red flag in any reading blocks, even a low-ranked one."""

    def test_a_danger_sign_ranked_last_still_blocks(self):
        result = triage_best_of(
            ["just pain since morning", "chest pain since morning"]
        )
        assert result["blocked"] is True
        assert "CHEST_PAIN" in [d["code"] for d in result["danger_signs"]]
        assert result["department"] is None

    def test_a_danger_sign_beats_a_strongly_matched_safe_reading(self):
        # The safe reading scores well; the risky one must still win.
        result = triage_best_of(
            ["knee pain and back pain and joint pain", "I cannot breathe"]
        )
        assert result["blocked"] is True
        assert "BREATHING_DIFFICULTY" in [d["code"] for d in result["danger_signs"]]

    @pytest.mark.parametrize("lang", languages.LANGUAGE_CODES)
    def test_a_danger_sign_blocks_in_every_language(self, lang):
        risky = {
            "en": "chest pain",
            "ta": "நெஞ்சு வலி",
            "ml": "നെഞ്ചുവേദന",
            "kn": "ಎದೆನೋವು",
            "te": "ఛాతీ నొప్పి",
            "hi": "सीने में दर्द",
        }[lang]
        result = triage_best_of(["some harmless words", risky], language=lang)
        assert result["blocked"] is True
        assert result["advice"]
        assert "108" in result["call_label"]


class TestTheApiAcceptsAlternatives:
    def test_posting_alternatives_improves_the_match(self, client):
        response = client.post(
            "/api/triage",
            json={
                "text": "I have favour for three days",
                "language": "en-IN",
                "alternatives": ["I have fever for three days"],
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert body["department"] == "GENERAL_MEDICINE"
        assert body["considered"] == [
            "I have favour for three days",
            "I have fever for three days",
        ]

    def test_an_alternative_carrying_a_danger_sign_blocks_over_http(self, client):
        response = client.post(
            "/api/triage",
            json={
                "text": "pain since morning",
                "language": "en-IN",
                "alternatives": ["chest pain since morning"],
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert body["blocked"] is True
        assert body["department"] is None

    def test_alternatives_are_optional(self, client):
        response = client.post(
            "/api/triage", json={"text": "tooth pain", "language": "en-IN"}
        )
        assert response.status_code == 200
        assert response.json()["department"] == "DENTAL"

    def test_the_config_advertises_all_six_languages(self, client):
        body = client.get("/api/triage/config").json()
        codes = [lang["code"] for lang in body["languages"]]
        assert codes == list(languages.LANGUAGE_CODES)
        assert len(codes) == 6
        for lang in body["languages"]:
            assert lang["native_name"]
            assert lang["speech_tag"].endswith("-IN")
        # The speech engine must offer a tag for each of them.
        tags = set(body["speech"]["supported_languages"])
        assert tags == {lang["speech_tag"] for lang in body["languages"]}
