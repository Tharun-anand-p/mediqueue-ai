import { api } from '../api.js'
import { Button, formatMinutes } from './ui.jsx'

const STATUS = {
  WAITING: { label: 'In the queue', tone: 'bg-white/15 text-white' },
  CALLED: { label: 'Your turn now', tone: 'bg-mint-400 text-white' },
  HELD: { label: 'On hold', tone: 'bg-amber-400 text-ink-900' },
  SERVED: { label: 'Seen by the doctor', tone: 'bg-mint-400 text-white' },
  MISSED: { label: 'Missed', tone: 'bg-clay-500 text-white' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-white/20 text-white' },
}

/** Booked → Checked in → Your turn → Seen: where this token is now. */
function Tracker({ token }) {
  const steps = [
    { label: 'Booked', done: true },
    { label: 'Checked in', done: Boolean(token.checked_in_at) },
    { label: 'Your turn', done: token.status === 'CALLED' || token.status === 'SERVED' },
    { label: 'Seen', done: token.status === 'SERVED' },
  ]
  const reached = steps.filter((s) => s.done).length
  return (
    <ol className="relative grid grid-cols-4" aria-label="Token progress">
      <span className="absolute left-[12.5%] right-[12.5%] top-3 h-1 rounded-full bg-ink-100" aria-hidden="true" />
      <span
        className="mq-gradient-mint absolute left-[12.5%] top-3 h-1 rounded-full transition-all duration-700"
        style={{ width: `${(Math.max(0, reached - 1) / 3) * 75}%` }}
        aria-hidden="true"
      />
      {steps.map((step, index) => {
        const current = index === reached - 1 && token.is_open
        return (
          <li key={step.label} className="relative flex flex-col items-center gap-1.5 text-center">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ring-4 ring-white transition ${
                step.done ? 'mq-gradient-mint text-white' : 'bg-ink-100 text-ink-400'
              } ${current ? 'scale-110' : ''}`}
            >
              {step.done ? (
                <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-8 8a1 1 0 01-1.4 0l-4-4a1 1 0 111.4-1.4L8 12.6l7.3-7.3a1 1 0 011.4 0z" clipRule="evenodd" />
                </svg>
              ) : (
                index + 1
              )}
            </span>
            <span className={`text-[11px] font-bold leading-tight ${step.done ? 'text-ink-800' : 'text-ink-400'}`}>
              {step.label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * The patient's live token, laid out like a boarding pass: who and where on
 * the blue stub, the QR code they check in with on the white half.
 *
 * The token number and the QR code are deliberately stable: if the patient is
 * moved to the end of the queue after being absent, this keeps showing the
 * same number and the same code.
 */
export default function TokenCard({ token, onCancel, cancelling, onRefresh }) {
  const status = STATUS[token.status] ?? { label: token.status, tone: 'bg-white/15 text-white' }
  const nearlyUp = token.is_open && token.tokens_ahead <= token.alert_threshold
  const progress =
    token.number > 0 ? Math.min(1, Math.max(0.04, (token.current_token_number || 0) / token.number)) : 0

  return (
    <article className="mq-rise overflow-hidden rounded-[1.75rem] bg-white shadow-lift">
      {/* ---- stub ------------------------------------------------------- */}
      <div className="mq-hero relative overflow-hidden px-5 pb-6 pt-5 text-white">
        <span className="absolute -right-10 -top-16 h-44 w-44 rounded-full bg-mint-400/25 blur-2xl" aria-hidden="true" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold">{token.hospital.name}</p>
            <p className="truncate text-sm text-white/75">
              {token.department.name}
              {token.department.floor ? ` · ${token.department.floor}` : ''}
            </p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${status.tone}`}>
            {token.status === 'WAITING' ? (
              <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-mint-300 align-middle mq-pulse" />
            ) : null}
            {status.label}
          </span>
        </div>

        <div className="relative mt-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">Token</p>
            <p className="tabular text-7xl font-extrabold leading-none tracking-tight">{token.number}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">Now serving</p>
            <p className="tabular text-4xl font-extrabold leading-none text-white/90">
              {token.current_token_number || '—'}
            </p>
          </div>
        </div>

        {token.is_open ? (
          <div className="relative mt-5">
            <div className="h-2 overflow-hidden rounded-full bg-white/15">
              <div
                className="mq-gradient-mint h-full rounded-full transition-all duration-700"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <p className="mt-2 text-sm font-semibold text-white/85">
              {token.tokens_ahead === 0
                ? 'You are next'
                : `${token.tokens_ahead} ${token.tokens_ahead === 1 ? 'patient' : 'patients'} ahead`}{' '}
              · about {formatMinutes(token.estimated_wait_minutes)}
            </p>
          </div>
        ) : null}

        <p className="relative mt-3 text-xs text-white/65">
          Dr {token.doctor.name} · clinic {token.doctor.session_start}–{token.doctor.session_end}
        </p>
      </div>

      {/* ---- perforation ------------------------------------------------ */}
      <div className="relative h-5 bg-white" aria-hidden="true">
        <span className="absolute -left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-canvas" />
        <span className="absolute -right-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-canvas" />
        <span className="absolute left-5 right-5 top-1/2 border-t-2 border-dashed border-ink-200" />
      </div>

      {/* ---- QR + progress ---------------------------------------------- */}
      <div className="space-y-5 px-5 pb-5">
        {nearlyUp && token.status === 'WAITING' ? (
          <div className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">
            <span className="relative flex h-3 w-3 shrink-0">
              <span className="mq-ripple absolute inset-0 rounded-full bg-amber-400" />
              <span className="relative h-3 w-3 rounded-full bg-amber-500" />
            </span>
            Please reach the hospital now — your turn is close.
          </div>
        ) : null}

        {token.status === 'CALLED' ? (
          <div className="mq-gradient-mint rounded-2xl px-4 py-3 text-sm font-bold text-white">
            The doctor is calling token {token.number}. Please go in now.
          </div>
        ) : null}

        {token.status === 'HELD' ? (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
            You were not there when token {token.number} was called. You are held for a few more
            patients, then moved to the end of the queue. Show your QR code at reception now and
            you will be called next.
          </p>
        ) : null}

        <div className="flex flex-col items-center">
          {token.qr_code ? (
            <div className="rounded-3xl bg-white p-3 ring-1 ring-ink-100 shadow-card">
              <img
                src={api.tokenQrUrl(token.id)}
                alt={`QR code for token number ${token.number}`}
                className="h-44 w-44"
              />
            </div>
          ) : (
            <div className="flex h-44 w-44 items-center justify-center rounded-3xl bg-ink-50 px-4 text-center text-xs text-ink-500">
              The QR code is shown while the token is active
            </div>
          )}
          <p className="mt-3 text-center text-sm font-bold text-ink-800">
            {token.checked_in_at ? (
              <span className="inline-flex items-center gap-1.5 text-mint-700">
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.7-9.3a1 1 0 00-1.4-1.4L9 10.6 7.7 9.3a1 1 0 00-1.4 1.4l2 2a1 1 0 001.4 0l4-4z" clipRule="evenodd" />
                </svg>
                Checked in at reception
              </span>
            ) : (
              'Show this QR code at the reception desk'
            )}
          </p>
          {token.qr_code && !token.checked_in_at ? (
            <p className="mt-0.5 text-center text-xs text-ink-400">
              Screen will not scan? Tell them token {token.number}, Dr {token.doctor.name}.
            </p>
          ) : null}
        </div>

        <Tracker token={token} />

        {token.times_requeued > 0 && token.is_open ? (
          <p className="text-center text-xs text-ink-500">
            Moved to the end of the queue once. Your token number has not changed.
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onRefresh}>
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M15.3 4.7A7 7 0 003.1 9h1.6a5.5 5.5 0 019.5-3.2L12 8h5V3l-1.7 1.7zM4.7 15.3A7 7 0 0016.9 11h-1.6a5.5 5.5 0 01-9.5 3.2L8 12H3v5l1.7-1.7z" clipRule="evenodd" />
            </svg>
            Refresh
          </Button>
          {token.is_open ? (
            <Button variant="danger-soft" onClick={onCancel} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel token'}
            </Button>
          ) : (
            <span />
          )}
        </div>
        {token.is_open ? (
          <p className="text-center text-xs text-ink-400">
            Cancelling in advance carries no penalty. Not turning up does.
          </p>
        ) : null}
      </div>
    </article>
  )
}
