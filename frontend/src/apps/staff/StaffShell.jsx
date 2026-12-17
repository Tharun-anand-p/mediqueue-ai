import { LINKS } from '../../links.js'
import { Wordmark } from '../../components/Logo.jsx'
import { ErrorNote } from '../../components/ui.jsx'

/**
 * The frame for the two staff websites: the reception desk and the host.
 *
 * A navy bar, so a desk screen reads as a work tool at a glance and is never
 * mistaken for the patient app; the page under it is the same light canvas
 * as the patient app, so the product still looks like one thing.
 *
 * They are separate sites from the patient app because different people use
 * them on different screens, but they read and write the same queues through
 * the same backend: a token booked on a phone appears here at once.
 */
export default function StaffShell({ role, subtitle, meta, metaError, actions, children }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-30 bg-deep text-white shadow-[0_8px_30px_-12px_rgb(11_22_56/0.6)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Wordmark tone="light" suffix={role} />
            {subtitle ? (
              <span className="hidden min-w-0 border-l border-white/15 pl-4 lg:block">
                <span className="block truncate text-sm font-bold">{subtitle}</span>
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </div>
        <div className="border-t border-white/10 bg-amber-400/10">
          <p className="mx-auto max-w-7xl truncate px-4 py-1.5 text-[11px] font-medium text-amber-100/90 sm:px-6">
            <strong className="font-bold text-amber-200">Demo data.</strong>{' '}
            {(meta?.simulated_data_notice ||
              'Hospital names and locations are real public facilities; queues, doctors and patients are simulated.'
            ).replace(/^\s*Demo data\.\s*/i, '')}
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {metaError ? (
          <div className="mb-5">
            <ErrorNote error={metaError} />
          </div>
        ) : null}
        {children}
      </main>

      <footer className="border-t border-ink-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-5 text-xs text-ink-400 sm:flex-row sm:justify-between sm:px-6">
          <p>MediQueue AI · {role} · prototype for SNAPDRAGON 2026</p>
          <p>
            Same queues as the{' '}
            <a className="font-semibold text-brand-600 hover:underline" href={LINKS.patient} target="_blank" rel="noreferrer noopener">
              patient app
            </a>
            {role === 'Host admin' ? (
              <>
                {' '}and the{' '}
                <a className="font-semibold text-brand-600 hover:underline" href={LINKS.reception} target="_blank" rel="noreferrer noopener">
                  reception desk
                </a>
              </>
            ) : null}
            .
          </p>
        </div>
      </footer>
    </div>
  )
}
