# -*- coding: utf-8 -*-
"""Symptom text to hospital department, in six Indian languages.

English, Tamil, Malayalam, Kannada, Telugu and Hindi. Every table below is
keyed by language code, so a language is either covered for a department or
it is visibly missing, and :mod:`tests.test_triage` fails if it is missing.

Two hard rules shape this module:

1. **It never names a disease.** The output is a *department* plus the symptom
   words it matched. There is no diagnosis anywhere in this file, and the API
   response carries a disclaimer saying so.
2. **Danger signs stop the booking.** A fixed, hand-written list of red-flag
   phrases is checked before anything else. If one matches, booking is blocked
   and the patient is told to call 108. No scoring, no model, no thresholds:
   these are literal string rules so they cannot be tuned away by accident.

Matching is literal substring matching over normalised text, scored by weight.
It is deliberately simple and auditable rather than clever: a hospital can read
the tables below and see exactly why a patient was sent to a given department.

**Why substring matching works for Indian languages.** Tamil, Malayalam,
Kannada and Telugu are agglutinative: "stomach pain" is often written as one
word, and case endings attach to the noun. Substring matching handles the
compound for free (``വയറുവേദന`` contains ``വേദന``), and the common inflected
forms are written out in the tables rather than guessed at by a stemmer.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache

from .languages import (  # noqa: F401  (detect_language is re-exported)
    DEFAULT_LANGUAGE,
    INDIC_CODES,
    LANGUAGE_CODES,
    detect_language,
)

#: The national emergency ambulance number in India.
EMERGENCY_NUMBER = "108"


# --------------------------------------------------------------------------
# Departments
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class DepartmentInfo:
    code: str
    name: str
    description: str


DEPARTMENTS: dict[str, DepartmentInfo] = {
    d.code: d
    for d in [
        DepartmentInfo("GENERAL_MEDICINE", "General Medicine", "General adult complaints"),
        DepartmentInfo("PAEDIATRICS", "Paediatrics", "Children under 12"),
        DepartmentInfo("ORTHOPAEDICS", "Orthopaedics", "Bones, joints and injuries"),
        DepartmentInfo("DERMATOLOGY", "Dermatology", "Skin, hair and nails"),
        DepartmentInfo("ENT", "ENT", "Ear, nose and throat"),
        DepartmentInfo("OPHTHALMOLOGY", "Ophthalmology", "Eyes and vision"),
        DepartmentInfo("OBSTETRICS_GYNAECOLOGY", "Obstetrics & Gynaecology", "Women's health and pregnancy"),
        DepartmentInfo("DENTAL", "Dental", "Teeth and gums"),
        DepartmentInfo("PSYCHIATRY", "Psychiatry", "Mental health"),
        DepartmentInfo("PULMONOLOGY", "Pulmonology", "Lungs and breathing"),
        DepartmentInfo("CARDIOLOGY", "Cardiology", "Heart"),
        DepartmentInfo("GASTROENTEROLOGY", "Gastroenterology", "Stomach, liver and digestion"),
        DepartmentInfo("NEUROLOGY", "Neurology", "Brain and nerves"),
        DepartmentInfo("UROLOGY", "Urology", "Kidneys and urinary system"),
        DepartmentInfo("GENERAL_SURGERY", "General Surgery", "Surgical assessment"),
    ]
}

#: Where a patient goes when nothing matches. A general physician can redirect.
FALLBACK_DEPARTMENT = "GENERAL_MEDICINE"

#: Department names in each language, so the patient reads the suggestion in
#: the language they spoke. English stays the canonical name on the hospital
#: side; this is display only.
DEPARTMENT_NAMES: dict[str, dict[str, str]] = {
    "GENERAL_MEDICINE": {
        "en": "General Medicine",
        "ta": "பொது மருத்துவம்",
        "ml": "ജനറൽ മെഡിസിൻ",
        "kn": "ಸಾಮಾನ್ಯ ವೈದ್ಯಕೀಯ",
        "te": "జనరల్ మెడిసిన్",
        "hi": "सामान्य चिकित्सा",
    },
    "PAEDIATRICS": {
        "en": "Paediatrics",
        "ta": "குழந்தைகள் நல மருத்துவம்",
        "ml": "ശിശുരോഗ വിഭാഗം",
        "kn": "ಮಕ್ಕಳ ವಿಭಾಗ",
        "te": "పిల్లల వైద్య విభాగం",
        "hi": "बाल रोग",
    },
    "ORTHOPAEDICS": {
        "en": "Orthopaedics",
        "ta": "எலும்பியல்",
        "ml": "അസ്ഥിരോഗ വിഭാഗം",
        "kn": "ಮೂಳೆ ವಿಭಾಗ",
        "te": "ఎముకల విభాగం",
        "hi": "हड्डी रोग",
    },
    "DERMATOLOGY": {
        "en": "Dermatology",
        "ta": "தோல் மருத்துவம்",
        "ml": "ത്വക്ക് രോഗ വിഭാഗം",
        "kn": "ಚರ್ಮ ವಿಭಾಗ",
        "te": "చర్మ వ్యాధుల విభాగం",
        "hi": "त्वचा रोग",
    },
    "ENT": {
        "en": "ENT",
        "ta": "காது மூக்கு தொண்டை",
        "ml": "ചെവി മൂക്ക് തൊണ്ട വിഭാഗം",
        "kn": "ಕಿವಿ ಮೂಗು ಗಂಟಲು ವಿಭಾಗ",
        "te": "చెవి ముక్కు గొంతు విభాగం",
        "hi": "कान नाक गला",
    },
    "OPHTHALMOLOGY": {
        "en": "Ophthalmology",
        "ta": "கண் மருத்துவம்",
        "ml": "നേത്രരോഗ വിഭാഗം",
        "kn": "ಕಣ್ಣಿನ ವಿಭಾಗ",
        "te": "కంటి విభాగం",
        "hi": "नेत्र रोग",
    },
    "OBSTETRICS_GYNAECOLOGY": {
        "en": "Obstetrics & Gynaecology",
        "ta": "மகப்பேறு மற்றும் மகளிர் நலம்",
        "ml": "പ്രസവ, സ്ത്രീരോഗ വിഭാഗം",
        "kn": "ಪ್ರಸೂತಿ ಮತ್ತು ಸ್ತ್ರೀರೋಗ ವಿಭಾಗ",
        "te": "ప్రసూతి మరియు స్త్రీ వైద్య విభాగం",
        "hi": "प्रसूति एवं स्त्री रोग",
    },
    "DENTAL": {
        "en": "Dental",
        "ta": "பல் மருத்துவம்",
        "ml": "ദന്ത വിഭാഗം",
        "kn": "ದಂತ ವಿಭಾಗ",
        "te": "దంత విభాగం",
        "hi": "दंत चिकित्सा",
    },
    "PSYCHIATRY": {
        "en": "Psychiatry",
        "ta": "மனநல மருத்துவம்",
        "ml": "മാനസികാരോഗ്യ വിഭാഗം",
        "kn": "ಮಾನಸಿಕ ಆರೋಗ್ಯ ವಿಭಾಗ",
        "te": "మానసిక ఆరోగ్య విభాగం",
        "hi": "मानसिक स्वास्थ्य",
    },
    "PULMONOLOGY": {
        "en": "Pulmonology",
        "ta": "நுரையீரல் மருத்துவம்",
        "ml": "ശ്വാസകോശ വിഭാഗം",
        "kn": "ಶ್ವಾಸಕೋಶ ವಿಭಾಗ",
        "te": "ఊపిరితిత్తుల విభాగం",
        "hi": "फेफड़ा रोग",
    },
    "CARDIOLOGY": {
        "en": "Cardiology",
        "ta": "இதய மருத்துவம்",
        "ml": "ഹൃദ്രോഗ വിഭാഗം",
        "kn": "ಹೃದಯ ವಿಭಾಗ",
        "te": "గుండె విభాగం",
        "hi": "हृदय रोग",
    },
    "GASTROENTEROLOGY": {
        "en": "Gastroenterology",
        "ta": "இரைப்பை குடல் மருத்துவம்",
        "ml": "ദഹനരോഗ വിഭാഗം",
        "kn": "ಜಠರ ಕರುಳು ವಿಭಾಗ",
        "te": "జీర్ణ వ్యవస్థ విభాగం",
        "hi": "पेट एवं पाचन रोग",
    },
    "NEUROLOGY": {
        "en": "Neurology",
        "ta": "நரம்பியல்",
        "ml": "നാഡീരോഗ വിഭാഗം",
        "kn": "ನರರೋಗ ವಿಭಾಗ",
        "te": "నాడీ వ్యవస్థ విభాగం",
        "hi": "तंत्रिका रोग",
    },
    "UROLOGY": {
        "en": "Urology",
        "ta": "சிறுநீரக மருத்துவம்",
        "ml": "മൂത്രാശയ വിഭാഗം",
        "kn": "ಮೂತ್ರ ವಿಭಾಗ",
        "te": "మూత్ర విభాగం",
        "hi": "मूत्र रोग",
    },
    "GENERAL_SURGERY": {
        "en": "General Surgery",
        "ta": "பொது அறுவை சிகிச்சை",
        "ml": "ജനറൽ സർജറി",
        "kn": "ಸಾಮಾನ್ಯ ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ",
        "te": "జనరల్ సర్జరీ",
        "hi": "सामान्य शल्य चिकित्सा",
    },
}


def department_name(code: str, language: str = DEFAULT_LANGUAGE) -> str:
    """The department's name in the given language, English if not translated."""
    names = DEPARTMENT_NAMES.get(code, {})
    return names.get(language) or names.get("en") or DEPARTMENTS[code].name


# --------------------------------------------------------------------------
# Danger signs: fixed rules, checked first, booking blocked
# --------------------------------------------------------------------------

#: A table keyed by language code. Every entry carries native-script phrases
#: and, for the five Indic languages, the Latin transliterations people type
#: when they have no Indic keyboard.
Terms = dict[str, tuple[str, ...]]


@dataclass(frozen=True)
class DangerSign:
    code: str
    label: str
    #: language code -> phrases. A match on any one blocks the booking.
    by_lang: Terms

    @property
    def phrases(self) -> tuple[str, ...]:
        out: list[str] = []
        for code in LANGUAGE_CODES:
            out.extend(self.by_lang.get(code, ()))
        return tuple(out)


