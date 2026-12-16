import { Button } from './ui.jsx'

/**
 * Shown instead of any booking when a danger sign is detected.
 *
 * There is no way past this screen to a token. That is the point: the rules
 * in the backend blocked the booking, and the UI must not offer a route
 * around them.
 *
 * The headline, the advice and the call button are in the language the
 * patient used, because this is the one screen they must understand at a
 * glance. English sits underneath in smaller type, for a relative, a
 * neighbour or an ambulance crew reading over their shoulder.
 */

const ENGLISH_HEADLINE = 'Booking is stopped. This needs emergency care.'

const NOT_WHAT_I_MEANT = {
  en: 'That is not what I meant — search again',
  ta: 'நான் சொன்னது இது அல்ல — மீண்டும் தேடு',
  ml: 'ഞാൻ ഉദ്ദേശിച്ചത് ഇതല്ല — വീണ്ടും തിരയുക',
  kn: 'ನಾನು ಹೇಳಿದ್ದು ಇದಲ್ಲ — ಮತ್ತೆ ಹುಡುಕಿ',
  te: 'నేను చెప్పింది ఇది కాదు — మళ్ళీ వెతకండి',
  hi: 'मेरा यह मतलब नहीं था — फिर से खोजें',
}

export default function EmergencyBlock({ result, onReset }) {
  const number = result.emergency_number || '108'
  const lang = result.language || 'en'
  const local = lang !== 'en'

  return (
    <div
      className="mq-rise overflow-hidden rounded-3xl bg-white shadow-lift ring-2 ring-clay-200"
      role="alert"
    >
      <div className="bg-gradient-to-br from-clay-600 to-clay-700 px-5 py-5 text-white sm:px-6">
        <div className="flex items-start gap-3">
          <svg className="mt-0.5 h-8 w-8 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M9.4 3.0a3 3 0 015.2 0l7.4 12.8A3 3 0 0119.4 20H4.6a3 3 0 01-2.6-4.2L9.4 3zM12 8a1 1 0 00-1 1v4a1 1 0 102 0V9a1 1 0 00-1-1zm0 9.5a1.25 1.25 0 100-2.5 1.25 1.25 0 000 2.5z"
              clipRule="evenodd"
            />
          </svg>
          <div className="min-w-0">
            <p lang={lang} className={`text-lg font-bold leading-snug ${local ? 'script-indic' : ''}`}>
              {result.headline || ENGLISH_HEADLINE}
            </p>
            {local ? (
              <p className="mt-1 text-sm text-clay-100" lang="en">
                {ENGLISH_HEADLINE}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-4 px-5 py-5 sm:px-6">
        <a
          href={`tel:${number}`}
          className="flex w-full items-center justify-center gap-3 rounded-2xl bg-clay-600 px-4 py-4 text-white shadow-card transition hover:bg-clay-700 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-600"
        >
          <svg className="h-7 w-7 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M2.5 5.5A3 3 0 015.5 2.5h1.3a2 2 0 011.94 1.5l.7 2.8a2 2 0 01-.55 1.92l-1.1 1.1a14.5 14.5 0 006.4 6.4l1.1-1.1a2 2 0 011.92-.55l2.8.7a2 2 0 011.5 1.94v1.3a3 3 0 01-3 3A16.5 16.5 0 012.5 5.5z" />
          </svg>
          <span className="flex flex-col items-start text-left">
            <span lang={lang} className={`text-lg font-bold leading-tight ${local ? 'script-indic' : ''}`}>
              {result.call_label || `Call ${number} for a free ambulance`}
            </span>
            {local ? (
              <span className="text-xs font-medium text-clay-100" lang="en">
                Call {number} for a free ambulance
              </span>
            ) : null}
          </span>
        </a>

        <p lang={lang} className={`text-base leading-relaxed text-night-800 ${local ? 'script-indic' : ''}`}>
          {result.advice}
        </p>

        <div className="rounded-2xl bg-clay-50 p-4 ring-1 ring-inset ring-clay-100">
          <p className="text-xs font-semibold uppercase tracking-wider text-clay-700">
            Why booking is stopped
          </p>
          <ul className="mt-2 space-y-1">
            {result.danger_signs?.map((sign) => (
              <li key={sign.code} className="flex items-start gap-2 text-sm text-clay-700">
                <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-clay-600" />
                <span>You mentioned {sign.label}.</span>
              </li>
            ))}
          </ul>
          {result.transcript ? (
            <p lang={lang} className="mt-2 text-xs text-clay-700/80">
              “{result.transcript}”
            </p>
          ) : null}
        </div>

        <p className="text-center text-xs text-night-500">
          {number} is free from any phone across India, day or night.
        </p>

        <Button variant="secondary" onClick={onReset} className="w-full">
          <span lang={lang}>{NOT_WHAT_I_MEANT[lang] || NOT_WHAT_I_MEANT.en}</span>
        </Button>
      </div>
    </div>
  )
}
