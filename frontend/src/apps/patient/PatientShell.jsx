import Logo from '../../components/Logo.jsx'
import { t } from './strings.js'

const INDIC = new Set(['ta', 'ml', 'kn', 'te', 'hi'])

function FindIcon() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3z" />
      <path d="M19 11a7 7 0 01-14 0M12 18v3" />
    </svg>
  )
}

function TokenIcon() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V7z" />
      <path d="M9 9h6M9 13h4" />
    </svg>
  )
}

function AccountIcon() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0116 0" />
    </svg>
  )
}

/**
 * The patient app's frame, built like a phone app rather than a web page.
 *
 * - The three things a patient does are three tabs at the bottom, where a
 *   thumb reaches them, each with an icon as well as a word.
 * - 108 is one tap away on every screen, not only when triage blocks a
 *   booking: someone may open the app already knowing it is an emergency.
 * - Safe-area padding keeps the bar clear of gesture bars and notches.
 */
export default function PatientShell({ tab, onTab, language, tokenBadge, alertCount, children }) {
  const indic = INDIC.has(language)
  const tabs = [
    { id: 'find', label: t('tabFind', language), icon: <FindIcon /> },
    // Alerts are read on the token tab, so that is where the dot goes.
    { id: 'token', label: t('tabToken', language), icon: <TokenIcon />, badge: tokenBadge, dot: alertCount > 0 },
    { id: 'account', label: t('tabAccount', language), icon: <AccountIcon /> },
  ]

  return (
    <div className="flex min-h-dvh flex-col" lang={language}>
      <header
        className="sticky top-0 z-30 border-b border-white/10 bg-canvas/90 backdrop-blur-md"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Logo className="h-9 w-9" />
            <p className="truncate text-lg font-semibold tracking-tight text-white">
              MediQueue <span className="font-normal text-ink-500">AI</span>
            </p>
          </div>
          <a
            href="tel:108"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-clay-600 px-3.5 py-2 text-sm font-bold text-white shadow-card transition hover:bg-clay-700 active:scale-95"
            aria-label="Call 108 for a free ambulance"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M2.5 5.5A3 3 0 015.5 2.5h1.3a2 2 0 011.94 1.5l.7 2.8a2 2 0 01-.55 1.92l-1.1 1.1a14.5 14.5 0 006.4 6.4l1.1-1.1a2 2 0 011.92-.55l2.8.7a2 2 0 011.5 1.94v1.3a3 3 0 01-3 3A16.5 16.5 0 012.5 5.5z" />
            </svg>
            <span className={indic ? 'script-indic leading-none' : ''}>{t('emergency', language)}</span>
            <span className="tabular">108</span>
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-32 pt-5">{children}</main>

      <nav
        aria-label="Patient app"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-deep/95 backdrop-blur-md"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="mx-auto grid max-w-3xl grid-cols-3 px-2">
          {tabs.map((item) => {
            const active = tab === item.id
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex w-full flex-col items-center gap-1 px-1 pb-2.5 pt-2 text-xs font-semibold transition ${
                    active ? 'text-white' : 'text-ink-400 hover:text-ink-600'
                  }`}
                >
                  <span
                    className={`relative flex h-8 w-14 items-center justify-center rounded-full transition ${
                      active ? 'bg-white text-brand-800' : ''
                    }`}
                  >
                    {item.icon}
                    {item.badge ? (
                      <span className="tabular absolute -right-1 -top-1 min-w-[1.25rem] rounded-full bg-amber-400 px-1 text-[0.7rem] font-bold leading-5 text-night-900">
                        {item.badge}
                      </span>
                    ) : null}
                    {item.dot && !item.badge ? (
                      <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-amber-400" />
                    ) : null}
                    {item.dot && item.badge ? (
                      <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-deep" />
                    ) : null}
                  </span>
                  <span className={`max-w-full truncate ${indic ? 'script-indic leading-tight' : ''}`}>
                    {item.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
