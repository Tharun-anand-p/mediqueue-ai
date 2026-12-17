import { Wordmark } from '../../components/Logo.jsx'
import { INDIC, LANGUAGES } from './languages.js'
import SignInForm from './SignInForm.jsx'
import { t } from './strings.js'

const FEATURE_ICONS = [
  // microphone
  <path key="m" d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3zm7-3a7 7 0 01-14 0M12 18v3" />,
  // map pin
  <path key="p" d="M12 21s-7-6.2-7-11.5a7 7 0 1114 0C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />,
  // bell
  <path key="b" d="M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8m4.3 12a2 2 0 003.4 0" />,
]

/**
 * What the patient sees when the app opens and they are not signed in:
 * the brand, three lines on what the app does, their language, and sign-in.
 *
 * Language comes first and is one tap, as Google Pay and PhonePe do it,
 * because everything after it - including the sign-in labels - switches to
 * the script they chose. Signing in is the main path; looking around first
 * stays possible, because searching should never be gated behind a phone
 * number, and booking asks for sign-in anyway.
 */
export default function Welcome({ language, onLanguage, onSignedIn, onBrowse, demoPhones }) {
  const indic = INDIC.has(language) ? 'script-indic' : ''
  const features = [t('feat1', language), t('feat2', language), t('feat3', language)]

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[1.1fr_1fr]" lang={language}>
      {/* ---- brand panel ------------------------------------------------ */}
      <section
        className="mq-hero relative overflow-hidden px-6 pb-16 text-white lg:flex lg:flex-col lg:justify-center lg:px-16 lg:pb-10"
        style={{ paddingTop: 'calc(1.25rem + env(safe-area-inset-top))' }}
      >
        <span className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-mint-400/20 blur-3xl" aria-hidden="true" />
        <span className="absolute -bottom-24 -left-10 h-64 w-64 rounded-full bg-brand-400/30 blur-3xl" aria-hidden="true" />

        <div className="relative mx-auto w-full max-w-xl">
          <div className="flex items-center justify-between gap-3">
            <Wordmark tone="light" />
            <a
              href="tel:108"
              className="inline-flex items-center gap-1.5 rounded-full bg-clay-600 px-3 py-1.5 text-xs font-bold text-white shadow-card"
            >
              <PhoneIcon /> 108
            </a>
          </div>

          <h1 className={`mt-10 text-[2rem] font-extrabold leading-tight tracking-tight lg:text-5xl ${indic}`}>
            {t('welcomeTitle', language)}
          </h1>
          <p className={`mt-3 max-w-md text-[15px] leading-relaxed text-white/80 ${indic}`}>
            {t('welcomeSub', language)}
          </p>

          <ul className="mt-6 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1">
            {features.map((label, index) => (
              <li
                key={label}
                className="mq-rise flex items-center gap-3 rounded-2xl bg-white/10 px-3.5 py-2.5 ring-1 ring-inset ring-white/15 backdrop-blur"
                style={{ animationDelay: `${0.1 + index * 0.08}s` }}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {FEATURE_ICONS[index]}
                  </svg>
                </span>
                <span className={`text-sm font-semibold ${indic}`}>{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---- language + sign-in ----------------------------------------- */}
      <section
        className="relative -mt-8 rounded-t-[2rem] bg-white px-6 pt-7 shadow-lift lg:mt-0 lg:flex lg:items-center lg:rounded-none lg:px-16 lg:shadow-none"
        style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto w-full max-w-md">
          <p className={`text-xs font-bold uppercase tracking-wider text-ink-400 ${indic}`}>
            {t('chooseLanguage', language)}
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Language">
            {LANGUAGES.map((option) => {
              const selected = option.code === language
              return (
                <button
                  key={option.code}
                  type="button"
                  lang={option.code}
                  aria-pressed={selected}
                  onClick={() => onLanguage(option.code)}
                  className={`relative rounded-2xl px-2 py-2.5 text-center transition active:scale-95 ${
                    selected
                      ? 'bg-brand-600 text-white shadow-glow'
                      : 'bg-ink-50 text-ink-800 ring-1 ring-inset ring-ink-100 hover:bg-brand-50'
                  }`}
                >
                  <span className="block text-[15px] font-bold leading-snug">{option.native_name}</span>
                  <span className={`block text-[11px] font-medium ${selected ? 'text-white/75' : 'text-ink-400'}`}>
                    {option.english}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="my-6 h-px bg-ink-100" />

          <h2 className={`text-xl font-extrabold tracking-tight text-ink-900 ${indic}`}>
            {t('signInTitle', language)}
          </h2>
          <p className={`mt-1 text-sm text-ink-500 ${indic}`}>{t('signInSub', language)}</p>

          <div className="mt-5">
            <SignInForm language={language} onSignedIn={onSignedIn} demoPhones={demoPhones} />
          </div>

          <button
            type="button"
            onClick={onBrowse}
            className={`mt-5 w-full rounded-2xl px-4 py-3 text-sm font-bold text-brand-600 transition hover:bg-brand-50 ${indic}`}
          >
            {t('browseFirst', language)} →
          </button>
        </div>
      </section>
    </div>
  )
}

function PhoneIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M2.5 5.5A3 3 0 015.5 2.5h1.3a2 2 0 011.94 1.5l.7 2.8a2 2 0 01-.55 1.92l-1.1 1.1a14.5 14.5 0 006.4 6.4l1.1-1.1a2 2 0 011.92-.55l2.8.7a2 2 0 011.5 1.94v1.3a3 3 0 01-3 3A16.5 16.5 0 012.5 5.5z" />
    </svg>
  )
}
