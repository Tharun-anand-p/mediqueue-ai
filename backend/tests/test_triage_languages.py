# -*- coding: utf-8 -*-
"""Every department and every danger sign, in all six languages.

Three kinds of check live here:

1. **Realistic sentences.** One natural sentence per department per language,
   and one per danger sign per language, written the way a patient would type
   or say it, with the case endings the language actually uses.
2. **Table self-consistency.** Every phrase in the department table must route
   to its own department, and every phrase in the danger table must block.
   This is what catches a new term quietly stealing another department's
   patients: it found "pani" (Malayalam for fever) matching inside the English
   word "panic", and "नस" (nerve) matching inside "मानसिक" (mental).
3. **Coverage.** No department and no danger sign may be missing a language,
   and each of the five Indic languages must be present in its own script and
   not only as a romanisation.
"""

import pytest

from app.core import triage as tr
from app.core.languages import BY_CODE, INDIC_CODES, LANGUAGE_CODES


DEPT_CASES = {
    "GENERAL_MEDICINE": {
        "en": "I have had fever for three days",
        "ta": "மூன்று நாட்களாக காய்ச்சல் இருக்கிறது",
        "ml": "മൂന്ന് ദിവസമായി പനി ഉണ്ട്",
        "kn": "ಮೂರು ದಿನಗಳಿಂದ ಜ್ವರ ಇದೆ",
        "te": "మూడు రోజులుగా జ్వరం ఉంది",
        "hi": "तीन दिन से बुखार है",
    },
    "PAEDIATRICS": {
        "en": "my child has fever since yesterday",
        "ta": "என் குழந்தைக்கு காய்ச்சல் இருக்கிறது",
        "ml": "എന്റെ കുട്ടിക്ക് പനി ഉണ്ട്",
        "kn": "ನನ್ನ ಮಗುವಿಗೆ ಜ್ವರ ಇದೆ",
        "te": "నా బిడ్డకు జ్వరం ఉంది",
        "hi": "बच्चे को बुखार है",
    },
    "ORTHOPAEDICS": {
        "en": "my knee has been paining for a week",
        "ta": "ஒரு வாரமாக முட்டி வலி இருக்கிறது",
        "ml": "ഒരാഴ്ചയായി മുട്ടുവേദന ഉണ്ട്",
        "kn": "ಒಂದು ವಾರದಿಂದ ಮಂಡಿ ನೋವು ಇದೆ",
        "te": "వారం రోజులుగా మోకాలి నొప్పి ఉంది",
        "hi": "घुटने में दर्द है",
    },
    "DERMATOLOGY": {
        "en": "itching and a rash on my skin",
        "ta": "தோல் அரிப்பு இருக்கிறது",
        "ml": "ദേഹത്ത് ചൊറിച്ചിൽ ഉണ്ട്",
        "kn": "ಮೈಯಲ್ಲಿ ತುರಿಕೆ ಇದೆ",
        "te": "ఒంటిపై దురద ఉంది",
        "hi": "त्वचा पर खुजली है",
    },
    "ENT": {
        "en": "my ear is paining and I cannot hear",
        "ta": "காது வலி இருக்கிறது",
        "ml": "ചെവിവേദന ഉണ്ട്",
        "kn": "ಕಿವಿ ನೋವು ಇದೆ",
        "te": "చెవి నొప్పి ఉంది",
        "hi": "कान में दर्द है",
    },
    "OPHTHALMOLOGY": {
        "en": "my vision is blurred and the eye waters",
        "ta": "கண் வலி மற்றும் மங்கலாக தெரிகிறது",
        "ml": "കാഴ്ച മങ്ങൽ ഉണ്ട്",
        "kn": "ದೃಷ್ಟಿ ಮಂದವಾಗಿದೆ",
        "te": "చూపు మందగించింది",
        "hi": "धुंधला दिखता है",
    },
    "OBSTETRICS_GYNAECOLOGY": {
        "en": "I am pregnant and need a checkup",
        "ta": "நான் கர்ப்பிணி பரிசோதனை வேண்டும்",
        "ml": "ഞാൻ ഗർഭിണിയാണ്",
        "kn": "ನಾನು ಗರ್ಭಿಣಿ",
        "te": "నేను గర్భిణిని",
        "hi": "मैं गर्भवती हूँ",
    },
    "DENTAL": {
        "en": "severe tooth pain since last night",
        "ta": "பல் வலி கடுமையாக உள்ளது",
        "ml": "പല്ലുവേദന ഉണ്ട്",
        "kn": "ಹಲ್ಲು ನೋವು ಇದೆ",
        "te": "పంటి నొప్పి ఉంది",
        "hi": "दांत दर्द है",
    },
    "PSYCHIATRY": {
        "en": "I cannot sleep and feel very anxious",
        "ta": "தூக்கமின்மை மற்றும் பதட்டம்",
        "ml": "ഉറക്കമില്ലായ്മയും ഉത്കണ്ഠയും",
        "kn": "ನಿದ್ರೆ ಬರುತ್ತಿಲ್ಲ ಮತ್ತು ಆತಂಕ",
        "te": "నిద్ర పట్టడం లేదు ఆందోళన",
        "hi": "नींद नहीं आती और चिंता रहती है",
    },
    "PULMONOLOGY": {
        "en": "wheezing and cough with phlegm for weeks",
        "ta": "நீண்ட நாள் இருமல் மற்றும் மூச்சு இரைச்சல்",
        "ml": "ആസ്ത്മയും നീണ്ട ചുമയും",
        "kn": "ಅಸ್ತಮಾ ಮತ್ತು ದೀರ್ಘ ಕೆಮ್ಮು",
        "te": "ఆస్తమా మరియు దీర్ఘకాలిక దగ్గు",
        "hi": "दमा और लंबे समय से खांसी",
    },
    "CARDIOLOGY": {
        "en": "palpitations and my heart is racing",
        "ta": "நெஞ்சு படபடப்பு இருக்கிறது",
        "ml": "നെഞ്ചിടിപ്പ് കൂടുന്നു",
        "kn": "ಹೃದಯ ಬಡಿತ ಹೆಚ್ಚು ಆಗಿದೆ",
        "te": "గుండె దడ ఉంది",
        "hi": "दिल की धड़कन तेज है",
    },
    "GASTROENTEROLOGY": {
        "en": "stomach pain and loose motions",
        "ta": "வயிற்று வலி மற்றும் பேதி",
        "ml": "വയറുവേദനയും വയറിളക്കവും",
        "kn": "ಹೊಟ್ಟೆನೋವು ಮತ್ತು ಭೇದಿ",
        "te": "కడుపు నొప్పి మరియు విరేచనాలు",
        "hi": "पेट दर्द और दस्त",
    },
    "NEUROLOGY": {
        "en": "migraine and numbness in hands",
        "ta": "ஒற்றைத் தலைவலி இருக்கிறது",
        "ml": "മൈഗ്രേൻ ഉണ്ട്",
        "kn": "ಅರ್ಧ ತಲೆನೋವು ಇದೆ",
        "te": "పార్శ్వ తలనొప్పి ఉంది",
        "hi": "माइग्रेन और चक्कर आना",
    },
    "UROLOGY": {
        "en": "burning when passing urine",
        "ta": "சிறுநீர் எரிச்சல்",
        "ml": "മൂത്രത്തിൽ എരിച്ചിൽ",
        "kn": "ಮೂತ್ರ ಉರಿ ಇದೆ",
        "te": "మూత్రంలో మంట",
        "hi": "पेशाब में जलन",
    },
    "GENERAL_SURGERY": {
        "en": "a lump that is not healing",
        "ta": "கட்டி இருக்கிறது",
        "ml": "മുഴ ഉണ്ട്",
        "kn": "ಗಡ್ಡೆ ಇದೆ",
        "te": "గడ్డ ఉంది",
        "hi": "गांठ है",
    },
}