DANGER_SIGNS: tuple[DangerSign, ...] = (
    DangerSign("CHEST_PAIN", "chest pain", {
        "en": (
            "chest pain", "pain in chest", "pain in my chest", "chest hurts",
            "chest pressure", "tightness in chest", "chest tightness",
            "heaviness in chest", "crushing chest",
        ),
        "ta": (
            "மார்பு வலி", "மார்பில் வலி", "மார்புவலி", "நெஞ்சு வலி",
            "நெஞ்சில் வலி", "நெஞ்சுவலி", "நெஞ்சு இறுக்கம்",
            "maarbu vali", "nenju vali", "nenjuvali",
        ),
        "ml": (
            "നെഞ്ചുവേദന", "നെഞ്ച് വേദന", "നെഞ്ചിൽ വേദന", "നെഞ്ചിൽ ഭാരം",
            "നെഞ്ച് പിടുത്തം",
            "nenju vedana", "nenchu vedana", "nenjuvedana",
        ),
        "kn": (
            "ಎದೆನೋವು", "ಎದೆ ನೋವು", "ಎದೆಯಲ್ಲಿ ನೋವು", "ಎದೆ ಭಾರ", "ಎದೆ ಬಿಗಿತ",
            "ede novu", "edenovu", "edeyalli novu",
        ),
        "te": (
            "ఛాతీ నొప్పి", "ఛాతీలో నొప్పి", "ఛాతీనొప్పి", "గుండెల్లో నొప్పి",
            "ఛాతీ బరువు", "ఛాతీ బిగుసు",
            "chaati noppi", "chaatilo noppi", "gundello noppi",
        ),
        "hi": (
            "सीने में दर्द", "छाती में दर्द", "सीने मे दर्द", "छाती मे दर्द",
            "सीने में जकड़न", "सीने में भारीपन",
            "seene me dard", "seene mein dard", "chhati me dard", "chaati me dard",
        ),
    }),
    DangerSign("BREATHING_DIFFICULTY", "severe difficulty breathing", {
        "en": (
            "cannot breathe", "can not breathe", "cant breathe", "unable to breathe",
            "difficulty breathing", "difficulty in breathing", "trouble breathing",
            "breathless", "breathlessness", "gasping", "short of breath",
            "shortness of breath", "suffocating", "choking",
        ),
        "ta": (
            "மூச்சுத் திணறல்", "மூச்சு திணறல்", "மூச்சுத்திணறல்",
            "மூச்சு விட முடியவில்லை", "மூச்சு வாங்குகிறது",
            "moochu thinaral", "moochuthinaral",
        ),
        "ml": (
            "ശ്വാസതടസ്സം", "ശ്വാസം മുട്ടൽ", "ശ്വാസം കിട്ടുന്നില്ല",
            "ശ്വാസം എടുക്കാൻ ബുദ്ധിമുട്ട്", "ശ്വാസംമുട്ടൽ",
            "shwasam muttal", "shwasa thadassam",
        ),
        "kn": (
            "ಉಸಿರಾಟದ ತೊಂದರೆ", "ಉಸಿರು ಕಟ್ಟು", "ಉಸಿರಾಡಲು ಆಗುತ್ತಿಲ್ಲ",
            "ಉಸಿರು ಸಿಗುತ್ತಿಲ್ಲ",
            "usiratada tondare", "usiru kattu",
        ),
        "te": (
            "ఊపిరి ఆడటం లేదు", "ఊపిరి అందడం లేదు", "శ్వాస తీసుకోవడం కష్టం",
            "ఊపిరాడక", "ఊపిరి ఆడట్లేదు",
            "oopiri aadatam ledu", "shwasa kashtam",
        ),
        "hi": (
            "सांस लेने में तकलीफ", "साँस लेने में तकलीफ", "सांस नहीं आ रही",
            "सांस फूल", "दम घुट", "साँस लेने में दिक्कत",
            "saans lene me takleef", "saans nahi aa rahi", "dam ghut",
        ),
    }),
    DangerSign("UNCONSCIOUS", "loss of consciousness", {
        "en": (
            "unconscious", "unconsciousness", "passed out", "collapsed",
            "not responding", "unresponsive", "fainted", "blacked out",
        ),
        "ta": (
            "மயக்கமடைந்த", "மயக்கம் அடைந்த", "சுயநினைவு இல்லை", "மயங்கி விழுந்த",
            "mayakkam adainthar", "suya ninaivu illai",
        ),
        "ml": (
            "ബോധക്ഷയം", "ബോധം പോയി", "ബോധമില്ല", "ബോധരഹിത", "ബോധം നഷ്ടപ്പെട്ടു",
            "bodhakshayam", "bodham poyi",
        ),
        "kn": (
            "ಪ್ರಜ್ಞೆ ತಪ್ಪಿ", "ಪ್ರಜ್ಞಾಹೀನ", "ಎಚ್ಚರ ತಪ್ಪಿ", "ಮೂರ್ಛೆ ಹೋಗಿ",
            "pragne tappi", "echchara tappi",
        ),
        "te": (
            "స్పృహ తప్ప", "స్పృహ లేదు", "స్పృహ కోల్పోయి", "అపస్మారక స్థితి",
            "కళ్ళు తిరిగి పడి",
            "spruha tapp", "spruha ledu",
        ),
        "hi": (
            "बेहोश", "होश नहीं", "गिर पड़ा", "बेहोशी",
            "behosh", "behoshi", "hosh nahi",
        ),
    }),
    DangerSign("SEIZURE", "seizure or fits", {
        "en": ("seizure", "seizures", "fits", "convulsion", "convulsions", "twitching all over"),
        "ta": ("வலிப்பு", "வலிப்பு நோய்", "வலிப்பு வந்த", "valippu"),
        "ml": ("അപസ്മാരം", "ഫിറ്റ്സ്", "ചുഴലി", "ഇളക്കം വന്നു", "apasmaram", "chuzhali"),
        "kn": ("ಅಪಸ್ಮಾರ", "ಫಿಟ್ಸ್", "ಮೈ ಸೆಳೆತ", "apasmara", "fits bandide"),
        "te": ("మూర్ఛ", "ఫిట్స్", "మూర్ఛ వచ్చింది", "మూర్ఛరోగం", "moorcha", "fits vachindi"),
        "hi": ("दौरा पड़", "दौरे पड़", "मिर्गी", "ऐंठन", "daura pad", "mirgi"),
    }),
    DangerSign("STROKE_SIGNS", "signs of a stroke", {
        "en": (
            "face drooping", "face is drooping", "mouth twisted", "slurred speech",
            "cannot speak", "can not speak", "speech is slurred",
            "weakness on one side", "one side weakness", "one side of body weak",
            "numbness on one side", "arm went limp", "sudden weakness one side",
        ),
        "ta": (
            "ஒரு பக்கம் செயலிழந்த", "வாய் கோணல்", "பேச்சு தெளிவில்லை",
            "உடலின் ஒரு பக்கம் முடங்கி", "பக்கவாதம்",
            "vaai konal", "oru pakkam seyalizhantha",
        ),
        "ml": (
            "വായ് കോടി", "ഒരു വശം തളർന്നു", "സംസാരം കുഴയുന്നു", "പക്ഷാഘാതം",
            "ഒരു വശത്ത് തളർച്ച",
            "vaay kodi", "oru vasham thalarnnu",
        ),
        "kn": (
            "ಬಾಯಿ ಸೊಟ್ಟ", "ಒಂದು ಬದಿ ಸ್ವಾಧೀನ ತಪ್ಪಿ", "ಮಾತು ತೊದಲು", "ಪಾರ್ಶ್ವವಾಯು",
            "ಒಂದು ಕಡೆ ಬಲಹೀನ",
            "baayi sotta", "paarshvavaayu",
        ),
        "te": (
            "నోరు వంకర", "ఒక వైపు చచ్చుబడి", "మాట ముద్దగా", "పక్షవాతం",
            "ఒక వైపు బలహీనంగా",
            "noru vankara", "pakshavatam",
        ),
        "hi": (
            "मुंह टेढ़ा", "बोली लड़खड़ा", "एक तरफ कमजोरी", "शरीर का एक हिस्सा सुन्न",
            "लकवा",
            "munh tedha", "boli ladkhada", "ek taraf kamzori", "lakwa",
        ),
    }),
    DangerSign("SEVERE_BLEEDING", "heavy bleeding", {
        "en": (
            "heavy bleeding", "bleeding heavily", "bleeding a lot", "cannot stop bleeding",
            "bleeding will not stop", "bleeding does not stop", "bleeding not stopping",
            "will not stop bleeding", "wont stop bleeding",
            "blood loss", "spurting blood", "vomiting blood", "coughing blood",
            "coughing up blood", "blood in vomit", "passing blood",
        ),
        "ta": (
            "அதிக ரத்தப்போக்கு", "ரத்தம் நிற்கவில்லை", "ரத்த வாந்தி",
            "ரத்தப்போக்கு நிற்கவில்லை",
            "athiga rathapokku", "ratha vaanthi",
        ),
        "ml": (
            "അമിത രക്തസ്രാവം", "രക്തം നിൽക്കുന്നില്ല", "രക്തം ഛർദ്ദിക്കുന്നു",
            "ധാരാളം രക്തം", "രക്തസ്രാവം നിലയ്ക്കുന്നില്ല",
            "raktha sravam", "raktham nilkkunnilla",
        ),
        "kn": (
            "ಅತಿಯಾದ ರಕ್ತಸ್ರಾವ", "ರಕ್ತ ನಿಲ್ಲುತ್ತಿಲ್ಲ", "ರಕ್ತ ವಾಂತಿ",
            "ವಿಪರೀತ ರಕ್ತಸ್ರಾವ",
            "atiyaada raktasraava", "rakta vaanti",
        ),
        "te": (
            "విపరీతమైన రక్తస్రావం", "రక్తం ఆగడం లేదు", "రక్తం వాంతి",
            "అధిక రక్తస్రావం",
            "raktasravam", "raktam aagadam ledu",
        ),
        "hi": (
            "बहुत खून बह", "खून रुक नहीं", "खून की उल्टी", "खून बह रहा",
            "bahut khoon beh", "khoon ki ulti", "khoon nahi ruk",
        ),
    }),
    DangerSign("POISONING", "poisoning or overdose", {
        "en": (
            "poison", "poisoning", "swallowed poison", "drank poison", "overdose",
            "ate rat poison", "pesticide", "snake bite", "snakebite", "bitten by a snake",
        ),
        "ta": ("விஷம்", "விஷம் குடித்த", "பாம்பு கடி", "பூச்சிக்கொல்லி", "visham", "paambu kadi"),
        "ml": ("വിഷം", "വിഷം കഴിച്ചു", "പാമ്പുകടി", "കീടനാശിനി", "visham", "paambu kadi"),
        "kn": ("ವಿಷ", "ವಿಷ ಸೇವಿಸಿ", "ಹಾವು ಕಡಿತ", "ಕೀಟನಾಶಕ", "visha sevisi", "haavu kadita"),
        "te": ("విషం", "విషం తాగి", "పాము కాటు", "పురుగుల మందు", "visham", "paamu kaatu"),
        "hi": (
            "ज़हर", "जहर", "जहर खा", "सांप ने काटा", "सर्पदंश", "कीटनाशक",
            "zahar", "jahar", "saanp ne kaata",
        ),
    }),
    DangerSign("SEVERE_BURN", "a serious burn", {
        "en": (
            "burnt badly", "severe burn", "major burn", "burns all over",
            "boiling water burn", "fire burn", "electric shock",
        ),
        "ta": ("தீக்காயம்", "கடுமையான தீக்காயம்", "மின்சாரம் தாக்கியது", "theekkayam"),
        "ml": ("ഗുരുതരമായ പൊള്ളൽ", "പൊള്ളലേറ്റു", "തീ പൊള്ളൽ", "ഷോക്കേറ്റു", "pollal ettu"),
        "kn": ("ತೀವ್ರ ಸುಟ್ಟ ಗಾಯ", "ಬೆಂಕಿ ಸುಟ್ಟು", "ವಿದ್ಯುತ್ ಆಘಾತ", "sutta gaaya", "benki suttu"),
        "te": ("తీవ్రంగా కాలిన గాయం", "మంటల్లో కాలి", "కరెంటు షాక్", "kaalina gaayam"),
        "hi": (
            "गंभीर जल", "बुरी तरह जल", "आग से जल", "करंट लग",
            "jal gaya", "karant lag",
        ),
    }),
    DangerSign("HEAD_INJURY", "a head injury", {
        "en": (
            "head injury", "hit my head", "hit his head", "hit her head",
            "fell on head", "skull injury", "bleeding from ear after fall",
        ),
        "ta": ("தலையில் அடி", "தலைக்காயம்", "தலையில் காயம்", "thalaiyil adi", "thalai kaayam"),
        "ml": ("തലയ്ക്ക് പരിക്ക്", "തലയിൽ അടി", "തലയ്ക്ക് ക്ഷതം", "thalakku parikku", "thalayil adi"),
        "kn": ("ತಲೆಗೆ ಪೆಟ್ಟು", "ತಲೆಗೆ ಗಾಯ", "ತಲೆಗೆ ಹೊಡೆತ", "talege pettu", "talege gaaya"),
        "te": ("తలకు దెబ్బ", "తలకు గాయం", "తలపై దెబ్బ", "talaku debba", "talaku gaayam"),
        "hi": ("सिर में चोट", "सर में चोट", "सिर पर लगी", "sir me chot", "sar me chot"),
    }),
    DangerSign("PREGNANCY_EMERGENCY", "a pregnancy emergency", {
        "en": (
            "bleeding during pregnancy", "pregnant and bleeding", "water broke",
            "labour pain", "labor pain", "baby not moving", "pregnant severe pain",
        ),
        "ta": ("கர்ப்பமாக இருக்கும்போது ரத்தப்போக்கு", "பிரசவ வலி", "pirasava vali"),
        "ml": (
            "ഗർഭിണിയായിരിക്കെ രക്തസ്രാവം", "പ്രസവവേദന", "കുഞ്ഞ് അനങ്ങുന്നില്ല",
            "prasava vedana",
        ),
        "kn": (
            "ಗರ್ಭಿಣಿಯಾಗಿದ್ದಾಗ ರಕ್ತಸ್ರಾವ", "ಹೆರಿಗೆ ನೋವು", "ಮಗು ಅಲುಗಾಡುತ್ತಿಲ್ಲ",
            "herige novu",
        ),
        "te": (
            "గర్భిణిగా ఉండగా రక్తస్రావం", "పురిటి నొప్పులు", "బిడ్డ కదలడం లేదు",
            "puriti noppulu",
        ),
        "hi": (
            "गर्भावस्था में खून", "प्रसव पीड़ा", "गर्भवती खून बह", "बच्चा हिल नहीं",
            "prasav peeda", "garbhvati khoon",
        ),
    }),
    DangerSign("SELF_HARM", "thoughts of self-harm", {
        "en": (
            "kill myself", "end my life", "suicide", "suicidal", "want to die",
            "harm myself", "hurt myself",
        ),
        "ta": ("தற்கொலை", "சாக வேண்டும்", "உயிரை மாய்த்துக்கொள்ள", "tharkolai"),
        "ml": ("ആത്മഹത്യ", "ജീവനൊടുക്ക", "മരിക്കണം", "athmahathya"),
        "kn": ("ಆತ್ಮಹತ್ಯೆ", "ಸಾಯಬೇಕು", "ಜೀವ ತೆಗೆದುಕೊಳ್ಳ", "atmahatye"),
        "te": ("ఆత్మహత్య", "చనిపోవాలని", "చావాలని", "atmahatya"),
        "hi": ("आत्महत्या", "मरना चाहता", "खुद को खत्म", "aatmahatya", "marna chahta"),
    }),
    DangerSign("STIFF_NECK_FEVER", "high fever with a stiff neck", {
        "en": (
            "fever and stiff neck", "stiff neck and fever", "neck stiff fever",
            "fever with neck stiffness",
        ),
        "ta": ("காய்ச்சலுடன் கழுத்து விறைப்பு", "காய்ச்சலும் கழுத்து விறைப்பும்"),
        "ml": ("പനിയും കഴുത്ത് മുറുക്കവും", "പനിയോടൊപ്പം കഴുത്ത് വേദന"),
        "kn": ("ಜ್ವರ ಮತ್ತು ಕುತ್ತಿಗೆ ಬಿಗಿತ", "ಜ್ವರದ ಜೊತೆ ಕುತ್ತಿಗೆ ಬಿಗಿತ"),
        "te": ("జ్వరం మరియు మెడ బిగుసుకుపోవడం", "జ్వరంతో పాటు మెడ బిగువు"),
        "hi": ("बुखार और गर्दन अकड़", "बुखार के साथ गर्दन अकड़"),
    }),
)


