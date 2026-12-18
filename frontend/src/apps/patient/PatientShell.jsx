import { Wordmark } from '../../components/Logo.jsx'
import { INDIC } from './languages.js'
import { t } from './strings.js'

function HomeIcon({ active }) {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3z" />
      <path d="M19 11a7 7 0 01-14 0M12 18v3" fill="none" />
    </svg>
  )
}

function TokenIcon({ active }) {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path
        d="M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V7z"
        fill={active ? 'currentColor' : 'none'}
      />
      <path d="M9 9h6M9 13h4" stroke={active ? '#fff' : 'currentColor'} />
    </svg>
  )
}

function HospitalIcon({ active }) {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 21V8l8-5 8 5v13H4z" fill={active ? 'currentColor' : 'none'} />
      <path d="M12 8v5m-2.5-2.5h5M9.5 21v-4h5v4" stroke={active ? '#fff' : 'currentColor'} />
    </svg>
  )
}

function AccountIcon({ active }) {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" fill={active ? 'currentColor' : 'none'} />
      <path d="M4 21a8 8 0 0116 0" />
    </svg>
  )
}

/**
 * The patient app's frame, built like a phone app rather than a web page.
 *
 * - A blue header carries the brand and, on the home tab, a greeting; the
 *   first card overlaps it, the way Apollo 24|7 and Google Pay lay out home.
 * - The three things a patient does are three tabs at the bottom, where a
 *   thumb reaches them, each with an icon as well as a word.
 * - 108 is one tap away on every screen: someone may open the app already
 *   knowing it is an emergency.
 * - Safe-area padding keeps everything clear of notches and gesture bars.
 */
export default function PatientShell({ tab, onTab, language, tokenBadge, alertCount, hero, children }) {
  const indic = INDIC.has(language) ? 'script-indic' : ''
  const tabs = [
    { id: 'find', label: t('tabFind', language), Icon: HomeIcon },
    { id: 'hospitals', label: t('tabHospitals', language), Icon: HospitalIcon },
    // Alerts are read on the token tab, so that is where the dot goes.
    { id: 'token', label: t('tabToken', language), Icon: TokenIcon, badge: tokenBadge, dot: alertCount > 0 },
    { id: 'account', label: t('tabAccount', language), Icon: AccountIcon },
  ]

  return (
    <div className="flex min-h-dvh flex-col bg-canvas" lang={language}>
      <header
        className="mq-hero relative overflow-hidden text-white"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <span className="absolute -right-16 -top-24 h-60 w-60 rounded-full bg-mint-400/20 blur-3xl" aria-hidden="true" />
        <div className={`relative mx-auto max-w-2xl px-5 pt-3.5 ${hero ? 'pb-16' : 'pb-5'}`}>
          <div className="flex items-center justify-between gap-3">
            <Wordmark tone="light" />
            <a
              href="tel:108"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-clay-600 py-1.5 pl-2 pr-3.5 text-sm font-bold text-white shadow-[0_6px_20px_-6px_rgb(212_34_64/0.8)] transition hover:bg-clay-700 active:scale-95"
              aria-label="Call 108 for a free ambulance"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M2.5 5.5A3 3 0 015.5 2.5h1.3a2 2 0 011.94 1.5l.7 2.8a2 2 0 01-.55 1.92l-1.1 1.1a14.5 14.5 0 006.4 6.4l1.1-1.1a2 2 0 011.92-.55l2.8.7a2 2 0 011.5 1.94v1.3a3 3 0 01-3 3A16.5 16.5 0 012.5 5.5z" />
                </svg>
              </span>
              <span className={`hidden leading-none min-[400px]:inline ${indic}`}>{t('emergency', language)}</span>
              <span className="tabular leading-none">108</span>
            </a>
          </div>
          {hero ? <div className="mt-5">{hero}</div> : null}
        </div>
      </header>

      <main className={`relative mx-auto w-full max-w-2xl flex-1 px-4 pb-32 ${hero ? '-mt-11' : 'pt-5'}`}>
        {children}
      </main>

      <nav
        aria-label="Patient app"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 shadow-[0_-8px_30px_-12px_rgb(15_22_49/0.15)] backdrop-blur-md"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="mx-auto grid max-w-2xl grid-cols-4 px-1">
          {tabs.map(({ id, label, Icon, badge, dot }) => {
            const active = tab === id
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex w-full flex-col items-center gap-1 px-1 pb-2.5 pt-2 text-[11px] font-bold transition ${
                    active ? 'text-brand-700' : 'text-ink-400 hover:text-ink-700'
                  }`}
                >
                  <span
                    className={`relative flex h-8 w-16 items-center justify-center rounded-full transition-all duration-200 ${
                      active ? 'bg-brand-50 text-brand-600' : ''
                    }`}
                  >
                    <Icon active={active} />
                    {badge ? (
                      <span className="tabular absolute -right-1 -top-1.5 min-w-[1.25rem] rounded-full bg-mint-500 px-1.5 text-[10px] font-extrabold leading-5 text-white ring-2 ring-white">
                        {badge}
                      </span>
                    ) : null}
                    {dot ? (
                      <span className="absolute left-2 top-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white" />
                    ) : null}
                  </span>
                  <span className={`max-w-full truncate ${indic} leading-tight`}>{label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