DANGER_CASES = {
    "CHEST_PAIN": {
        "en": "I have chest pain since this morning",
        "ta": "இன்று காலையிலிருந்து நெஞ்சு வலி",
        "ml": "രാവിലെ മുതൽ നെഞ്ചുവേദന ഉണ്ട്",
        "kn": "ಬೆಳಿಗ್ಗೆಯಿಂದ ಎದೆನೋವು ಇದೆ",
        "te": "ఉదయం నుండి ఛాతీ నొప్పి ఉంది",
        "hi": "सुबह से सीने में दर्द है",
    },
    "BREATHING_DIFFICULTY": {
        "en": "I cannot breathe properly",
        "ta": "மூச்சுத் திணறல் இருக்கிறது",
        "ml": "ശ്വാസതടസ്സം ഉണ്ട്",
        "kn": "ಉಸಿರಾಟದ ತೊಂದರೆ ಇದೆ",
        "te": "ఊపిరి ఆడటం లేదు",
        "hi": "सांस लेने में तकलीफ है",
    },
    "UNCONSCIOUS": {
        "en": "he is unconscious and not responding",
        "ta": "அவர் மயக்கமடைந்தார்",
        "ml": "അയാൾക്ക് ബോധക്ഷയം ഉണ്ടായി",
        "kn": "ಅವರು ಪ್ರಜ್ಞೆ ತಪ್ಪಿದ್ದಾರೆ",
        "te": "ఆయన స్పృహ తప్పారు",
        "hi": "वह बेहोश हो गया है",
    },
    "SEIZURE": {
        "en": "she had a seizure just now",
        "ta": "வலிப்பு வந்தது",
        "ml": "അപസ്മാരം വന്നു",
        "kn": "ಅಪಸ್ಮಾರ ಬಂದಿದೆ",
        "te": "మూర్ఛ వచ్చింది",
        "hi": "दौरा पड़ा है",
    },
    "STROKE_SIGNS": {
        "en": "his face is drooping and speech is slurred",
        "ta": "வாய் கோணல் இருக்கிறது",
        "ml": "വായ് കോടി പോയി",
        "kn": "ಬಾಯಿ ಸೊಟ್ಟ ಆಗಿದೆ",
        "te": "నోరు వంకర పోయింది",
        "hi": "मुंह टेढ़ा हो गया है",
    },
    "SEVERE_BLEEDING": {
        "en": "the bleeding will not stop",
        "ta": "ரத்தம் நிற்கவில்லை",
        "ml": "രക്തം നിൽക്കുന്നില്ല",
        "kn": "ರಕ್ತ ನಿಲ್ಲುತ್ತಿಲ್ಲ",
        "te": "రక్తం ఆగడం లేదు",
        "hi": "खून रुक नहीं रहा",
    },
    "POISONING": {
        "en": "he swallowed poison",
        "ta": "விஷம் குடித்தார்",
        "ml": "വിഷം കഴിച്ചു",
        "kn": "ವಿಷ ಸೇವಿಸಿದ್ದಾರೆ",
        "te": "విషం తాగారు",
        "hi": "जहर खा लिया",
    },
    "SEVERE_BURN": {
        "en": "she has a severe burn from boiling water",
        "ta": "கடுமையான தீக்காயம்",
        "ml": "പൊള്ളലേറ്റു",
        "kn": "ಬೆಂಕಿ ಸುಟ್ಟು ಗಾಯ ಆಗಿದೆ",
        "te": "మంటల్లో కాలి గాయం అయింది",
        "hi": "बुरी तरह जल गया",
    },
    "HEAD_INJURY": {
        "en": "he hit his head in a fall",
        "ta": "தலையில் அடி பட்டது",
        "ml": "തലയിൽ അടി കിട്ടി",
        "kn": "ತಲೆಗೆ ಪೆಟ್ಟು ಬಿದ್ದಿದೆ",
        "te": "తలకు దెబ్బ తగిలింది",
        "hi": "सिर में चोट लगी है",
    },
    "PREGNANCY_EMERGENCY": {
        "en": "she is pregnant and bleeding",
        "ta": "பிரசவ வலி வருகிறது",
        "ml": "പ്രസവവേദന വരുന്നു",
        "kn": "ಹೆರಿಗೆ ನೋವು ಬರುತ್ತಿದೆ",
        "te": "పురిటి నొప్పులు వస్తున్నాయి",
        "hi": "प्रसव पीड़ा हो रही है",
    },
    "SELF_HARM": {
        "en": "I want to end my life",
        "ta": "தற்கொலை எண்ணம் வருகிறது",
        "ml": "ആത്മഹത്യ ചിന്ത വരുന്നു",
        "kn": "ಆತ್ಮಹತ್ಯೆ ಯೋಚನೆ ಬರುತ್ತಿದೆ",
        "te": "ఆత్మహత్య ఆలోచన వస్తోంది",
        "hi": "आत्महत्या का विचार आता है",
    },
    "STIFF_NECK_FEVER": {
        "en": "fever and stiff neck since morning",
        "ta": "காய்ச்சலுடன் கழுத்து விறைப்பு",
        "ml": "പനിയും കഴുത്ത് മുറുക്കവും",
        "kn": "ಜ್ವರ ಮತ್ತು ಕುತ್ತಿಗೆ ಬಿಗಿತ",
        "te": "జ్వరం మరియు మెడ బిగుసుకుపోవడం",
        "hi": "बुखार और गर्दन अकड़ गई",
    },
}