# --------------------------------------------------------------------------
# Department keyword table
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class Rule:
    department: str
    #: Higher weight wins ties. Specific complaints outrank a bare body part.
    weight: int
    by_lang: Terms

    @property
    def phrases(self) -> tuple[str, ...]:
        out: list[str] = []
        for code in LANGUAGE_CODES:
            out.extend(self.by_lang.get(code, ()))
        return tuple(out)


DEPARTMENT_RULES: tuple[Rule, ...] = (
    # --- Paediatrics (age cue, boosted when a complaint is also present) ----
    Rule("PAEDIATRICS", 3, {
        "en": (
            "my child", "my son", "my daughter", "my baby", "my kid", "for my child",
            "infant", "newborn", "toddler", "year old child", "month old baby",
        ),
        "ta": ("குழந்தை", "குழந்தைக்கு", "என் மகன்", "என் மகள்", "பாப்பா", "kuzhandhai"),
        "ml": ("കുട്ടി", "കുട്ടിക്ക്", "എന്റെ മകൻ", "എന്റെ മകൾ", "കുഞ്ഞ്", "kutty", "kunju"),
        "kn": ("ಮಗು", "ಮಗುವಿಗೆ", "ನನ್ನ ಮಗ", "ನನ್ನ ಮಗಳು", "ಕಂದ", "magu", "maguvige"),
        "te": ("బిడ్డ", "బిడ్డకు", "పాప", "నా కొడుకు", "నా కూతురు", "చిన్నారి", "bidda", "paapa"),
        "hi": (
            "बच्चा", "बच्ची", "बच्चे", "बच्चों", "मेरा बेटा", "मेरी बेटी", "शिशु",
            "bachcha", "bachchi", "bachche",
        ),
    }),

    # --- Pulmonology --------------------------------------------------------
    Rule("PULMONOLOGY", 3, {
        "en": (
            "wheezing", "wheeze", "asthma", "asthma attack", "cough for weeks",
            "cough with phlegm", "chronic cough", "coughing for a month", "sputum",
            "night cough",
        ),
        "ta": ("மூச்சு இரைச்சல்", "நீண்ட நாள் இருமல்", "ஆஸ்துமா", "சளியுடன் இருமல்"),
        "ml": ("ആസ്ത്മ", "നീണ്ട ചുമ", "കഫത്തോടെ ചുമ", "ശ്വാസംവലി", "asthma", "neenda chuma"),
        "kn": ("ಅಸ್ತಮಾ", "ದೀರ್ಘ ಕೆಮ್ಮು", "ಕಫದೊಂದಿಗೆ ಕೆಮ್ಮು", "ಉಬ್ಬಸ", "asthma", "ubbasa"),
        "te": ("ఆస్తమా", "దీర్ఘకాలిక దగ్గు", "కఫంతో దగ్గు", "పిల్లికూతలు", "aasthama"),
        "hi": ("घरघराहट", "लंबे समय से खांसी", "बलगम", "दमा", "अस्थमा", "dama"),
    }),
    Rule("PULMONOLOGY", 2, {
        "en": ("cough", "coughing", "dry cough", "lung", "lungs", "chest congestion", "phlegm"),
        "ta": ("இருமல்", "நுரையீரல்", "சளி", "irumal"),
        "ml": ("ചുമ", "ശ്വാസകോശം", "കഫം", "chuma", "kapham"),
        "kn": ("ಕೆಮ್ಮು", "ಶ್ವಾಸಕೋಶ", "ಕಫ", "kemmu", "kapha"),
        "te": ("దగ్గు", "ఊపిరితిత్తులు", "కఫం", "daggu", "kapham"),
        "hi": ("खांसी", "खाँसी", "फेफड़ा", "फेफड़े", "khansi", "khaansi"),
    }),

    # --- Cardiology (non-emergency) ----------------------------------------
    Rule("CARDIOLOGY", 3, {
        "en": (
            "palpitations", "heart racing", "heart beating fast", "irregular heartbeat",
            "swelling in both legs", "blood pressure high reading",
        ),
        "ta": ("இதயத் துடிப்பு அதிகம்", "நெஞ்சு படபடப்பு", "இதயம் வேகமாக துடி"),
        "ml": ("നെഞ്ചിടിപ്പ് കൂടുന്നു", "ഹൃദയമിടിപ്പ് വേഗത്തിൽ", "ഹൃദ്രോഗം"),
        "kn": ("ಹೃದಯ ಬಡಿತ ಹೆಚ್ಚು", "ಎದೆ ಡವಡವ", "ಹೃದಯ ವೇಗವಾಗಿ ಬಡಿ"),
        "te": ("గుండె దడ", "గుండె వేగంగా కొట్టుకు", "గుండె చప్పుడు ఎక్కువ"),
        "hi": ("दिल की धड़कन तेज", "धड़कन अनियमित", "दिल धड़क"),
    }),
    Rule("CARDIOLOGY", 2, {
        "en": ("heart", "pulse", "cardiac"),
        "ta": ("இதயம்", "நாடித்துடிப்பு"),
        "ml": ("ഹൃദയം", "നാഡിമിടിപ്പ്", "hrudayam"),
        "kn": ("ಹೃದಯ", "ನಾಡಿಮಿಡಿತ", "hrudaya"),
        "te": ("గుండె", "నాడి", "gunde"),
        "hi": ("दिल", "हृदय", "धड़कन"),
    }),

    # --- Gastroenterology ---------------------------------------------------
    Rule("GASTROENTEROLOGY", 3, {
        "en": (
            "stomach pain", "stomach ache", "abdominal pain", "pain in abdomen",
            "acidity", "acid reflux", "heartburn", "bloating", "indigestion",
            "loose motion", "loose motions", "diarrhoea", "diarrhea", "constipation",
            "jaundice", "yellow eyes", "piles", "blood in stool", "gastric",
        ),
        "ta": (
            "வயிற்று வலி", "வயிறு வலி", "வயிற்றுவலி", "அஜீரணம்", "பேதி",
            "மலச்சிக்கல்", "மஞ்சள் காமாலை", "நெஞ்செரிச்சல்",
            "vayitru vali", "vayiru vali", "pethi",
        ),
        "ml": (
            "വയറുവേദന", "വയറ് വേദന", "വയറിളക്കം", "ദഹനക്കേട്", "മലബന്ധം",
            "മഞ്ഞപ്പിത്തം", "നെഞ്ചെരിച്ചിൽ", "ഗ്യാസ്ട്രബിൾ",
            "vayaru vedana", "vayarilakkam", "malabandham",
        ),
        "kn": (
            "ಹೊಟ್ಟೆನೋವು", "ಹೊಟ್ಟೆ ನೋವು", "ಹೊಟ್ಟೆಯಲ್ಲಿ ನೋವು", "ಭೇದಿ",
            "ಮಲಬದ್ಧತೆ", "ಅಜೀರ್ಣ", "ಕಾಮಾಲೆ", "ಎದೆಯುರಿ", "ಗ್ಯಾಸ್ಟ್ರಿಕ್",
            "hotte novu", "hottenovu", "bhedi", "malabaddhate",
        ),
        "te": (
            "కడుపు నొప్పి", "కడుపునొప్పి", "కడుపులో నొప్పి", "విరేచనాలు",
            "మలబద్ధకం", "అజీర్ణం", "కామెర్లు", "గుండెల్లో మంట", "గ్యాస్ట్రిక్",
            "kadupu noppi", "virechanalu", "malabaddhakam",
        ),
        "hi": (
            "पेट दर्द", "पेट में दर्द", "गैस", "अपच", "दस्त", "कब्ज", "पीलिया",
            "सीने में जलन", "बवासीर",
            "pet dard", "pet me dard", "dast", "kabz",
        ),
    }),
    Rule("GASTROENTEROLOGY", 2, {
        "en": ("vomiting", "nausea", "feeling sick", "stomach", "abdomen", "liver", "intestine", "motion"),
        "ta": ("வாந்தி", "குமட்டல்", "வயிறு", "குடல்", "ஈரல்", "vaanthi"),
        "ml": ("ഛർദ്ദി", "ഓക്കാനം", "വയറ്", "കുടൽ", "കരൾ", "chardi", "vayaru"),
        "kn": ("ವಾಂತಿ", "ವಾಕರಿಕೆ", "ಹೊಟ್ಟೆ", "ಕರುಳು", "ಯಕೃತ್ತು", "vaanti", "hotte"),
        "te": ("వాంతి", "వికారం", "కడుపు", "పేగు", "కాలేయం", "vaanti", "kadupu"),
        "hi": ("उल्टी", "मतली", "जी मिचला", "पेट", "आँत", "जिगर", "ulti"),
    }),

    # --- Orthopaedics -------------------------------------------------------
    Rule("ORTHOPAEDICS", 3, {
        "en": (
            "back pain", "lower back pain", "knee pain", "joint pain", "shoulder pain",
            "neck pain", "hip pain", "ankle pain", "wrist pain", "sprain", "sprained",
            "fracture", "broken bone", "swollen joint", "cannot walk properly",
            "slipped disc", "leg pain after fall", "arthritis",
        ),
        "ta": (
            "முதுகுவலி", "முதுகு வலி", "முட்டி வலி", "மூட்டு வலி", "கழுத்து வலி",
            "எலும்பு முறிவு", "சுளுக்கு", "இடுப்பு வலி",
            "mudhugu vali", "mootu vali",
        ),
        "ml": (
            "നടുവേദന", "നടു വേദന", "മുട്ടുവേദന", "സന്ധിവേദന", "തോൾ വേദന",
            "കഴുത്ത് വേദന", "എല്ല് ഒടിഞ്ഞു", "ഉളുക്ക്", "വാതം",
            "naduvedana", "muttu vedana", "sandhi vedana",
        ),
        "kn": (
            "ಬೆನ್ನುನೋವು", "ಬೆನ್ನು ನೋವು", "ಮಂಡಿ ನೋವು", "ಕೀಲು ನೋವು", "ಭುಜ ನೋವು",
            "ಕುತ್ತಿಗೆ ನೋವು", "ಮೂಳೆ ಮುರಿತ", "ಉಳುಕು", "ಸಂಧಿವಾತ",
            "bennu novu", "mandi novu", "keelu novu",
        ),
        "te": (
            "నడుము నొప్పి", "వీపు నొప్పి", "మోకాలి నొప్పి", "కీళ్ల నొప్పులు",
            "భుజం నొప్పి", "మెడ నొప్పి", "ఎముక విరిగి", "బెణుకు", "కీళ్లవాతం",
            "nadumu noppi", "mokali noppi", "keella noppulu",
        ),
        "hi": (
            "कमर दर्द", "पीठ दर्द", "घुटने में दर्द", "जोड़ों में दर्द",
            "कंधे में दर्द", "हड्डी टूट", "मोच", "गठिया",
            "kamar dard", "ghutne me dard", "jodon me dard",
        ),
    }),
    Rule("ORTHOPAEDICS", 2, {
        "en": (
            "knee", "knees", "elbow", "shoulder", "ankle", "wrist", "hip", "spine",
            "bone", "bones", "joint", "joints", "muscle", "limping", "heel",
        ),
        "ta": ("முட்டி", "மூட்டு", "எலும்பு", "முதுகு", "தோள்பட்டை", "குதிகால்"),
        "ml": ("മുട്ട്", "സന്ധി", "എല്ല്", "നടു", "തോൾ", "കണങ്കാൽ", "muttu", "ellu"),
        "kn": ("ಮಂಡಿ", "ಕೀಲು", "ಮೂಳೆ", "ಬೆನ್ನು", "ಭುಜ", "ಹಿಮ್ಮಡಿ", "mandi", "moole"),
        "te": ("మోకాలు", "కీలు", "ఎముక", "వీపు", "భుజం", "మడమ", "mokalu", "emuka"),
        "hi": ("घुटना", "घुटने", "जोड़", "हड्डी", "कंधा", "कमर", "एड़ी", "पीठ"),
    }),

    # --- Dermatology --------------------------------------------------------
    Rule("DERMATOLOGY", 3, {
        "en": (
            "skin rash", "rash", "itching", "itchy skin", "boils", "pimples", "acne",
            "hair fall", "hair loss", "white patches", "dry skin", "skin peeling",
            "fungal", "ringworm", "nail problem", "eczema",
        ),
        "ta": (
            "தோல் அரிப்பு", "அரிப்பு", "சொறி", "முகப்பரு", "முடி உதிர்தல்",
            "படை", "வெண்புள்ளி",
            "arippu", "sori", "mudi udhirdhal",
        ),
        "ml": (
            "ചൊറിച്ചിൽ", "ത്വക്ക് രോഗം", "തടിപ്പ്", "മുഖക്കുരു", "മുടി കൊഴിച്ചിൽ",
            "വെള്ളപ്പാണ്ട്", "ഫംഗസ്", "ചിരങ്ങ്",
            "chorichil", "mudi kozhichil",
        ),
        "kn": (
            "ತುರಿಕೆ", "ಚರ್ಮ ರೋಗ", "ದದ್ದು", "ಮೊಡವೆ", "ಕೂದಲು ಉದುರು",
            "ಬಿಳಿ ಮಚ್ಚೆ", "ಹುಳುಕಡ್ಡಿ",
            "turike", "moodave", "koodalu uduru",
        ),
        "te": (
            "దురద", "చర్మ వ్యాధి", "దద్దుర్లు", "మొటిమలు", "జుట్టు రాలడం",
            "తెల్ల మచ్చలు", "తామర",
            "durada", "daddurlu", "juttu raaladam",
        ),
        "hi": (
            "त्वचा", "खुजली", "दाने", "चकत्ते", "फुंसी", "मुंहासे", "बाल झड़",
            "सफेद दाग", "दाद",
            "khujli", "khujali", "daane", "baal jhad",
        ),
    }),
    Rule("DERMATOLOGY", 2, {
        "en": ("skin", "nails", "scalp"),
        "ta": ("தோல்", "நகம்"),
        "ml": ("ത്വക്ക്", "ചർമ്മം", "നഖം", "charmam"),
        "kn": ("ಚರ್ಮ", "ಉಗುರು", "charma"),
        "te": ("చర్మం", "గోరు", "charmam"),
        "hi": ("त्वचा", "चमड़ी", "नाखून"),
    }),

    # --- ENT ----------------------------------------------------------------
    Rule("ENT", 3, {
        "en": (
            "ear pain", "earache", "ear discharge", "cannot hear", "hearing loss",
            "ringing in ear", "sore throat", "throat pain", "tonsils", "hoarse voice",
            "voice gone", "blocked nose", "runny nose", "sinus", "nose bleed",
            "sneezing", "snoring",
        ),
        "ta": (
            "காது வலி", "காது கேட்கவில்லை", "தொண்டை வலி", "மூக்கடைப்பு", "தும்மல்",
            "காதில் சீழ்", "குரல் கம்மல்",
            "kaadhu vali", "thondai vali", "mookadaippu",
        ),
        "ml": (
            "ചെവിവേദന", "ചെവി വേദന", "കേൾവിക്കുറവ്", "തൊണ്ടവേദന", "മൂക്കടപ്പ്",
            "തുമ്മൽ", "ചെവിയിൽ പഴുപ്പ്", "ടോൺസിൽ",
            "chevi vedana", "thonda vedana", "mookkadappu",
        ),
        "kn": (
            "ಕಿವಿ ನೋವು", "ಕಿವಿ ಕೇಳಿಸುತ್ತಿಲ್ಲ", "ಗಂಟಲು ನೋವು", "ಮೂಗು ಕಟ್ಟಿ",
            "ಸೀನು", "ಕಿವಿಯಲ್ಲಿ ಕೀವು", "ಟಾನ್ಸಿಲ್",
            "kivi novu", "gantalu novu", "moogu katti",
        ),
        "te": (
            "చెవి నొప్పి", "చెవి వినపడటం లేదు", "గొంతు నొప్పి", "ముక్కు దిబ్బడ",
            "తుమ్ములు", "చెవిలో చీము", "టాన్సిల్స్",
            "chevi noppi", "gontu noppi", "mukku dibbada",
        ),
        "hi": (
            "कान में दर्द", "कान बहना", "सुनाई नहीं", "गले में दर्द", "गला खराब",
            "नाक बंद", "छींक", "टॉन्सिल",
            "kaan me dard", "gale me dard", "gala kharab", "naak band",
        ),
    }),
    Rule("ENT", 2, {
        "en": ("ear", "ears", "throat", "nose", "tonsil", "tonsils"),
        "ta": ("காது", "தொண்டை", "மூக்கு"),
        "ml": ("ചെവി", "തൊണ്ട", "മൂക്ക്", "chevi", "thonda"),
        "kn": ("ಕಿವಿ", "ಗಂಟಲು", "ಮೂಗು", "kivi", "gantalu"),
        "te": ("చెవి", "గొంతు", "ముక్కు", "chevi", "gontu"),
        "hi": ("कान", "गला", "गले", "नाक"),
    }),

    # --- Ophthalmology ------------------------------------------------------
    Rule("OPHTHALMOLOGY", 3, {
        "en": (
            "eye pain", "red eye", "red eyes", "blurred vision", "blurry vision",
            "cannot see clearly", "watering eyes", "itchy eyes", "cataract",
            "eye discharge", "double vision", "spectacles power", "vision problem",
        ),
        "ta": (
            "கண் வலி", "கண் சிவப்பு", "மங்கலாக தெரிகிறது", "கண்ணில் நீர்",
            "கண்புரை", "பார்வை மங்கல்",
            "kan vali", "kan sivappu",
        ),
        "ml": (
            "കണ്ണുവേദന", "കണ്ണ് വേദന", "കണ്ണ് ചുവപ്പ്", "കാഴ്ച മങ്ങൽ",
            "കണ്ണിൽ നിന്ന് വെള്ളം", "തിമിരം",
            "kannu vedana", "kaazhcha mangal",
        ),
        "kn": (
            "ಕಣ್ಣು ನೋವು", "ಕಣ್ಣು ಕೆಂಪು", "ದೃಷ್ಟಿ ಮಂದ", "ಕಣ್ಣಿನಿಂದ ನೀರು",
            "ಕಣ್ಣಿನ ಪೊರೆ",
            "kannu novu", "drushti manda",
        ),
        "te": (
            "కంటి నొప్పి", "కళ్ళు ఎరుపు", "చూపు మందగించ", "కళ్ళ నుండి నీరు",
            "కంటిశుక్లం", "చూపు తగ్గి",
            "kanti noppi", "choopu mandaginchi",
        ),
        "hi": (
            "आंख में दर्द", "आँख में दर्द", "आंख लाल", "धुंधला दिख", "मोतियाबिंद",
            "आँख से पानी",
            "aankh me dard", "dhundhla dikh",
        ),
    }),
    Rule("OPHTHALMOLOGY", 2, {
        "en": ("eye", "eyes", "vision", "eyesight", "sight"),
        "ta": ("கண்", "கண்கள்", "பார்வை"),
        "ml": ("കണ്ണ്", "കാഴ്ച", "kannu", "kaazhcha"),
        "kn": ("ಕಣ್ಣು", "ದೃಷ್ಟಿ", "kannu", "drushti"),
        "te": ("కన్ను", "కళ్ళు", "చూపు", "kannu", "choopu"),
        "hi": ("आंख", "आँख", "आंखें", "नज़र", "दृष्टि"),
    }),

    Rule("OPHTHALMOLOGY", 4, {
        "en": ("itchy eyes", "itching eyes", "burning eyes"),
        "ta": ("கண் அரிப்பு",),
        "ml": ("കണ്ണിൽ ചൊറിച്ചിൽ",),
        "kn": ("ಕಣ್ಣಿನಲ್ಲಿ ತುರಿಕೆ",),
        "te": ("కళ్ళలో దురద",),
        "hi": ("आँखों में खुजली",),
    }),

    # --- Dental -------------------------------------------------------------
    Rule("DENTAL", 3, {
        "en": (
            "tooth pain", "toothache", "tooth ache", "gum pain", "bleeding gums",
            "cavity", "broken tooth", "wisdom tooth", "mouth ulcer", "bad breath",
        ),
        "ta": ("பல் வலி", "பல்வலி", "ஈறு வலி", "வாய் புண்", "பல் சொத்தை", "pal vali"),
        "ml": (
            "പല്ലുവേദന", "പല്ല് വേദന", "മോണ വേദന", "മോണയിൽ രക്തം", "വായ്പ്പുണ്ണ്",
            "പല്ല് പൊട്ടി",
            "pallu vedana", "mona vedana",
        ),
        "kn": (
            "ಹಲ್ಲು ನೋವು", "ಹಲ್ಲುನೋವು", "ವಸಡು ನೋವು", "ವಸಡಿನಿಂದ ರಕ್ತ", "ಬಾಯಿ ಹುಣ್ಣು",
            "hallu novu", "vasadu novu",
        ),
        "te": (
            "పంటి నొప్పి", "దంత నొప్పి", "చిగుళ్ల నొప్పి", "చిగుళ్ల నుండి రక్తం",
            "నోటి పుండు",
            "panti noppi", "chigulla noppi",
        ),
        "hi": (
            "दांत दर्द", "दाँत में दर्द", "मसूड़ों से खून", "मुंह में छाले",
            "daant dard", "daant me dard", "masudon se khoon",
        ),
    }),
    Rule("DENTAL", 2, {
        "en": ("tooth", "teeth", "gum", "gums", "molar"),
        "ta": ("பல்", "பல்லு", "ஈறு"),
        "ml": ("പല്ല്", "മോണ", "pallu", "mona"),
        "kn": ("ಹಲ್ಲು", "ವಸಡು", "hallu", "vasadu"),
        "te": ("పన్ను", "పళ్ళు", "చిగుళ్ళు", "pannu", "chigullu"),
        "hi": ("दांत", "दाँत", "मसूड़ा", "मसूड़े"),
    }),

    # --- Obstetrics & Gynaecology ------------------------------------------
    Rule("OBSTETRICS_GYNAECOLOGY", 3, {
        "en": (
            "pregnant", "pregnancy checkup", "antenatal", "missed period",
            "irregular periods", "period pain", "heavy periods", "white discharge",
            "menopause", "breast lump", "family planning", "infertility",
        ),
        "ta": (
            "கர்ப்பம்", "கர்ப்பிணி", "மாதவிடாய்", "மாத விலக்கு", "வெள்ளைப்படுதல்",
            "karpam", "maadhavidai",
        ),
        "ml": (
            "ഗർഭിണി", "ഗർഭം", "ആർത്തവം", "ആർത്തവ വേദന", "വെള്ളപോക്ക്",
            "മാസമുറ", "garbhini", "aarthavam",
        ),
        "kn": (
            "ಗರ್ಭಿಣಿ", "ಗರ್ಭ", "ಮುಟ್ಟು", "ಮುಟ್ಟಿನ ನೋವು", "ಬಿಳಿ ಸೆರಗು",
            "ಋತುಚಕ್ರ", "garbhini", "muttina novu",
        ),
        "te": (
            "గర్భిణి", "గర్భం", "నెలసరి", "రుతుస్రావం", "నెలసరి నొప్పి",
            "తెల్లబట్ట", "garbhini", "nelasari",
        ),
        "hi": (
            "गर्भवती", "गर्भावस्था", "माहवारी", "पीरियड", "मासिक धर्म", "सफेद पानी",
            "garbhvati", "mahvari", "masik dharm",
        ),
    }),

    Rule("OBSTETRICS_GYNAECOLOGY", 4, {
        "en": ("breast lump", "lump in breast", "lump in the breast"),
        "ta": ("மார்பகக் கட்டி",),
        "ml": ("സ്തനത്തിൽ മുഴ",),
        "kn": ("ಸ್ತನದಲ್ಲಿ ಗಡ್ಡೆ",),
        "te": ("రొమ్ములో గడ్డ",),
        "hi": ("स्तन में गांठ",),
    }),

    # --- Psychiatry ---------------------------------------------------------
    Rule("PSYCHIATRY", 4, {
        "en": ("clinical depression",),
        "ta": ("மனச்சோர்வு",),
        "ml": ("മാനസിക വിഷാദം",),
        "kn": ("ಮಾನಸಿಕ ಖಿನ್ನತೆ",),
        "te": ("మానసిక కుంగుబాటు",),
        "hi": ("मानसिक अवसाद",),
    }),
    Rule("PSYCHIATRY", 3, {
        "en": (
            "cannot sleep", "not sleeping", "insomnia", "anxiety", "anxious",
            "panic attack", "feeling low", "very sad", "depressed", "depression",
            "no interest in anything", "stress", "stressed", "hearing voices",
            "memory problem forgetting", "alcohol problem", "smoking addiction", "drug habit",
        ),
        "ta": (
            "தூக்கமின்மை", "தூக்கம் வரவில்லை", "பதட்டம்", "மன அழுத்தம்",
            "thookkaminmai", "mana azhutham",
        ),
        "ml": (
            "ഉറക്കമില്ലായ്മ", "ഉറക്കം വരുന്നില്ല", "വിഷാദം", "ഉത്കണ്ഠ", "മാനസിക സമ്മർദ്ദം",
            "പരിഭ്രമം",
            "urakkamillayma", "vishadam",
        ),
        "kn": (
            "ನಿದ್ರೆ ಬರುತ್ತಿಲ್ಲ", "ನಿದ್ರಾಹೀನತೆ", "ಖಿನ್ನತೆ", "ಆತಂಕ", "ಮಾನಸಿಕ ಒತ್ತಡ",
            "nidre barutilla", "khinnate", "aatanka",
        ),
        "te": (
            "నిద్ర పట్టడం లేదు", "నిద్రలేమి", "కుంగుబాటు", "ఆందోళన", "మానసిక ఒత్తిడి",
            "దిగులు",
            "nidra pattadam ledu", "aandolana",
        ),
        "hi": (
            "नींद नहीं आती", "चिंता", "घबराहट", "उदास", "तनाव", "मन नहीं लग", "अवसाद",
            "neend nahi aati", "ghabrahat", "udaas", "tanav",
        ),
    }),
    Rule("PSYCHIATRY", 2, {
        "en": ("mental", "mentally", "counselling", "counseling", "psychiatric"),
        "ta": ("மனநிலை", "மனநலம்"),
        "ml": ("മാനസിക", "മനസ്സ്", "manasika"),
        "kn": ("ಮಾನಸಿಕ", "ಮನಸ್ಸು", "maanasika"),
        "te": ("మానసిక", "మనసు", "maanasika"),
        "hi": ("मानसिक", "मन की हालत"),
    }),

    # --- Neurology ----------------------------------------------------------
    # Weight 4: these phrases *contain* the general term for headache, so at
    # equal weight the general rule would win the tie-break. A migraine is a
    # neurology complaint even though the patient said the word "headache".
    Rule("NEUROLOGY", 4, {
        "en": ("migraine", "severe headache for days", "headache every day", "headache daily"),
        "ta": ("ஒற்றைத் தலைவலி", "ஒற்றை தலைவலி", "தினமும் தலைவலி"),
        "ml": ("മൈഗ്രേൻ", "ചെന്നിക്കുത്ത്", "ദിവസവും തലവേദന", "maigrain"),
        "kn": ("ಮೈಗ್ರೇನ್", "ಅರ್ಧ ತಲೆನೋವು", "ಪ್ರತಿದಿನ ತಲೆನೋವು", "maigren"),
        "te": ("మైగ్రేన్", "పార్శ్వ తలనొప్పి", "రోజూ తలనొప్పి", "maigren"),
        "hi": ("माइग्रेन", "आधे सिर में दर्द", "रोज सिरदर्द", "migraine"),
    }),
    Rule("NEUROLOGY", 3, {
        "en": (
            "numbness in hands", "tingling in feet", "tremor", "hands shaking",
            "giddiness", "vertigo", "balance problem", "memory loss",
        ),
        "ta": ("கை மரத்துப்போ", "தலைசுற்றல்", "கை நடுக்கம்", "கை நடுங்கு", "thalai sutral"),
        "ml": (
            "കൈ മരവിപ്പ്", "തലകറക്കം", "കൈ വിറയൽ", "ഓർമ്മക്കുറവ്",
            "thalakarakkam", "maravippu",
        ),
        "kn": ("ಕೈ ಮರಗಟ್ಟು", "ತಲೆಸುತ್ತು", "ಕೈ ನಡುಕ", "ಮರೆವು", "talesuttu", "maragattu"),
        "te": (
            "చేతులు తిమ్మిరి", "తల తిరుగుతోంది", "చేతి వణుకు", "మతిమరుపు",
            "tala tirugutondi", "timmiri",
        ),
        "hi": (
            "हाथ सुन्न", "झुनझुनी", "चक्कर आना", "कंपन", "याददाश्त",
            "chakkar aana", "haath sunn",
        ),
    }),
    Rule("NEUROLOGY", 2, {
        "en": ("nerve", "nerves", "brain"),
        "ta": ("நரம்பு", "மூளை"),
        "ml": ("ഞരമ്പ്", "തലച്ചോറ്", "njarambu"),
        "kn": ("ನರ", "ಮೆದುಳು", "medulu"),
        "te": ("నరం", "నరాలు", "మెదడు", "medadu"),
        "hi": ("नस", "दिमाग", "मस्तिष्क"),
    }),

    # --- Urology ------------------------------------------------------------
    Rule("UROLOGY", 3, {
        "en": (
            "burning urination", "burning while passing urine", "frequent urination",
            "cannot pass urine", "blood in urine", "kidney stone", "stone in kidney",
            "urine infection", "swelling in testicle",
        ),
        "ta": (
            "சிறுநீர் எரிச்சல்", "சிறுநீர் கழிக்க முடியவில்லை", "சிறுநீரகக் கல்",
            "அடிக்கடி சிறுநீர்",
            "siruneer erichal",
        ),
        "ml": (
            "മൂത്രത്തിൽ എരിച്ചിൽ", "മൂത്രം പോകുന്നില്ല", "മൂത്രാശയ കല്ല്",
            "ഇടയ്ക്കിടെ മൂത്രം", "മൂത്രത്തിൽ രക്തം",
            "mootrathil erichil", "vrukka kallu",
        ),
        "kn": (
            "ಮೂತ್ರ ಉರಿ", "ಮೂತ್ರ ಬರುತ್ತಿಲ್ಲ", "ಕಿಡ್ನಿ ಕಲ್ಲು", "ಮೂತ್ರಪಿಂಡದ ಕಲ್ಲು",
            "ಪದೇ ಪದೇ ಮೂತ್ರ",
            "mootra uri", "kidney kallu",
        ),
        "te": (
            "మూత్రంలో మంట", "మూత్రం రావడం లేదు", "కిడ్నీలో రాయి", "మూత్రపిండాల రాయి",
            "తరచుగా మూత్రం", "మూత్రంలో రక్తం",
            "mootramlo manta", "kidneylo raayi",
        ),
        "hi": (
            "पेशाब में जलन", "पेशाब नहीं आ रहा", "पेशाब में खून", "पथरी",
            "बार बार पेशाब",
            "peshab me jalan", "pathri",
        ),
    }),
    Rule("UROLOGY", 2, {
        "en": ("urine", "urination", "urinate", "bladder", "kidney", "kidneys", "prostate"),
        "ta": ("சிறுநீர்", "சிறுநீரகம்"),
        "ml": ("മൂത്രം", "വൃക്ക", "mootram", "vrukka"),
        "kn": ("ಮೂತ್ರ", "ಮೂತ್ರಪಿಂಡ", "mootra"),
        "te": ("మూత్రం", "మూత్రపిండం", "కిడ్నీ", "mootram"),
        "hi": ("पेशाब", "मूत्र", "गुर्दा", "किडनी"),
    }),

    # --- General Surgery ----------------------------------------------------
    Rule("GENERAL_SURGERY", 3, {
        "en": (
            "lump", "swelling in abdomen", "hernia", "appendix pain",
            "wound not healing", "abscess", "cyst", "stitches", "dressing for wound",
        ),
        "ta": ("கட்டி", "குடலிறக்கம்", "ஆறாத புண்", "சீழ்க்கட்டி"),
        "ml": ("മുഴ", "ഹെർണിയ", "ഉണങ്ങാത്ത മുറിവ്", "പഴുപ്പ് കെട്ടി", "muzha"),
        "kn": ("ಗಡ್ಡೆ", "ಅಂಡವಾಯು", "ಗುಣವಾಗದ ಗಾಯ", "ಕೀವು ಗಡ್ಡೆ", "gadde"),
        "te": ("గడ్డ", "కణితి", "హెర్నియా", "మానని గాయం", "చీము గడ్డ", "gadda"),
        "hi": ("गांठ", "हर्निया", "फोड़ा", "घाव नहीं भर"),
    }),

    # --- General Medicine ---------------------------------------------------
    # Weight 3: non-specific as a *disease*, but the department is not in doubt.
    # Fever, body ache and weakness are exactly what a general OPD is for.
    Rule("GENERAL_MEDICINE", 3, {
        "en": (
            "fever", "high temperature", "chills", "shivering", "body pain",
            "body ache", "weakness", "tiredness", "fatigue", "no appetite",
            "weight loss", "headache", "cold",
        ),
        "ta": (
            "காய்ச்சல்", "உடல் வலி", "சோர்வு", "பசியின்மை", "தலைவலி", "ஜலதோஷம்",
            "குளிர் நடுக்கம்",
            "kaaichal", "kaichal", "udal vali", "sorvu", "thalaivali",
        ),
        "ml": (
            "പനി", "ശരീരവേദന", "ക്ഷീണം", "വിശപ്പില്ലായ്മ", "തലവേദന", "ജലദോഷം",
            "തണുപ്പ് വിറയൽ",
            "pani", "shareera vedana", "ksheenam", "thalavedana",
        ),
        "kn": (
            "ಜ್ವರ", "ಮೈ ಕೈ ನೋವು", "ಸುಸ್ತು", "ಹಸಿವಿಲ್ಲ", "ತಲೆನೋವು", "ಶೀತ",
            "ಚಳಿ ಜ್ವರ",
            "jvara", "sustu", "talenovu", "sheeta",
        ),
        "te": (
            "జ్వరం", "ఒళ్ళు నొప్పులు", "నీరసం", "ఆకలి లేదు", "తలనొప్పి", "జలుబు",
            "చలి జ్వరం",
            "jvaram", "neerasam", "talanoppi", "jalubu",
        ),
        "hi": (
            "बुखार", "बदन दर्द", "कमजोरी", "थकान", "भूख नहीं", "सिरदर्द",
            "सर दर्द", "जुकाम",
            "bukhar", "badan dard", "kamzori", "thakan", "sirdard", "sar dard", "jukam",
        ),
    }),
    # Weight 2: genuinely vague, could belong almost anywhere.
    Rule("GENERAL_MEDICINE", 2, {
        "en": (
            "sugar check", "blood pressure check", "general checkup", "not feeling well",
            "feeling unwell", "check up", "diabetes", "bp check",
        ),
        "ta": ("உடல்நிலை சரியில்லை", "சர்க்கரை பரிசோதனை", "பொது பரிசோதனை"),
        "ml": ("സുഖമില്ല", "ഷുഗർ പരിശോധന", "പൊതു പരിശോധന", "sukhamilla"),
        "kn": ("ಆರೋಗ್ಯ ಸರಿಯಿಲ್ಲ", "ಸಕ್ಕರೆ ಪರೀಕ್ಷೆ", "ಸಾಮಾನ್ಯ ತಪಾಸಣೆ"),
        "te": ("ఒంట్లో బాగాలేదు", "షుగర్ పరీక్ష", "సాధారణ పరీక్ష"),
        "hi": ("तबीयत ठीक नहीं", "जाँच करवाना", "शुगर जांच"),
    }),
)


