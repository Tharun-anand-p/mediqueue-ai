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
  tabHospitals: {
    en: "Hospitals",
    ta: "மருத்துவமனைகள்",
    ml: "ആശുപത്രികൾ",
    kn: "ಆಸ್ಪತ್ರೆಗಳು",
    te: "ఆసుపత్రులు",
    hi: "अस्पताल",
  },
  hospitalsTitle: {
    en: "Find a hospital",
    ta: "மருத்துவமனையைத் தேடுங்கள்",
    ml: "ആശുപത്രി കണ്ടെത്തുക",
    kn: "ಆಸ್ಪತ್ರೆ ಹುಡುಕಿ",
    te: "ఆసుపత్రిని కనుగొనండి",
    hi: "अस्पताल खोजें",
  },
  hospitalsSub: {
    en: "Search by name, area or what you need, and see every doctor's queue live.",
    ta: "பெயர், பகுதி அல்லது தேவையைக் கொண்டு தேடுங்கள்; ஒவ்வொரு மருத்துவரின் வரிசையையும் நேரடியாகப் பாருங்கள்.",
    ml: "പേര്, സ്ഥലം അല്ലെങ്കിൽ ആവശ്യം കൊണ്ട് തിരയുക; ഓരോ ഡോക്ടറുടെയും ക്യൂ തത്സമയം കാണുക.",
    kn: "ಹೆಸರು, ಪ್ರದೇಶ ಅಥವಾ ಅಗತ್ಯದಿಂದ ಹುಡುಕಿ; ಪ್ರತಿ ವೈದ್ಯರ ಸರದಿಯನ್ನು ನೇರವಾಗಿ ನೋಡಿ.",
    te: "పేరు, ప్రాంతం లేదా అవసరంతో వెతకండి; ప్రతి డాక్టర్ క్యూను ప్రత్యక్షంగా చూడండి.",
    hi: "नाम, इलाके या ज़रूरत से खोजें, और हर डॉक्टर की कतार लाइव देखें।",
  },
  hospitalsSearch: {
    en: "Name, area or department",
    ta: "மருத்துவமனை, பகுதி அல்லது பிரிவு",
    ml: "ആശുപത്രി, സ്ഥലം അല്ലെങ്കിൽ വിഭാഗം",
    kn: "ಆಸ್ಪತ್ರೆ, ಪ್ರದೇಶ ಅಥವಾ ವಿಭಾಗ",
    te: "ఆసుపత్రి, ప్రాంతం లేదా విభాగం",
    hi: "अस्पताल, इलाका या विभाग",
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
  welcomeTitle: {
    en: 'Skip the hospital queue',
    ta: 'மருத்துவமனை வரிசையில் காத்திருக்க வேண்டாம்',
    ml: 'ആശുപത്രി ക്യൂവിൽ കാത്തുനിൽക്കേണ്ട',
    kn: 'ಆಸ್ಪತ್ರೆ ಸರತಿಯಲ್ಲಿ ಕಾಯಬೇಕಿಲ್ಲ',
    te: 'ఆసుపత్రి క్యూలో వేచి ఉండక్కర్లేదు',
    hi: 'अस्पताल की लाइन में इंतज़ार नहीं',
  },
  welcomeSub: {
    en: 'Say what is troubling you, in your own language. We find the right department and the hospital with the shortest wait, and give you a token.',
    ta: 'உங்கள் மொழியில் உங்கள் பிரச்சனையைச் சொல்லுங்கள். சரியான பிரிவையும் குறைந்த காத்திருப்பு உள்ள மருத்துவமனையையும் கண்டறிந்து டோக்கன் தருகிறோம்.',
    ml: 'നിങ്ങളുടെ ഭാഷയിൽ പ്രശ്നം പറയൂ. ശരിയായ വിഭാഗവും കുറഞ്ഞ കാത്തിരിപ്പുള്ള ആശുപത്രിയും കണ്ടെത്തി ടോക്കൺ നൽകും.',
    kn: 'ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ತೊಂದರೆಯನ್ನು ಹೇಳಿ. ಸರಿಯಾದ ವಿಭಾಗ ಮತ್ತು ಕಡಿಮೆ ಕಾಯುವಿಕೆಯ ಆಸ್ಪತ್ರೆಯನ್ನು ಹುಡುಕಿ ಟೋಕನ್ ನೀಡುತ್ತೇವೆ.',
    te: 'మీ భాషలో మీ సమస్య చెప్పండి. సరైన విభాగాన్ని, తక్కువ నిరీక్షణ ఉన్న ఆసుపత్రిని కనుగొని టోకెన్ ఇస్తాము.',
    hi: 'अपनी भाषा में अपनी परेशानी बताइए। हम सही विभाग और सबसे कम इंतज़ार वाला अस्पताल ढूँढकर आपको टोकन देंगे।',
  },
  feat1: {
    en: 'Speak in your own language',
    ta: 'உங்கள் மொழியில் பேசுங்கள்',
    ml: 'സ്വന്തം ഭാഷയിൽ സംസാരിക്കൂ',
    kn: 'ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಮಾತನಾಡಿ',
    te: 'మీ భాషలో మాట్లాడండి',
    hi: 'अपनी भाषा में बोलें',
  },
  feat2: {
    en: 'Nearby, shortest wait',
    ta: 'அருகில், குறைந்த காத்திருப்பு',
    ml: 'അടുത്ത്, കുറഞ്ഞ കാത്തിരിപ്പ്',
    kn: 'ಹತ್ತಿರ, ಕಡಿಮೆ ಕಾಯುವಿಕೆ',
    te: 'దగ్గరలో, తక్కువ నిరీక్షణ',
    hi: 'पास में, सबसे कम इंतज़ार',
  },
  feat3: {
    en: 'Live token with alerts',
    ta: 'நேரடி டோக்கன், எச்சரிக்கையுடன்',
    ml: 'തത്സമയ ടോക്കൺ, അറിയിപ്പുകളോടെ',
    kn: 'ನೇರ ಟೋಕನ್, ಎಚ್ಚರಿಕೆಗಳೊಂದಿಗೆ',
    te: 'లైవ్ టోకెన్, హెచ్చరికలతో',
    hi: 'लाइव टोकन, अलर्ट के साथ',
  },
  chooseLanguage: {
    en: 'Choose your language',
    ta: 'உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்',
    ml: 'നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക',
    kn: 'ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    te: 'మీ భాషను ఎంచుకోండి',
    hi: 'अपनी भाषा चुनें',
  },
  language: {
    en: 'Language',
    ta: 'மொழி',
    ml: 'ഭാഷ',
    kn: 'ಭಾಷೆ',
    te: 'భాష',
    hi: 'भाषा',
  },
  signInTitle: {
    en: 'Sign in with your mobile number',
    ta: 'உங்கள் மொபைல் எண்ணுடன் உள்நுழையவும்',
    ml: 'മൊബൈൽ നമ്പർ ഉപയോഗിച്ച് സൈൻ ഇൻ ചെയ്യുക',
    kn: 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ',
    te: 'మీ మొబైల్ నంబర్‌తో సైన్ ఇన్ చేయండి',
    hi: 'अपने मोबाइल नंबर से साइन इन करें',
  },
  signInSub: {
    en: 'One number holds one token at a time, so queues stay fair.',
    ta: 'ஒரு எண்ணுக்கு ஒரே நேரத்தில் ஒரு டோக்கன் மட்டும்; இதனால் வரிசை நியாயமாக இருக்கும்.',
    ml: 'ഒരു നമ്പറിന് ഒരേ സമയം ഒരു ടോക്കൺ മാത്രം; അതിനാൽ ക്യൂ ന്യായമായിരിക്കും.',
    kn: 'ಒಂದು ಸಂಖ್ಯೆಗೆ ಒಮ್ಮೆಗೆ ಒಂದೇ ಟೋಕನ್; ಹೀಗಾಗಿ ಸರತಿ ನ್ಯಾಯವಾಗಿರುತ್ತದೆ.',
    te: 'ఒక నంబర్‌కు ఒకసారి ఒక టోకెన్ మాత్రమే; అందువల్ల క్యూ న్యాయంగా ఉంటుంది.',
    hi: 'एक नंबर पर एक समय में एक ही टोकन, ताकि लाइन निष्पक्ष रहे।',
  },
  phoneLabel: {
    en: 'Mobile number',
    ta: 'மொபைல் எண்',
    ml: 'മൊബൈൽ നമ്പർ',
    kn: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    te: 'మొబైల్ నంబర్',
    hi: 'मोबाइल नंबर',
  },
  nameLabel: {
    en: 'Your name',
    ta: 'உங்கள் பெயர்',
    ml: 'നിങ്ങളുടെ പേര്',
    kn: 'ನಿಮ್ಮ ಹೆಸರು',
    te: 'మీ పేరు',
    hi: 'आपका नाम',
  },
  getOtp: {
    en: 'Get OTP',
    ta: 'OTP பெறுக',
    ml: 'OTP നേടുക',
    kn: 'OTP ಪಡೆಯಿರಿ',
    te: 'OTP పొందండి',
    hi: 'OTP पाएँ',
  },
  otpLabel: {
    en: 'Enter the OTP',
    ta: 'OTP-ஐ உள்ளிடவும்',
    ml: 'OTP നൽകുക',
    kn: 'OTP ನಮೂದಿಸಿ',
    te: 'OTP నమోదు చేయండి',
    hi: 'OTP दर्ज करें',
  },
  verify: {
    en: 'Verify and continue',
    ta: 'சரிபார்த்து தொடரவும்',
    ml: 'പരിശോധിച്ച് തുടരുക',
    kn: 'ಪರಿಶೀಲಿಸಿ ಮುಂದುವರಿಸಿ',
    te: 'ధృవీకరించి కొనసాగించండి',
    hi: 'सत्यापित करें और आगे बढ़ें',
  },
  changeNumber: {
    en: 'Change number',
    ta: 'எண்ணை மாற்று',
    ml: 'നമ്പർ മാറ്റുക',
    kn: 'ಸಂಖ್ಯೆ ಬದಲಿಸಿ',
    te: 'నంబర్ మార్చండి',
    hi: 'नंबर बदलें',
  },
  browseFirst: {
    en: 'Look around first, sign in later',
    ta: 'முதலில் பார்வையிடுக, பின்னர் உள்நுழைக',
    ml: 'ആദ്യം നോക്കൂ, പിന്നീട് സൈൻ ഇൻ ചെയ്യാം',
    kn: 'ಮೊದಲು ನೋಡಿ, ನಂತರ ಸೈನ್ ಇನ್ ಮಾಡಿ',
    te: 'ముందు చూడండి, తర్వాత సైన్ ఇన్ చేయండి',
    hi: 'पहले देखें, बाद में साइन इन करें',
  },
  hello: {
    en: 'Hello',
    ta: 'வணக்கம்',
    ml: 'നമസ്കാരം',
    kn: 'ನಮಸ್ಕಾರ',
    te: 'నమస్కారం',
    hi: 'नमस्ते',
  },
  homeTitle: {
    en: 'How are you feeling today?',
    ta: 'இன்று எப்படி உணர்கிறீர்கள்?',
    ml: 'ഇന്ന് എങ്ങനെയുണ്ട്?',
    kn: 'ಇಂದು ಹೇಗಿದ್ದೀರಿ?',
    te: 'ఈ రోజు ఎలా ఉన్నారు?',
    hi: 'आज आप कैसा महसूस कर रहे हैं?',
  },
  troubleTitle: {
    en: 'What is troubling you?',
    ta: 'உங்களுக்கு என்ன பிரச்சனை?',
    ml: 'എന്താണ് നിങ്ങളുടെ പ്രശ്നം?',
    kn: 'ನಿಮಗೆ ಏನು ತೊಂದರೆ?',
    te: 'మీకు ఏమి ఇబ్బంది?',
    hi: 'आपको क्या परेशानी है?',
  },
  liveToken: {
    en: 'Your token is live',
    ta: 'உங்கள் டோக்கன் செயலில் உள்ளது',
    ml: 'നിങ്ങളുടെ ടോക്കൺ സജീവമാണ്',
    kn: 'ನಿಮ್ಮ ಟೋಕನ್ ಸಕ್ರಿಯವಾಗಿದೆ',
    te: 'మీ టోకెన్ సక్రియంగా ఉంది',
    hi: 'आपका टोकन सक्रिय है',
  },
  ahead: {
    en: 'ahead',
    ta: 'முன்னால்',
    ml: 'മുന്നിൽ',
    kn: 'ಮುಂದೆ',
    te: 'ముందు',
    hi: 'आगे',
  },
  guest: {
    en: 'Guest',
    ta: 'விருந்தினர்',
    ml: 'അതിഥി',
    kn: 'ಅತಿಥಿ',
    te: 'అతిథి',
    hi: 'अतिथि',
  },
  signIn: {
    en: 'Sign in',
    ta: 'உள்நுழை',
    ml: 'സൈൻ ഇൻ',
    kn: 'ಸೈನ್ ಇನ್',
    te: 'సైన్ ఇన్',
    hi: 'साइन इन',
  },
  signOut: {
    en: 'Sign out',
    ta: 'வெளியேறு',
    ml: 'സൈൻ ഔട്ട്',
    kn: 'ಸೈನ್ ಔಟ್',
    te: 'సైన్ అవుట్',
    hi: 'साइन आउट',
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
