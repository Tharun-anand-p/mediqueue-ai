import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api.js'
import { LANGUAGES } from '../apps/patient/languages.js'
import { t } from '../apps/patient/strings.js'
import { useSpeech } from '../useSpeech.js'
import { Button, ErrorNote } from './ui.jsx'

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
  en: 'Listening… tap again when done',
  ta: 'கேட்கிறது… முடிந்ததும் மீண்டும் தட்டவும்',
  ml: 'കേൾക്കുന്നു… കഴിഞ്ഞാൽ വീണ്ടും ടാപ്പ് ചെയ്യുക',
  kn: 'ಕೇಳುತ್ತಿದೆ… ಮುಗಿದ ನಂತರ ಮತ್ತೆ ಟ್ಯಾಪ್ ಮಾಡಿ',
  te: 'వింటోంది… పూర్తయ్యాక మళ్ళీ ట్యాప్ చేయండి',
  hi: 'सुन रहा है… बोलने के बाद फिर टैप करें',
}

const FIND_DEPARTMENT = {
  en: 'Find a department',
  ta: 'பிரிவைக் கண்டறி',
  ml: 'വിഭാഗം കണ്ടെത്തുക',
  kn: 'ವಿಭಾಗವನ್ನು ಹುಡುಕಿ',
  te: 'విభాగాన్ని కనుగొనండి',
  hi: 'विभाग खोजें',
}

const OR_TYPE = {
  en: 'or type it',
  ta: 'அல்லது தட்டச்சு செய்யவும்',
  ml: 'അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക',
  kn: 'ಅಥವಾ ಟೈಪ್ ಮಾಡಿ',
  te: 'లేదా టైప్ చేయండి',
  hi: 'या लिखें',
}

function text(table, code) {
  return table[code] || table.en
}

function MicIcon({ listening }) {
  if (listening) {
    return (
      <svg className="h-8 w-8" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" />
      </svg>
    )
  }
  return (
    <svg className="h-10 w-10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3z" />
      <path d="M19 11a1 1 0 10-2 0 5 5 0 01-10 0 1 1 0 10-2 0 7 7 0 006 6.93V21a1 1 0 102 0v-3.07A7 7 0 0019 11z" />
    </svg>
  )
}

/** Five bars that dance while the microphone is open. */
function Equaliser() {
  return (
    <span className="flex h-5 items-end gap-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="w-1 rounded-full bg-clay-500"
          style={{
            height: '100%',
            animation: `mq-eq 0.9s ease-in-out ${i * 0.12}s infinite alternate`,
          }}
        />
      ))}
      <style>{'@keyframes mq-eq{from{transform:scaleY(.25)}to{transform:scaleY(1)}}'}</style>
    </span>
  )
}

/**
 * Voice or typed symptom search, in six languages.
 *
 * Speech recognition is reached only through useSpeech, which is the client
 * half of the swappable speech interface. This component receives a best
 * transcript plus the recogniser's runners-up and hands both to the caller.
 */