# --------------------------------------------------------------------------
# 1. Realistic sentences
# --------------------------------------------------------------------------

DEPT_PARAMS = [
    pytest.param(dept, lang, text, id=f"{dept.lower()}-{lang}")
    for dept, cases in DEPT_CASES.items()
    for lang, text in cases.items()
]

DANGER_PARAMS = [
    pytest.param(sign, lang, text, id=f"{sign.lower()}-{lang}")
    for sign, cases in DANGER_CASES.items()
    for lang, text in cases.items()
]


@pytest.mark.parametrize("dept,lang,text", DEPT_PARAMS)
def test_a_real_sentence_reaches_its_department(dept, lang, text):
    result = tr.triage(text, language=lang)
    assert not result["blocked"], f"{text!r} was wrongly treated as an emergency"
    assert result["department"] == dept


@pytest.mark.parametrize("dept,lang,text", DEPT_PARAMS)
def test_the_reply_is_in_the_language_the_patient_used(dept, lang, text):
    result = tr.triage(text, language=lang)
    assert result["language"] == lang
    # The department name comes back in that language, not only in English.
    assert result["department_name_local"] == tr.department_name(dept, lang)
    assert result["disclaimer"] == tr.DISCLAIMERS[lang] or lang == "en"


@pytest.mark.parametrize("sign,lang,text", DANGER_PARAMS)
def test_a_danger_sign_blocks_the_booking(sign, lang, text):
    result = tr.triage(text, language=lang)
    assert result["blocked"] is True
    assert result["emergency"] is True
    assert sign in [d["code"] for d in result["danger_signs"]]
    # No department is offered, so there is no route through to a token.
    assert result["department"] is None


