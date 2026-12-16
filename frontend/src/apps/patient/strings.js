/**
 * The patient app's own words, in all six languages.
 *
 * Only the frame is here - tab names, headings, the buttons a patient has to
 * find. Medical text (departments, the disclaimer, the 108 advice) comes from
 * the backend's triage tables, so there is one place to review it.
 *
 * Research behind this (see docs/UX-RESEARCH.md): first-time, low-literacy
 * users in India cannot use text-only interfaces, and do markedly better with
 * icons, voice and their own language. So every tab carries an icon as well
 * as a word, and the word is in the language the patient chose.
 */

export const LANGUAGE_KEY = 'mediqueue.language'

const STRINGS = {
  tabFind: {
    en: 'Find care',
    ta: 'சிகிச்சை தேடு',
    ml: 'ചികിത്സ തേടുക',
    kn: 'ಚಿಕಿತ್ಸೆ ಹುಡುಕಿ',
    te: 'చికిత్స వెతకండి',
    hi: 'इलाज खोजें',
  },
  tabToken: {
    en: 'My token',
    ta: 'என் டோக்கன்',
    ml: 'എന്റെ ടോക്കൺ',
    kn: 'ನನ್ನ ಟೋಕನ್',
    te: 'నా టోకెన్',
    hi: 'मेरा टोकन',
  },
  tabAccount: {
    en: 'Account',
    ta: 'கணக்கு',
    ml: 'അക്കൗണ്ട്',
    kn: 'ಖಾತೆ',
    te: 'ఖాతా',
    hi: 'खाता',
  },
  emergency: {
    en: 'Emergency',
    ta: 'அவசரம்',
    ml: 'അടിയന്തരം',
    kn: 'ತುರ್ತು',
    te: 'అత్యవసరం',
    hi: 'आपातकाल',
  },
  signInToBook: {
    en: 'Sign in to book your token',
    ta: 'டோக்கன் பதிவு செய்ய உள்நுழையவும்',
    ml: 'ടോക്കൺ ബുക്ക് ചെയ്യാൻ സൈൻ ഇൻ ചെയ്യുക',
    kn: 'ಟೋಕನ್ ಬುಕ್ ಮಾಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ',
    te: 'టోకెన్ బుక్ చేయడానికి సైన్ ఇన్ చేయండి',
    hi: 'टोकन बुक करने के लिए साइन इन करें',
  },
  noToken: {
    en: 'You have no token yet',
    ta: 'உங்களிடம் இன்னும் டோக்கன் இல்லை',
    ml: 'നിങ്ങൾക്ക് ഇതുവരെ ടോക്കൺ ഇല്ല',
    kn: 'ನಿಮ್ಮ ಬಳಿ ಇನ್ನೂ ಟೋಕನ್ ಇಲ್ಲ',
    te: 'మీకు ఇంకా టోకెన్ లేదు',
    hi: 'आपके पास अभी कोई टोकन नहीं है',
  },
  stepTell: {
    en: 'Tell us',
    ta: 'சொல்லுங்கள்',
    ml: 'പറയൂ',
    kn: 'ಹೇಳಿ',
    te: 'చెప్పండి',
    hi: 'बताइए',
  },
  stepChoose: {
    en: 'Choose hospital',
    ta: 'மருத்துவமனை தேர்வு',
    ml: 'ആശുപത്രി തിരഞ്ഞെടുക്കുക',
    kn: 'ಆಸ್ಪತ್ರೆ ಆಯ್ಕೆ',
    te: 'ఆసుపత్రి ఎంపిక',
    hi: 'अस्पताल चुनें',
  },
  stepToken: {
    en: 'Get token',
    ta: 'டோக்கன் பெறுக',
    ml: 'ടോക്കൺ നേടുക',
    kn: 'ಟೋಕನ್ ಪಡೆಯಿರಿ',
    te: 'టోకెన్ పొందండి',
    hi: 'टोकन लें',
  },
}

export function t(key, language) {
  const entry = STRINGS[key]
  if (!entry) return key
  return entry[language] || entry.en
}

export function savedLanguage() {
  try {
    return localStorage.getItem(LANGUAGE_KEY) || null
  } catch {
    return null
  }
}

export function saveLanguage(code) {
  try {
    localStorage.setItem(LANGUAGE_KEY, code)
  } catch {
    /* private browsing: the choice lasts until the tab closes */
  }
}

/** First visit: guess from the phone's own language, else English. */
export function initialLanguage() {
  const saved = savedLanguage()
  if (saved) return saved
  const supported = ['en', 'ta', 'ml', 'kn', 'te', 'hi']
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = String(tag || '').slice(0, 2).toLowerCase()
    if (supported.includes(code)) return code
  }
  return 'en'
}
