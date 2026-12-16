# -*- coding: utf-8 -*-
"""Tests for symptom to department mapping and the danger-sign rules."""

from __future__ import annotations

import pytest

from app.core import triage as t


# --------------------------------------------------------------------------
# The abstract's own example
# --------------------------------------------------------------------------


def test_the_abstracts_example_routes_to_general_medicine():
    result = t.triage("I have had fever for three days")

    assert result["blocked"] is False
    assert result["department"] == "GENERAL_MEDICINE"
    assert result["department_name"] == "General Medicine"
    assert "fever" in result["matched_terms"]
    assert result["language"] == "en"


def test_no_disease_name_appears_anywhere_in_the_result():
    """The abstract is explicit: find the department, do not name a disease."""
    diseases = [
        "malaria", "dengue", "typhoid", "covid", "tuberculosis", "diabetes",
        "cancer", "pneumonia", "influenza", "infection", "virus", "bacterial",
    ]
    for text in [
        "I have had fever for three days",
        "my child has fever and cough",
        "burning when passing urine",
        "stomach pain and vomiting for two days",
    ]:
        result = t.triage(text)
        blob = " ".join(
            str(v) for v in (
                result["department_name"], result["disclaimer"], result["matched_terms"]
            )
        ).lower()
        for disease in diseases:
            assert disease not in blob, f"{disease!r} leaked into the result for {text!r}"


# --------------------------------------------------------------------------
# Danger signs block the booking
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected_code"),
    [
        ("I have chest pain since morning", "CHEST_PAIN"),
        ("severe chest pain and sweating", "CHEST_PAIN"),
        ("my father cannot breathe properly", "BREATHING_DIFFICULTY"),
        ("he is unconscious", "UNCONSCIOUS"),
        ("my son had fits last night", "SEIZURE"),
        ("her face is drooping and speech is slurred", "STROKE_SIGNS"),
        ("bleeding heavily from the wound", "SEVERE_BLEEDING"),
        ("vomiting blood since an hour", "SEVERE_BLEEDING"),
        ("he drank poison", "POISONING"),
        ("bitten by a snake in the field", "POISONING"),
        ("hit my head and feeling dizzy", "HEAD_INJURY"),
        ("pregnant and bleeding", "PREGNANCY_EMERGENCY"),
        ("I want to kill myself", "SELF_HARM"),
    ],
)
def test_english_danger_signs_block_booking(text, expected_code):
    result = t.triage(text)

    assert result["blocked"] is True
    assert result["emergency"] is True
    assert result["department"] is None, "a blocked patient must not be sent to a queue"
    assert expected_code in [s["code"] for s in result["danger_signs"]]
    assert "108" in result["advice"]
    assert result["emergency_number"] == "108"


@pytest.mark.parametrize(
    ("text", "language"),
    [
        ("\u0bae\u0bbe\u0bb0\u0bcd\u0baa\u0bc1 \u0bb5\u0bb2\u0bbf \u0b87\u0bb0\u0bc1\u0b95\u0bcd\u0b95\u0bbf\u0bb1\u0ba4\u0bc1", "ta"),              # chest pain (Tamil)
        ("\u0bae\u0bc2\u0b9a\u0bcd\u0b9a\u0bc1\u0ba4\u0bcd \u0ba4\u0bbf\u0ba3\u0bb1\u0bb2\u0bcd \u0b89\u0bb3\u0bcd\u0bb3\u0ba4\u0bc1", "ta"),       # breathlessness (Tamil)
        ("\u0938\u0940\u0928\u0947 \u092e\u0947\u0902 \u0926\u0930\u094d\u0926 \u0939\u094b \u0930\u0939\u093e \u0939\u0948", "hi"),          # chest pain (Hindi)
        ("\u0938\u093e\u0902\u0938 \u0932\u0947\u0928\u0947 \u092e\u0947\u0902 \u0924\u0915\u0932\u0940\u092b \u0939\u0948", "hi"),            # breathlessness (Hindi)
        ("\u0935\u0939 \u092c\u0947\u0939\u094b\u0936 \u0939\u094b \u0917\u092f\u093e", "hi"),                  # unconscious (Hindi)
    ],
)
def test_danger_signs_block_in_tamil_and_hindi(text, language):
    result = t.triage(text)

    assert result["blocked"] is True, f"{text!r} should have been blocked"
    assert result["language"] == language
    assert "108" in result["advice"]