@pytest.mark.parametrize("sign,lang,text", DANGER_PARAMS)
def test_the_emergency_advice_is_in_the_patients_language(sign, lang, text):
    result = tr.triage(text, language=lang)
    assert result["advice"] == tr.EMERGENCY_ADVICE[lang]
    assert result["headline"] == tr.EMERGENCY_HEADLINE[lang]
    assert result["call_label"] == tr.CALL_AMBULANCE_LABEL[lang]
    assert tr.EMERGENCY_NUMBER == "108"
    assert "108" in result["call_label"]


# --------------------------------------------------------------------------
# 2. Table self-consistency
# --------------------------------------------------------------------------


def _department_phrases():
    seen = set()
    for rule in tr.DEPARTMENT_RULES:
        for lang in LANGUAGE_CODES:
            for phrase in rule.by_lang.get(lang, ()):
                key = (rule.department, lang, phrase)
                if key not in seen:
                    seen.add(key)
                    yield key


def test_every_department_phrase_routes_to_its_own_department():
    """No term may quietly send patients to a different department."""
    wrong = []
    for department, lang, phrase in _department_phrases():
        result = tr.triage(phrase, language=lang)
        if result["blocked"]:
            wrong.append(f"{lang} {department}: {phrase!r} was blocked as an emergency")
        elif result["department"] != department:
            wrong.append(f"{lang} {phrase!r}: {department} -> {result['department']}")
    assert not wrong, "\n".join(wrong)


def test_every_danger_phrase_blocks_the_booking():
    """Recall matters more than precision here: a missed red flag is unsafe."""
    missed = []
    for sign in tr.DANGER_SIGNS:
        for lang in LANGUAGE_CODES:
            for phrase in sign.by_lang.get(lang, ()):
                result = tr.triage(phrase, language=lang)
                codes = [d["code"] for d in result["danger_signs"]]
                if not result["blocked"] or sign.code not in codes:
                    missed.append(f"{lang} {sign.code}: {phrase!r} -> {codes}")
    assert not missed, "\n".join(missed)


def test_the_tables_are_big_enough_to_be_useful():
    department_terms = sum(len(rule.phrases) for rule in tr.DEPARTMENT_RULES)
    danger_terms = sum(len(sign.phrases) for sign in tr.DANGER_SIGNS)
    assert department_terms > 1000
    assert danger_terms > 400


# --------------------------------------------------------------------------
# 3. Coverage: no department or danger sign may be missing a language
# --------------------------------------------------------------------------


@pytest.mark.parametrize("lang", LANGUAGE_CODES)
@pytest.mark.parametrize("department", sorted(tr.DEPARTMENTS))
def test_every_department_has_terms_in_every_language(department, lang):
    terms = [
        phrase
        for rule in tr.DEPARTMENT_RULES
        if rule.department == department
        for phrase in rule.by_lang.get(lang, ())
    ]
    assert terms, f"{department} has no {lang} terms"


