import { LINKS } from '../../links.js'
import Logo from '../../components/Logo.jsx'
import SimulatedBanner from '../../components/SimulatedBanner.jsx'
import { ErrorNote } from '../../components/ui.jsx'

/**
 * The frame for the two staff websites: the reception desk and the host.
 *
 * They are separate sites from the patient app because they are used by
 * different people on different screens - a desk PC, an admin laptop - but
 * they read and write the same queues through the same backend, so a token a
 * patient books on their phone appears here the moment it is booked.
 */
export default function StaffShell({ role, subtitle, meta, metaError, children }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SimulatedBanner notice={meta?.simulated_data_notice} />

      <header className="sticky top-0 z-20 border-b border-white/10 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Logo />
            <div className="min-w-0">
              <p className="truncate text-base font-semibold tracking-tight text-white">
                MediQueue <span className="font-normal text-ink-500">·</span> {role}
              </p>
              <p className="truncate text-xs text-ink-500">{subtitle}</p>
            </div>
          </div>
          <a
            href={LINKS.patient}
            target="_blank"
            rel="noreferrer noopener"
            className="hidden shrink-0 rounded-xl px-3 py-2 text-sm font-medium text-ink-600 ring-1 ring-inset ring-white/25 transition hover:bg-white/10 hover:text-white sm:inline-flex"
          >
            Open patient app ↗
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {metaError ? (
          <div className="mb-5">
            <ErrorNote error={metaError} />
          </div>
        ) : null}
        {children}
      </main>

      <footer className="border-t border-white/10 bg-deep/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-5 text-xs text-ink-400 sm:flex-row sm:justify-between sm:px-6">
          <p>MediQueue AI · {role} · prototype for SNAPDRAGON 2026</p>
          <p>
            Same queues as the{' '}
            <a className="underline underline-offset-4 hover:text-white" href={LINKS.patient}>patient app</a>
            {role === 'Host admin' ? (
              <>
                {' '}and the{' '}
                <a className="underline underline-offset-4 hover:text-white" href={LINKS.reception}>reception desk</a>
              </>
            ) : null}
            .
          </p>
        </div>
      </footer>
    </div>
  )
}