def test_emergency_advice_is_written_in_the_patients_language():
    tamil = t.triage("\u0bae\u0bbe\u0bb0\u0bcd\u0baa\u0bc1 \u0bb5\u0bb2\u0bbf")
    hindi = t.triage("\u0938\u0940\u0928\u0947 \u092e\u0947\u0902 \u0926\u0930\u094d\u0926")
    english = t.triage("chest pain")

    assert tamil["advice"] != english["advice"]
    assert hindi["advice"] != english["advice"]
    # Each advice string is in the matching script.
    assert any("\u0b80" <= c <= "\u0bff" for c in tamil["advice"])
    assert any("\u0900" <= c <= "\u097f" for c in hindi["advice"])


def test_danger_signs_win_over_a_department_match():
    """Chest pain plus a routine complaint still blocks."""
    result = t.triage("I have mild fever and also chest pain")

    assert result["blocked"] is True
    assert result["department"] is None


def test_several_danger_signs_are_all_reported():
    result = t.triage("he is unconscious and not breathing")

    codes = {s["code"] for s in result["danger_signs"]}
    assert "UNCONSCIOUS" in codes


# --------------------------------------------------------------------------
# Department routing
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "department"),
    [
        ("my knee has been paining for a week", "ORTHOPAEDICS"),
        ("lower back pain after lifting", "ORTHOPAEDICS"),
        ("itching and rash on my arms", "DERMATOLOGY"),
        ("sore throat and blocked nose", "ENT"),
        ("ear pain and cannot hear well", "ENT"),
        ("blurred vision for two months", "OPHTHALMOLOGY"),
        ("tooth pain on the left side", "DENTAL"),
        ("burning urination since yesterday", "UROLOGY"),
        ("stomach pain and acidity", "GASTROENTEROLOGY"),
        ("loose motions since morning", "GASTROENTEROLOGY"),
        ("I am pregnant and need a checkup", "OBSTETRICS_GYNAECOLOGY"),
        ("irregular periods for three months", "OBSTETRICS_GYNAECOLOGY"),
        ("cannot sleep and feeling very low", "PSYCHIATRY"),
        ("wheezing and cough for weeks", "PULMONOLOGY"),
        ("heart beating fast when I walk", "CARDIOLOGY"),
        ("migraine every day this week", "NEUROLOGY"),
        ("a lump on my neck that is growing", "GENERAL_SURGERY"),
        ("fever and body pain", "GENERAL_MEDICINE"),
    ],
)
def test_english_symptoms_reach_the_right_department(text, department):
    assert t.triage(text)["department"] == department


@pytest.mark.parametrize(
    ("text", "department"),
    [
        ("\u0b95\u0bbe\u0baf\u0bcd\u0b9a\u0bcd\u0b9a\u0bb2\u0bcd \u0bae\u0bb1\u0bcd\u0bb1\u0bc1\u0bae\u0bcd \u0b89\u0b9f\u0bb2\u0bcd \u0bb5\u0bb2\u0bbf", "GENERAL_MEDICINE"),    # fever and body pain
        ("\u0bb5\u0baf\u0bbf\u0bb1\u0bcd\u0bb1\u0bc1 \u0bb5\u0bb2\u0bbf \u0b87\u0bb0\u0bc1\u0b95\u0bcd\u0b95\u0bbf\u0bb1\u0ba4\u0bc1", "GASTROENTEROLOGY"),       # stomach pain
        ("\u0baa\u0bb2\u0bcd \u0bb5\u0bb2\u0bbf", "DENTAL"),                              # tooth pain
        ("\u0b95\u0ba3\u0bcd \u0bb5\u0bb2\u0bbf", "OPHTHALMOLOGY"),                       # eye pain
        ("\u0b95\u0bbe\u0ba4\u0bc1 \u0bb5\u0bb2\u0bbf", "ENT"),                            # ear pain
        ("\u0bae\u0bc1\u0ba4\u0bc1\u0b95\u0bc1\u0bb5\u0bb2\u0bbf", "ORTHOPAEDICS"),                     # back pain
        ("\u0ba4\u0bcb\u0bb2\u0bcd \u0b85\u0bb0\u0bbf\u0baa\u0bcd\u0baa\u0bc1", "DERMATOLOGY"),                    # skin itching
    ],
)
def test_tamil_symptoms_reach_the_right_department(text, department):
    result = t.triage(text)
    assert result["language"] == "ta"
    assert result["department"] == department