# --------------------------------------------------------------------------
# Normalisation
# --------------------------------------------------------------------------

_WHITESPACE = re.compile(r"\s+")

# Indic combining marks (matras) are Unicode category Mn/Mc, which ``\w`` does
# not match, so every script in use is listed explicitly or vowel signs would
# be stripped out as punctuation.
_SCRIPTS = (
    "ऀ-ॿ"  # Devanagari  (Hindi)
    "஀-௿"  # Tamil
    "ఀ-౿"  # Telugu
    "ಀ-೿"  # Kannada
    "ഀ-ൿ"  # Malayalam
)
_PUNCTUATION = re.compile(rf"[^\w\s{_SCRIPTS}]", flags=re.UNICODE)

#: Word-level folding so everyday phrasing matches the table. Indian English
#: uses "paining" where the table says "pain"; "my knee has been paining"
#: should land in the same place as "knee pain".
_SYNONYMS = {
    "paining": "pain",
    "pains": "pain",
    "painful": "pain",
    "aching": "pain",
    "ache": "pain",
    "aches": "pain",
    "hurting": "pain",
    "hurt": "pain",
    "hurts": "pain",
    "sore": "pain",
    "swollen": "swelling",
    "vomited": "vomiting",
    "vomit": "vomiting",
    "vomits": "vomiting",
    "coughs": "cough",
    "itches": "itching",
    "itchy": "itching",
    "feverish": "fever",
    "stomachache": "stomach pain",
    "tummy": "stomach",
    "belly": "stomach",
    "giddiness": "giddy",
    "breathe": "breathing",
}