export default function VoiceSearch({
  onSubmit,
  busy,
  speechInfo,
  language: chosenLanguage,
  onLanguageChange,
}) {
  const [config, setConfig] = useState(null)
  const [ownLanguage, setOwnLanguage] = useState('en')
  const language = chosenLanguage ?? ownLanguage
  function setLanguage(code) {
    setOwnLanguage(code)
    onLanguageChange?.(code)
  }
  const [value, setValue] = useState('')
  const [typing, setTyping] = useState(false)
  const textareaRef = useRef(null)
  const local = language !== 'en' ? 'script-indic' : ''

  useEffect(() => {
    let cancelled = false
    api
      .triageConfig()
      .then((data) => {
        if (!cancelled) setConfig(data)
      })
      .catch(() => {
        /* the built-in list is enough to keep the patient moving */
      })
    return () => {
      cancelled = true
    }
  }, [])

  const languages = config?.languages?.length ? config.languages : LANGUAGES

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
    <section className="mq-rise overflow-hidden rounded-[1.75rem] border border-ink-100 bg-white shadow-lift">
      {/* ---- language ------------------------------------------------- */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-ink-100 px-4 py-3" role="group" aria-label="Language">
        {languages.map((option) => {
          const selected = option.code === language
          return (
            <button
              key={option.code}
              type="button"
              lang={option.code}
              onClick={() => setLanguage(option.code)}
              aria-pressed={selected}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold transition active:scale-95 ${
                selected
                  ? 'bg-ink-900 text-white'
                  : 'bg-ink-50 text-ink-600 hover:bg-ink-100 hover:text-ink-900'
              }`}
            >
              {option.native_name}
            </button>
          )
        })}
      </div>

      <div className="px-5 pb-5 pt-6 sm:px-7">
        <h2 lang={language} className={`text-center text-xl font-extrabold tracking-tight text-ink-900 ${local}`}>
          {t('troubleTitle', language)}
        </h2>
        <p lang={language} className={`mx-auto mt-1 max-w-sm text-center text-sm text-ink-500 ${local}`}>
          {text(PROMPTS, language)}
        </p>

        {/* ---- microphone --------------------------------------------- */}
        <div className="mt-7 flex flex-col items-center">
          <div className="relative">
            {speech.listening ? (
              <>
                <span className="mq-ripple absolute inset-0 rounded-full bg-clay-400/40" aria-hidden="true" />
                <span className="mq-ripple-late absolute inset-0 rounded-full bg-clay-400/30" aria-hidden="true" />
              </>
            ) : (
              <span className="absolute -inset-3 rounded-full bg-brand-100/70" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={speech.toggle}
              disabled={busy}
              aria-label={speech.listening ? 'Stop listening' : 'Speak your symptom'}
              className={`relative flex h-24 w-24 items-center justify-center rounded-full text-white transition duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                speech.listening
                  ? 'bg-clay-600 shadow-[0_14px_34px_-8px_rgb(212_34_64/0.7)]'
                  : 'mq-gradient shadow-glow hover:scale-105'
              }`}
            >
              <MicIcon listening={speech.listening} />
            </button>
          </div>

          <div className="mt-5 flex min-h-[1.75rem] items-center gap-2" aria-live="polite">
            {speech.listening ? <Equaliser /> : null}
            <p lang={language} className={`text-center text-sm font-bold ${speech.listening ? 'text-clay-700' : 'text-ink-700'} ${local}`}>
              {speech.listening
                ? speech.interim || text(LISTENING, language)
                : speech.supported
                  ? text(TAP_TO_SPEAK, language)
                  : 'Voice input is not available here — type below'}
            </p>
          </div>

          {speechInfo ? (
            <p className="mt-1 text-center text-[11px] text-ink-400">
              {speechInfo.on_device ? 'Audio stays on your device' : 'Speech recognised in the cloud'}
            </p>
          ) : null}
        </div>

        <div className="mt-4">
          <ErrorNote error={speech.error} onDismiss={speech.clearError} />
        </div>

        {/* ---- typed ---------------------------------------------------- */}
        <div className="mt-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-ink-400">
          <span className="h-px flex-1 bg-ink-100" />
          <span lang={language} className={local}>{text(OR_TYPE, language)}</span>
          <span className="h-px flex-1 bg-ink-100" />
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div
            className={`rounded-2xl bg-ink-50 ring-1 ring-inset transition ${
              typing ? 'bg-white ring-2 ring-brand-500' : 'ring-ink-200'
            }`}
          >
            <label htmlFor="symptom" className="sr-only">
              Describe your symptom
            </label>
            <textarea
              id="symptom"
              ref={textareaRef}
              value={value}
              lang={language}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              onChange={(event) => setValue(event.target.value)}
              rows={2}
              placeholder={example}
              className={`block w-full resize-none rounded-2xl border-0 bg-transparent px-4 pt-3 text-base text-ink-900 outline-none placeholder:text-ink-400 ${local}`}
            />
            <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
              <button
                type="button"
                lang={language}
                onClick={() => {
                  setValue(example)
                  textareaRef.current?.focus()
                }}
                className="min-w-0 truncate rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100 transition hover:bg-brand-50"
              >
                Try: “{example}”
              </button>
            </div>
          </div>
          <Button type="submit" size="lg" disabled={busy || !value.trim()} className="w-full">
            <span lang={language} className={local}>
              {busy ? '…' : text(FIND_DEPARTMENT, language)}
            </span>
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.45 4.39l3.08 3.08a.75.75 0 11-1.06 1.06l-3.08-3.08A7 7 0 012 9z" clipRule="evenodd" />
            </svg>
          </Button>
        </form>
      </div>
    </section>
  )
}