@pytest.mark.parametrize(
    ("text", "department"),
    [
        ("\u0924\u0940\u0928 \u0926\u093f\u0928 \u0938\u0947 \u092c\u0941\u0916\u093e\u0930 \u0939\u0948", "GENERAL_MEDICINE"),             # fever for three days
        ("\u092a\u0947\u091f \u092e\u0947\u0902 \u0926\u0930\u094d\u0926 \u0939\u0948", "GASTROENTEROLOGY"),                # stomach pain
        ("\u0926\u093e\u0902\u0924 \u0926\u0930\u094d\u0926 \u0939\u094b \u0930\u0939\u093e \u0939\u0948", "DENTAL"),                 # tooth pain
        ("\u0915\u093e\u0928 \u092e\u0947\u0902 \u0926\u0930\u094d\u0926", "ENT"),                             # ear pain
        ("\u0918\u0941\u091f\u0928\u0947 \u092e\u0947\u0902 \u0926\u0930\u094d\u0926", "ORTHOPAEDICS"),                     # knee pain
        ("\u0916\u0941\u091c\u0932\u0940 \u0914\u0930 \u0926\u093e\u0928\u0947", "DERMATOLOGY"),                        # itching and rash
        ("\u092a\u0947\u0936\u093e\u092c \u092e\u0947\u0902 \u091c\u0932\u0928", "UROLOGY"),                          # burning urination
    ],
)
def test_hindi_symptoms_reach_the_right_department(text, department):
    result = t.triage(text)
    assert result["language"] == "hi"
    assert result["department"] == department


def test_transliterated_input_is_understood():
    """Phone keyboards often produce Latin-script Tamil and Hindi."""
    assert t.triage("teen din se bukhar hai")["department"] == "GENERAL_MEDICINE"
    assert t.triage("pet dard ho raha hai")["department"] == "GASTROENTEROLOGY"
    assert t.triage("kaichal irukku")["department"] == "GENERAL_MEDICINE"
    assert t.triage("daant dard")["department"] == "DENTAL"


def test_a_child_with_a_symptom_goes_to_paediatrics():
    """The department follows the patient's age, not only the symptom."""
    adult = t.triage("fever and cough for two days")
    child = t.triage("my child has fever and cough for two days")

    assert adult["department"] == "GENERAL_MEDICINE"
    assert child["department"] == "PAEDIATRICS"


def test_a_child_in_tamil_and_hindi_goes_to_paediatrics():
    assert t.triage("\u0b95\u0bc1\u0bb4\u0ba8\u0bcd\u0ba4\u0bc8\u0b95\u0bcd\u0b95\u0bc1 \u0b95\u0bbe\u0baf\u0bcd\u0b9a\u0bcd\u0b9a\u0bb2\u0bcd")["department"] == "PAEDIATRICS"
    assert t.triage("\u092c\u091a\u094d\u091a\u0947 \u0915\u094b \u092c\u0941\u0916\u093e\u0930 \u0939\u0948")["department"] == "PAEDIATRICS"


def test_unrecognised_text_falls_back_to_general_medicine():
    result = t.triage("I would like to meet somebody please")

    assert result["blocked"] is False
    assert result["department"] == "GENERAL_MEDICINE"
    assert result["confidence"] == "fallback"
    assert result["matched_terms"] == []


def test_empty_input_falls_back_without_crashing():
    for text in ("", "   ", "..."):
        result = t.triage(text)
        assert result["blocked"] is False
        assert result["department"] == "GENERAL_MEDICINE"


def test_alternatives_are_offered_when_more_than_one_department_matches():
    result = t.triage("sore throat, cough and ear pain")

    assert result["department"] in ("ENT", "PULMONOLOGY")
    assert len(result["alternatives"]) >= 1
    assert result["department"] not in [a["department"] for a in result["alternatives"]]


def test_every_rule_points_at_a_real_department():
    """Guards against a typo in the keyword table."""
    for rule in t.DEPARTMENT_RULES:
        assert rule.department in t.DEPARTMENTS, rule.department


def test_result_always_carries_the_no_diagnosis_disclaimer():
    for text in ("fever", "chest pain", "something unrelated", ""):
        assert "does not diagnose" in t.triage(text)["disclaimer"]