def normalise(text: str) -> str:
    """Lowercase, strip punctuation and zero-width joiners, fold synonyms.

    NFC keeps combining marks attached to their base letters, so a phrase typed
    on a phone matches a phrase written in the tables above. Zero-width joiners
    are removed from both sides, so a word typed with one still matches a table
    entry written without it.
    """
    text = unicodedata.normalize("NFC", text or "")
    text = text.replace("‌", "").replace("‍", "")
    text = text.lower()
    text = _PUNCTUATION.sub(" ", text)
    words = [_SYNONYMS.get(w, w) for w in _WHITESPACE.split(text) if w]
    return " ".join(words).strip()


# --------------------------------------------------------------------------
# Patient-facing text, per language
# --------------------------------------------------------------------------

DISCLAIMERS: dict[str, str] = {
    "en": (
        "MediQueue AI only suggests which department to visit, based on the words you used. "
        "It does not diagnose any illness. A doctor will examine you at the hospital."
    ),
    "ta": (
        "நீங்கள் பயன்படுத்திய வார்த்தைகளின் அடிப்படையில் எந்தப் பிரிவுக்குச் செல்ல வேண்டும் "
        "என்பதை மட்டுமே MediQueue AI பரிந்துரைக்கிறது. இது எந்த நோயையும் கண்டறியவில்லை. "
        "மருத்துவமனையில் மருத்துவர் உங்களைப் பரிசோதிப்பார்."
    ),
    "ml": (
        "നിങ്ങൾ പറഞ്ഞ വാക്കുകളെ അടിസ്ഥാനമാക്കി ഏത് വിഭാഗത്തിൽ പോകണം എന്നു മാത്രമാണ് "
        "MediQueue AI നിർദ്ദേശിക്കുന്നത്. ഇത് ഒരു രോഗവും നിർണ്ണയിക്കുന്നില്ല. "
        "ആശുപത്രിയിൽ ഡോക്ടർ നിങ്ങളെ പരിശോധിക്കും."
    ),
    "kn": (
        "ನೀವು ಬಳಸಿದ ಪದಗಳ ಆಧಾರದ ಮೇಲೆ ಯಾವ ವಿಭಾಗಕ್ಕೆ ಹೋಗಬೇಕು ಎಂದು ಮಾತ್ರ MediQueue AI "
        "ಸೂಚಿಸುತ್ತದೆ. ಇದು ಯಾವುದೇ ರೋಗವನ್ನು ಪತ್ತೆ ಮಾಡುವುದಿಲ್ಲ. "
        "ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ವೈದ್ಯರು ನಿಮ್ಮನ್ನು ಪರೀಕ್ಷಿಸುತ್ತಾರೆ."
    ),
    "te": (
        "మీరు ఉపయోగించిన పదాల ఆధారంగా ఏ విభాగానికి వెళ్లాలో మాత్రమే MediQueue AI "
        "సూచిస్తుంది. ఇది ఏ వ్యాధినీ నిర్ధారించదు. "
        "ఆసుపత్రిలో డాక్టర్ మిమ్మల్ని పరీక్షిస్తారు."
    ),
    "hi": (
        "MediQueue AI केवल आपके बताए शब्दों के आधार पर विभाग सुझाता है। "
        "यह किसी बीमारी की पहचान नहीं करता। अस्पताल में डॉक्टर आपकी जाँच करेंगे।"
    ),
}

