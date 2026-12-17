import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api.js'
import { useSpeech } from '../useSpeech.js'
import { Button, ErrorNote, inputClass } from './ui.jsx'

/**
 * The six languages, as a fallback.
 *
 * The real list comes from /api/triage/config, which derives it from the one
 * language table the triage engine uses, so the picker can never offer a
 * language the symptom tables do not cover. This copy only exists so the
 * patient still sees a usable picker if that call fails.
 */
const FALLBACK_LANGUAGES = [
  { code: 'en', native_name: 'English', speech_tag: 'en-IN' },
  { code: 'ta', native_name: 'தமிழ்', speech_tag: 'ta-IN' },
  { code: 'ml', native_name: 'മലയാളം', speech_tag: 'ml-IN' },
  { code: 'kn', native_name: 'ಕನ್ನಡ', speech_tag: 'kn-IN' },
  { code: 'te', native_name: 'తెలుగు', speech_tag: 'te-IN' },
  { code: 'hi', native_name: 'हिन्दी', speech_tag: 'hi-IN' },
]

const FALLBACK_EXAMPLES = {
  en: 'I have had fever for three days',
  ta: 'மூன்று நாட்களாக காய்ச்சல் இருக்கிறது',
  ml: 'മൂന്ന് ദിവസമായി പനി ഉണ്ട്',
  kn: 'ಮೂರು ದಿನಗಳಿಂದ ಜ್ವರ ಇದೆ',
  te: 'మూడు రోజులుగా జ్వరం ఉంది',
  hi: 'तीन दिन से बुखार है',
}

/** "Speak or type in your own words", in each language. */
const PROMPTS = {
  en: 'Speak or type in your own words.',
  ta: 'உங்கள் சொந்த வார்த்தைகளில் பேசுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.',
  ml: 'നിങ്ങളുടെ സ്വന്തം വാക്കുകളിൽ പറയുക അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക.',
  kn: 'ನಿಮ್ಮ ಸ್ವಂತ ಮಾತುಗಳಲ್ಲಿ ಹೇಳಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
  te: 'మీ సొంత మాటల్లో చెప్పండి లేదా టైప్ చేయండి.',
  hi: 'अपने शब्दों में बोलें या लिखें।',
}

const TAP_TO_SPEAK = {
  en: 'Tap to speak',
  ta: 'பேச தட்டவும்',
  ml: 'സംസാരിക്കാൻ ടാപ്പ് ചെയ്യുക',
  kn: 'ಮಾತನಾಡಲು ಟ್ಯಾಪ್ ಮಾಡಿ',
  te: 'మాట్లాడటానికి ట్యాప్ చేయండి',
  hi: 'बोलने के लिए टैप करें',
}

const LISTENING = {
  en: 'Listening…',
  ta: 'கேட்கிறது…',
  ml: 'കേൾക്കുന്നു…',
  kn: 'ಕೇಳುತ್ತಿದೆ…',
  te: 'వింటోంది…',
  hi: 'सुन रहा है…',
}

const FIND_DEPARTMENT = {
  en: 'Find a department',
  ta: 'பிரிவைக் கண்டறி',
  ml: 'വിഭാഗം കണ്ടെത്തുക',
  kn: 'ವಿಭಾಗವನ್ನು ಹುಡುಕಿ',
  te: 'విభాగాన్ని కనుగొనండి',
  hi: 'विभाग खोजें',
}

function text(table, code) {
  return table[code] || table.en
}

function MicIcon({ listening }) {
  if (listening) {
    return (
      <svg className="h-7 w-7" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="2.5" />
      </svg>
    )
  }
  return (
    <svg className="h-8 w-8" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3z" />
      <path d="M19 11a1 1 0 10-2 0 5 5 0 01-10 0 1 1 0 10-2 0 7 7 0 006 6.93V21a1 1 0 102 0v-3.07A7 7 0 0019 11z" />
    </svg>
  )
}

/**
 * Voice or typed symptom search, in six languages.
 *
 * Speech recognition is reached only through useSpeech, which is the browser
 * half of the swappable speech interface. This component never touches the
 * Web Speech API itself; it receives a best transcript plus the recogniser's
 * runners-up and hands both to the caller.
 */