@pytest.mark.parametrize("lang", INDIC_CODES)
@pytest.mark.parametrize("department", sorted(tr.DEPARTMENTS))
def test_every_department_has_native_script_terms(department, lang):
    """A romanisation alone is not coverage: the script itself must be there."""
    low, high = BY_CODE[lang].script_range
    terms = [
        phrase
        for rule in tr.DEPARTMENT_RULES
        if rule.department == department
        for phrase in rule.by_lang.get(lang, ())
    ]
    assert any(any(low <= ch <= high for ch in phrase) for phrase in terms), (
        f"{department} has only romanised {lang} terms"
    )


@pytest.mark.parametrize("lang", LANGUAGE_CODES)
def test_every_danger_sign_has_terms_in_every_language(lang):
    missing = [s.code for s in tr.DANGER_SIGNS if not s.by_lang.get(lang)]
    assert not missing, f"no {lang} terms for {missing}"


@pytest.mark.parametrize("lang", LANGUAGE_CODES)
def test_every_patient_facing_string_is_translated(lang):
    for name, table in [
        ("DISCLAIMERS", tr.DISCLAIMERS),
        ("EMERGENCY_ADVICE", tr.EMERGENCY_ADVICE),
        ("EMERGENCY_HEADLINE", tr.EMERGENCY_HEADLINE),
        ("CALL_AMBULANCE_LABEL", tr.CALL_AMBULANCE_LABEL),
        ("FALLBACK_NOTE", tr.FALLBACK_NOTE),
    ]:
        assert table.get(lang), f"{name} has no {lang} text"


@pytest.mark.parametrize("lang", LANGUAGE_CODES)
@pytest.mark.parametrize("department", sorted(tr.DEPARTMENTS))
def test_every_department_name_is_translated(department, lang):
    assert tr.DEPARTMENT_NAMES[department].get(lang)


# --------------------------------------------------------------------------
# 4. Inflected forms
# --------------------------------------------------------------------------
# Malayalam, Telugu and Kannada nouns ending in an anusvara drop it before a
# case ending. The tables hold the dictionary form, so the stem is indexed too.


@pytest.mark.parametrize(
    "lang,text,expected",
    [
        # "two days of stomach pain *and* diarrhoea": both nouns take -വും
        ("ml", "രണ്ടു ദിവസമായി വയറുവേദനയും വയറിളക്കവും", "GASTROENTEROLOGY"),
        # "medicine *for* the fever": జ్వరం -> జ్వరానికి
        ("te", "జ్వరానికి మందు కావాలి", "GENERAL_MEDICINE"),
        # "there is depression": must not be read as poison (see below)
        ("ml", "വിഷാദം ഉണ്ട്", "PSYCHIATRY"),
    ],
)
def test_an_inflected_noun_still_finds_its_department(lang, text, expected):
    result = tr.triage(text, language=lang)
    assert not result["blocked"]
    assert result["department"] == expected


def test_both_inflected_complaints_are_counted():
    result = tr.triage("രണ്ടു ദിവസമായി വയറുവേദനയും വയറിളക്കവും", language="ml")
    assert set(result["matched_terms"]) >= {"വയറുവേദന", "വയറിളക്കം"}
    assert result["confidence"] == "high"


def test_an_inflected_danger_sign_still_blocks():
    # "there is breathlessness *too*": ശ്വാസതടസ്സം -> ശ്വാസതടസ്സവും
    result = tr.triage("ശ്വാസതടസ്സവും ഉണ്ട്", language="ml")
    assert result["blocked"] is True
    assert "BREATHING_DIFFICULTY" in [d["code"] for d in result["danger_signs"]]


def test_a_short_stem_does_not_match_the_start_of_another_word():
    """Regression: വിഷം ("poison") must not block വിഷാദം ("depression").

    The stem of വിഷം is വിഷ, which is how വിഷാദം begins. It is three code
    points but only two letters, so it is too short to be indexed.
    """
    depression = tr.triage("വിഷാദം ഉണ്ട്", language="ml")
    assert depression["blocked"] is False
    assert depression["department"] == "PSYCHIATRY"

    poison = tr.triage("വിഷം കഴിച്ചു", language="ml")
    assert poison["blocked"] is True
    assert "POISONING" in [d["code"] for d in poison["danger_signs"]]