#: Kept for callers that imported the old single-language name.
DISCLAIMER = DISCLAIMERS["en"]

EMERGENCY_ADVICE: dict[str, str] = {
    "en": (
        f"This can be an emergency. Do not wait for a token - call {EMERGENCY_NUMBER} now "
        "for a free ambulance, or go straight to the nearest emergency department."
    ),
    "ta": (
        f"இது அவசர நிலையாக இருக்கலாம். டோக்கனுக்காக காத்திருக்க வேண்டாம் - உடனே "
        f"{EMERGENCY_NUMBER} என்ற எண்ணை அழைத்து இலவச ஆம்புலன்ஸ் பெறுங்கள், அல்லது "
        "அருகிலுள்ள அவசர சிகிச்சைப் பிரிவுக்கு நேரடியாகச் செல்லுங்கள்."
    ),
    "ml": (
        f"ഇത് അടിയന്തര സാഹചര്യമാകാം. ടോക്കണിനായി കാത്തിരിക്കരുത് - ഉടൻ "
        f"{EMERGENCY_NUMBER} എന്ന നമ്പറിൽ വിളിച്ച് സൗജന്യ ആംബുലൻസ് വരുത്തുക, അല്ലെങ്കിൽ "
        "അടുത്തുള്ള അത്യാഹിത വിഭാഗത്തിലേക്ക് നേരിട്ട് പോകുക."
    ),
    "kn": (
        f"ಇದು ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಾಗಿರಬಹುದು. ಟೋಕನ್‌ಗಾಗಿ ಕಾಯಬೇಡಿ - ಈಗಲೇ "
        f"{EMERGENCY_NUMBER} ಗೆ ಕರೆ ಮಾಡಿ ಉಚಿತ ಆಂಬ್ಯುಲೆನ್ಸ್ ಪಡೆಯಿರಿ, ಅಥವಾ "
        "ಹತ್ತಿರದ ತುರ್ತು ವಿಭಾಗಕ್ಕೆ ನೇರವಾಗಿ ಹೋಗಿ."
    ),
    "te": (
        f"ఇది అత్యవసర పరిస్థితి కావచ్చు. టోకెన్ కోసం వేచి ఉండకండి - వెంటనే "
        f"{EMERGENCY_NUMBER} కు కాల్ చేసి ఉచిత అంబులెన్స్ పిలవండి, లేదా "
        "దగ్గరలోని అత్యవసర విభాగానికి నేరుగా వెళ్లండి."
    ),
    "hi": (
        f"यह आपातकाल हो सकता है। टोकन का इंतज़ार न करें - तुरंत {EMERGENCY_NUMBER} पर "
        "कॉल करके मुफ़्त एम्बुलेंस बुलाएँ, या सीधे पास के आपातकालीन विभाग जाएँ।"
    ),
}