export default function VoiceSearch({
  onSubmit,
  busy,
  speechInfo,
  language: chosenLanguage,
  onLanguageChange,
}) {
  const [config, setConfig] = useState(null)
  // The app may own the language (so its menus follow it); otherwise this does.
  const [ownLanguage, setOwnLanguage] = useState('en')
  const language = chosenLanguage ?? ownLanguage
  function setLanguage(code) {
    setOwnLanguage(code)
    onLanguageChange?.(code)
  }
  const [value, setValue] = useState('')
  const textareaRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    api
      .triageConfig()
      .then((data) => {
        if (!cancelled) setConfig(data)
      })
      .catch(() => {
        /* the fallback list below is enough to keep the patient moving */
      })
    return () => {
      cancelled = true
    }
  }, [])

  const languages = config?.languages?.length ? config.languages : FALLBACK_LANGUAGES

  const examples = useMemo(() => {
    const fromConfig = {}
    for (const example of config?.examples ?? []) fromConfig[example.language] = example.text
    return { ...FALLBACK_EXAMPLES, ...fromConfig }
  }, [config])

  const active = languages.find((l) => l.code === language) ?? languages[0]
  const speechTag = active?.speech_tag ?? 'en-IN'
  const example = examples[language] ?? examples.en

  const speech = useSpeech({
    language: speechTag,
    onFinalResult: (transcript, _tag, alternatives) => {
      setValue(transcript)
      onSubmit(transcript, speechTag, alternatives)
    },
  })

  // Clear a stale microphone error when the patient switches language.
  useEffect(() => {
    speech.clearError()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])

  function handleSubmit(event) {
    event.preventDefault()
    const trimmed = value.trim()
    if (trimmed) onSubmit(trimmed, speechTag, [])
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-card">
      <header className="border-b border-ink-100 px-5 py-4 sm:px-6">
        <h2 className="text-lg font-semibold tracking-tight text-ink-900">
          What is troubling you?
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-500">
          <span lang={language} className={language === 'en' ? '' : 'script-indic'}>
            {text(PROMPTS, language)}
          </span>{' '}
          MediQueue AI finds the right department — it does not diagnose anything.
        </p>
      </header>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        {/* ---- language ---------------------------------------------- */}
        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-500">
            Language
          </span>
          <div
            className="grid grid-cols-3 gap-1.5 rounded-2xl bg-ink-100 p-1.5"
            role="group"
            aria-label="Language"
          >
            {languages.map((option) => {
              const selected = option.code === language
              return (
                <button
                  key={option.code}
                  type="button"
                  lang={option.code}
                  onClick={() => setLanguage(option.code)}
                  aria-pressed={selected}
                  className={`rounded-xl px-2 py-2 text-sm font-semibold transition ${
                    selected
                      ? 'bg-white text-brand-800 shadow-card'
                      : 'text-ink-600 hover:bg-white/10 hover:text-ink-900'
                  }`}
                >
                  {option.native_name}
                </button>
              )
            })}
          </div>
        </div>

        {/* ---- microphone -------------------------------------------- */}
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-ink-100 bg-ink-50 px-4 py-7">
          <div className="relative">
            {speech.listening ? (
              <span
                className="mq-ripple absolute inset-0 rounded-full bg-white/45"
                aria-hidden="true"
              />
            ) : null}
            <button
              type="button"
              onClick={speech.toggle}
              // Never a dead button: if this browser cannot listen, tapping says so.
              disabled={busy}
              aria-label={speech.listening ? 'Stop listening' : 'Speak your symptom'}
              className={`relative flex h-20 w-20 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:bg-white/30 disabled:text-white ${
                speech.listening
                  ? 'bg-clay-600 text-white shadow-lift'
                  : 'bg-white text-brand-700 shadow-lift hover:bg-brand-50 active:scale-95'
              }`}
            >
              <MicIcon listening={speech.listening} />
            </button>
          </div>

          <p
            className="min-h-[1.5rem] max-w-md text-center text-sm font-medium text-ink-700"
            aria-live="polite"
            lang={language}
          >
            {speech.listening
              ? speech.interim || text(LISTENING, language)
              : speech.supported
                ? text(TAP_TO_SPEAK, language)
                : 'Voice input is not available in this browser'}
          </p>

          {speechInfo ? (
            <p className="text-center text-xs text-ink-400">
              Recognised by <span className="font-mono">{speechInfo.engine}</span>
              {speechInfo.on_device
                ? ' · audio stays on your device'
                : ' · audio sent to the cloud'}
            </p>
          ) : null}
        </div>

        <ErrorNote error={speech.error} onDismiss={speech.clearError} />

        {/* ---- typed ------------------------------------------------- */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <label
            htmlFor="symptom"
            className="block text-xs font-semibold uppercase tracking-wider text-ink-500"
          >
            Or type it
          </label>
          <textarea
            id="symptom"
            ref={textareaRef}
            value={value}
            lang={language}
            onChange={(event) => setValue(event.target.value)}
            rows={3}
            placeholder={example}
            className={`${inputClass} resize-none ${language === 'en' ? '' : 'script-indic'}`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              lang={language}
              onClick={() => {
                setValue(example)
                textareaRef.current?.focus()
              }}
              className="rounded-full border border-white/25 bg-white/5 px-3 py-1.5 text-xs font-medium text-ink-600 transition hover:border-white/60 hover:text-white"
            >
              “{example}”
            </button>
          </div>
          <Button type="submit" disabled={busy || !value.trim()} className="w-full">
            <span lang={language}>
              {busy ? 'Checking…' : text(FIND_DEPARTMENT, language)}
            </span>
          </Button>
        </form>
      </div>
    </section>
  )
}