#: Short headline shown on the red emergency screen, above the 108 button.
EMERGENCY_HEADLINE: dict[str, str] = {
    "en": "Booking is stopped. This needs emergency care.",
    "ta": "முன்பதிவு நிறுத்தப்பட்டது. இதற்கு அவசர சிகிச்சை தேவை.",
    "ml": "ബുക്കിംഗ് നിർത്തി. ഇതിന് അടിയന്തര ചികിത്സ വേണം.",
    "kn": "ಬುಕಿಂಗ್ ನಿಲ್ಲಿಸಲಾಗಿದೆ. ಇದಕ್ಕೆ ತುರ್ತು ಚಿಕಿತ್ಸೆ ಬೇಕು.",
    "te": "బుకింగ్ ఆపివేయబడింది. దీనికి అత్యవసర చికిత్స అవసరం.",
    "hi": "बुकिंग रोक दी गई है। इसके लिए आपातकालीन इलाज चाहिए।",
}

#: Label for the call button.
CALL_AMBULANCE_LABEL: dict[str, str] = {
    "en": f"Call {EMERGENCY_NUMBER} for a free ambulance",
    "ta": f"இலவச ஆம்புலன்ஸுக்கு {EMERGENCY_NUMBER} ஐ அழைக்கவும்",
    "ml": f"സൗജന്യ ആംബുലൻസിനായി {EMERGENCY_NUMBER} വിളിക്കുക",
    "kn": f"ಉಚಿತ ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗಾಗಿ {EMERGENCY_NUMBER} ಗೆ ಕರೆ ಮಾಡಿ",
    "te": f"ఉచిత అంబులెన్స్ కోసం {EMERGENCY_NUMBER} కు కాల్ చేయండి",
    "hi": f"मुफ़्त एम्बुलेंस के लिए {EMERGENCY_NUMBER} पर कॉल करें",
}

FALLBACK_NOTE: dict[str, str] = {
    "en": (
        "We could not tell which department fits what you described, so General "
        "Medicine is suggested. A general physician can refer you onward."
    ),
    "ta": (
        "நீங்கள் கூறியதற்கு எந்தப் பிரிவு பொருந்தும் எனத் தெரியவில்லை, எனவே பொது "
        "மருத்துவம் பரிந்துரைக்கப்படுகிறது. பொது மருத்துவர் உங்களை மற்ற பிரிவுக்கு "
        "அனுப்பி வைப்பார்."
    ),
    "ml": (
        "നിങ്ങൾ പറഞ്ഞതിന് ഏത് വിഭാഗമാണ് ചേരുക എന്ന് മനസ്സിലായില്ല, അതിനാൽ ജനറൽ "
        "മെഡിസിൻ നിർദ്ദേശിക്കുന്നു. ജനറൽ ഡോക്ടർക്ക് നിങ്ങളെ മറ്റ് വിഭാഗത്തിലേക്ക് "
        "റഫർ ചെയ്യാം."
    ),
    "kn": (
        "ನೀವು ಹೇಳಿದ್ದಕ್ಕೆ ಯಾವ ವಿಭಾಗ ಸರಿಹೊಂದುತ್ತದೆ ಎಂದು ತಿಳಿಯಲಿಲ್ಲ, ಆದ್ದರಿಂದ ಸಾಮಾನ್ಯ "
        "ವೈದ್ಯಕೀಯ ವಿಭಾಗವನ್ನು ಸೂಚಿಸಲಾಗಿದೆ. ಸಾಮಾನ್ಯ ವೈದ್ಯರು ನಿಮ್ಮನ್ನು ಬೇರೆ ವಿಭಾಗಕ್ಕೆ "
        "ಕಳುಹಿಸಬಹುದು."
    ),
    "te": (
        "మీరు చెప్పినదానికి ఏ విభాగం సరిపోతుందో తెలియలేదు, కాబట్టి జనరల్ మెడిసిన్ "
        "సూచించబడింది. జనరల్ డాక్టర్ మిమ్మల్ని వేరే విభాగానికి పంపగలరు."
    ),
    "hi": (
        "आपने जो बताया उसके लिए कौन सा विभाग सही है यह पता नहीं चला, इसलिए सामान्य "
        "चिकित्सा सुझाई गई है। सामान्य डॉक्टर आपको आगे भेज सकते हैं।"
    ),
}


def _text(table: dict[str, str], language: str) -> str:
    return table.get(language) or table[DEFAULT_LANGUAGE]


# --------------------------------------------------------------------------
# Danger-sign check
# --------------------------------------------------------------------------


_LATIN_ONLY = re.compile(r"^[a-z0-9 ]+$")


@lru_cache(maxsize=8192)
def _latin_matcher(phrase: str) -> re.Pattern[str]:
    """Whole-word matcher for a Latin phrase, tolerating a plural s."""
    pattern = re.escape(phrase).replace(r"\ ", r"\s+")
    return re.compile(rf"(?<![a-z0-9]){pattern}s?(?![a-z0-9])")


def phrase_in(text: str, phrase: str) -> bool:
    """Does a normalised table phrase occur in normalised patient text?

    Two different rules, because the scripts behave differently.

    **Latin script** (English, and the romanised spellings people type without
    an Indic keyboard) matches whole words only, tolerating a plural *s*. A
    bare substring test matched the Malayalam romanisation ``pani`` ("fever")
    inside the English word ``panic``, which sent a panic attack to General
    Medicine.

    **Indic scripts** match anywhere that is flush with a word boundary on at
    least one side. Tamil, Malayalam, Kannada and Telugu glue words together
    and hang case endings off the back, so both ends have to be allowed to run
    into neighbouring text: ``വേദന`` has to be found inside ``വയറുവേദന``, and
    ``కడుపు నొప్పి`` inside ``కడుపు నొప్పితో``. Requiring one anchored end is
    what stops a run of letters matching across syllables in the middle of an
    unrelated word - ``नस`` ("nerve") sits inside ``मानसिक`` ("mental") and was
    sending mental-health complaints to Neurology.
    """
    if not phrase or not text:
        return False
    if _LATIN_ONLY.match(phrase):
        return _latin_matcher(phrase).search(text) is not None
    span = len(phrase)
    start = 0
    while True:
        i = text.find(phrase, start)
        if i < 0:
            return False
        end = i + span
        if i == 0 or text[i - 1] == " " or end == len(text) or text[end] == " ":
            return True
        start = i + 1


#: Anusvara: the nasal mark a Malayalam, Telugu or Kannada noun ends in, and
#: drops before a case ending. വയറിളക്കം ("diarrhoea") becomes വയറിളക്കവും
#: ("and diarrhoea"); జ్వరం ("fever") becomes జ్వరానికి ("for the fever"). The
#: table holds the dictionary form, so the stem is indexed as well.
_ANUSVARA = {"\u0d02", "\u0c02", "\u0c82"}

#: A stem with fewer letters than this is too likely to begin an unrelated
#: word. Letters, not code points: vowel signs and the virama are combining
#: marks, so വിഷ is three code points but only two letters. Counting code
#: points let the stem of വിഷം ("poison") match the start of വിഷാദം
#: ("depression"), and blocked a mental-health complaint as a poisoning.
_MIN_STEM_LETTERS = 3


def _letters(word: str) -> int:
    return sum(1 for ch in word if unicodedata.category(ch).startswith("L"))


def _variants(norm_phrase: str) -> tuple[str, ...]:
    """The phrase, plus its suffix-ready stem if it ends in an anusvara."""
    if norm_phrase and norm_phrase[-1] in _ANUSVARA:
        stem = norm_phrase[:-1]
        last_word = stem.rsplit(" ", 1)[-1]
        if _letters(last_word) >= _MIN_STEM_LETTERS:
            return (norm_phrase, stem)
    return (norm_phrase,)


#: (sign, normalised phrases), built once so a request normalises only the
#: patient's own text.
_DANGER_INDEX: tuple[tuple[DangerSign, tuple[str, ...]], ...] = tuple(
    (
        sign,
        tuple(
            dict.fromkeys(
                v
                for n in (normalise(p) for p in sign.phrases)
                if n
                for v in _variants(n)
            )
        ),
    )
    for sign in DANGER_SIGNS
)

#: (department, weight, normalised phrase, original phrase), built once.
_RULE_INDEX: tuple[tuple[str, int, str, str], ...] = tuple(
    (rule.department, rule.weight, variant, phrase)
    for rule in DEPARTMENT_RULES
    for phrase in rule.phrases
    if normalise(phrase)
    for variant in _variants(normalise(phrase))
)


def find_danger_signs(text: str) -> list[DangerSign]:
    """Every red flag the text matches. Literal phrase rules, no scoring."""
    norm = normalise(text)
    if not norm:
        return []
    hits = []
    for sign, phrases in _DANGER_INDEX:
        if any(phrase_in(norm, p) for p in phrases):
            hits.append(sign)
    return hits


# --------------------------------------------------------------------------
# Department matching
# --------------------------------------------------------------------------


def _score_departments(norm: str) -> dict[str, tuple[int, list[str]]]:
    """Total weight and matched phrases per department.

    A phrase that is contained in another phrase matched for the *same*
    department is dropped before scoring, so one complaint is counted once.
    Without this, "yellow eyes" scored Ophthalmology 4 (for "eye" *and* "eyes")
    against Gastroenterology 3, and jaundice went to the eye clinic.
    """
    hits: dict[str, list[tuple[str, int, str]]] = {}
    for department, weight, norm_phrase, original in _RULE_INDEX:
        if phrase_in(norm, norm_phrase):
            hits.setdefault(department, []).append((norm_phrase, weight, original))

    scores: dict[str, tuple[int, list[str]]] = {}
    for department, found in hits.items():
        texts = [t for t, _, _ in found]
        best: dict[str, tuple[int, str]] = {}
        for norm_phrase, weight, original in found:
            if any(norm_phrase != other and norm_phrase in other for other in texts):
                continue  # a longer phrase for this department already covers it
            if norm_phrase not in best or weight > best[norm_phrase][0]:
                best[norm_phrase] = (weight, original)
        if best:
            scores[department] = (
                sum(w for w, _ in best.values()),
                [original for _, original in best.values()],
            )
    return scores


def triage_best_of(candidates: list[str], language: str | None = None) -> dict:
    """Triage several speech alternatives and keep the most useful answer.

    A speech recogniser returns a ranked list of guesses, and for medical words
    its first guess is often not the right one: "fever" comes back as "favour",
    "chest pain" as "just pain". Rather than throw that information away, every
    alternative is triaged and the best answer is kept.

    Two rules, in this order:

    1. **Any alternative with a danger sign wins outright.** If one reading of
       what the patient said is "chest pain", the booking is blocked, even if
       the recogniser ranked a harmless reading first. A false alarm costs a
       phone call; a missed red flag does not.
    2. Otherwise the alternative that matched the symptom table most strongly
       wins. Ties go to the earlier candidate, which is the recogniser's own
       preferred reading.
    """
    texts = [t for t in (c.strip() for c in candidates if c) if t]
    if not texts:
        return triage("", language=language)

    results = [triage(text, language=language) for text in texts]

    for result in results:
        if result["blocked"]:
            result["considered"] = texts
            return result

    best_index = max(
        range(len(results)), key=lambda i: (results[i].get("score", 0), -i)
    )
    best = results[best_index]
    best["considered"] = texts
    best["chosen_alternative"] = best_index
    return best


def triage(text: str, language: str | None = None) -> dict:
    """Turn what the patient said into a department, or block the booking.

    ``language`` overrides script detection, for a patient who speaks Tamil but
    types in Latin letters: the web app passes the language they picked. It
    only decides which language we answer in, never which department is chosen.

    The returned dict never contains a disease name. ``matched_terms`` echoes
    the patient's own words back so the suggestion is explainable.
    """
    detected = detect_language(text)
    # A script in the text is hard evidence; the picked language is a hint that
    # only applies when the patient typed in Latin letters.
    reply_lang = detected if detected != DEFAULT_LANGUAGE else (language or DEFAULT_LANGUAGE)
    if reply_lang not in LANGUAGE_CODES:
        reply_lang = DEFAULT_LANGUAGE

    norm = normalise(text)

    danger = find_danger_signs(text)
    if danger:
        return {
            "blocked": True,
            "emergency": True,
            "danger_signs": [{"code": s.code, "label": s.label} for s in danger],
            "advice": _text(EMERGENCY_ADVICE, reply_lang),
            "headline": _text(EMERGENCY_HEADLINE, reply_lang),
            "call_label": _text(CALL_AMBULANCE_LABEL, reply_lang),
            "emergency_number": EMERGENCY_NUMBER,
            "department": None,
            "department_name": None,
            "department_name_local": None,
            "alternatives": [],
            "matched_terms": [],
            "score": 0,
            "confidence": "rule",
            "language": reply_lang,
            "detected_language": detected,
            "transcript": text,
            "disclaimer": _text(DISCLAIMERS, reply_lang),
        }

    scores = _score_departments(norm)

    # A child mentioned alongside a body complaint goes to Paediatrics: the
    # department follows the patient's age, not only the symptom.
    if "PAEDIATRICS" in scores and len(scores) > 1:
        weight, matched = scores["PAEDIATRICS"]
        scores["PAEDIATRICS"] = (weight + 4, matched)

    if not scores:
        return {
            "blocked": False,
            "emergency": False,
            "danger_signs": [],
            "advice": None,
            "headline": None,
            "call_label": None,
            "emergency_number": EMERGENCY_NUMBER,
            "department": FALLBACK_DEPARTMENT,
            "department_name": DEPARTMENTS[FALLBACK_DEPARTMENT].name,
            "department_name_local": department_name(FALLBACK_DEPARTMENT, reply_lang),
            "alternatives": [],
            "matched_terms": [],
            "score": 0,
            "confidence": "fallback",
            "language": reply_lang,
            "detected_language": detected,
            "transcript": text,
            "disclaimer": _text(FALLBACK_NOTE, reply_lang) + " " + _text(DISCLAIMERS, reply_lang),
        }

    ranked = sorted(scores.items(), key=lambda kv: (-kv[1][0], kv[0]))
    best_code, (best_weight, best_matched) = ranked[0]

    return {
        "blocked": False,
        "emergency": False,
        "danger_signs": [],
        "advice": None,
        "headline": None,
        "call_label": None,
        "emergency_number": EMERGENCY_NUMBER,
        "department": best_code,
        "department_name": DEPARTMENTS[best_code].name,
        "department_name_local": department_name(best_code, reply_lang),
        "alternatives": [
            {
                "department": code,
                "department_name": DEPARTMENTS[code].name,
                "department_name_local": department_name(code, reply_lang),
            }
            for code, _ in ranked[1:4]
        ],
        "matched_terms": sorted(set(best_matched)),
        "score": best_weight,
        "confidence": (
            "high" if best_weight >= 5 else "medium" if best_weight >= 3 else "low"
        ),
        "language": reply_lang,
        "detected_language": detected,
        "transcript": text,
        "disclaimer": _text(DISCLAIMERS, reply_lang),
    }
