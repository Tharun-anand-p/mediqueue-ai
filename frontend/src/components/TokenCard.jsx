import { api } from '../api.js'
import { Badge, Button, Card, formatMinutes } from './ui.jsx'

const STATUS = {
  WAITING: { tone: 'brand', label: 'Waiting' },
  CALLED: { tone: 'green', label: 'Your turn now' },
  HELD: { tone: 'amber', label: 'Held — you were not there' },
  SERVED: { tone: 'green', label: 'Seen by the doctor' },
  MISSED: { tone: 'red', label: 'Missed' },
  CANCELLED: { tone: 'slate', label: 'Cancelled' },
}

/**
 * The patient's live token, with the QR code they check in with.
 *
 * The token number and the QR code are deliberately stable: if the patient is
 * moved to the end of the queue after being absent, this card keeps showing
 * the same number and the same code.
 */
export default function TokenCard({ token, onCancel, cancelling, onRefresh }) {
  const status = STATUS[token.status] ?? { tone: 'slate', label: token.status }
  const nearlyUp = token.is_open && token.tokens_ahead <= token.alert_threshold

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Your token
          </p>
          <p className="mt-0.5 truncate text-base font-bold text-slate-900">
            {token.hospital.name}
          </p>
          <p className="truncate text-sm text-slate-600">
            {token.department.name} · Dr {token.doctor.name}
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      <div className="grid gap-5 px-5 py-5 sm:grid-cols-[auto_1fr] sm:items-start">
        <div className="flex flex-col items-center gap-2">
          <div className="rounded-2xl bg-white p-3 shadow-lift">
            {token.qr_code ? (
              <img
                src={api.tokenQrUrl(token.id)}
                alt={`QR code for token number ${token.number}`}
                className="h-36 w-36"
              />
            ) : (
              <div className="flex h-36 w-36 items-center justify-center text-center text-xs text-night-500">
                QR code is shown while the token is active
              </div>
            )}
          </div>
          <p className="text-center text-xs text-slate-500">
            {token.checked_in_at ? 'Checked in' : 'Show this at the hospital'}
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex items-baseline gap-3">
            <div>
              <p className="text-xs text-slate-500">Token number</p>
              <p className="text-5xl font-black leading-none text-white tabular">
                {token.number}
              </p>
            </div>
            <div className="border-l border-slate-200 pl-3">
              <p className="text-xs text-slate-500">Now serving</p>
              <p className="text-2xl font-bold leading-none text-slate-900">
                {token.current_token_number || '—'}
              </p>
            </div>
          </div>

          {token.is_open ? (
            <div
              className={`rounded-xl px-4 py-3 ring-1 ring-inset ${
                nearlyUp
                  ? 'bg-amber-50 text-amber-900 ring-amber-200'
                  : 'bg-slate-50 text-slate-700 ring-slate-200'
              }`}
            >
              <p className="text-sm font-semibold">
                {token.tokens_ahead === 0
                  ? 'You are next.'
                  : `${token.tokens_ahead} ${token.tokens_ahead === 1 ? 'patient' : 'patients'} ahead of you`}
              </p>
              <p className="mt-0.5 text-sm">
                About {formatMinutes(token.estimated_wait_minutes)} left
                {nearlyUp ? ' — please reach the hospital now.' : '.'}
              </p>
            </div>
          ) : null}

          {token.status === 'HELD' ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
              You were not there when token {token.number} was called. You are being held for a
              few more patients, then moved to the end of the queue. Scan your QR code at the
              hospital now and you will be called next.
            </p>
          ) : null}

          {token.times_requeued > 0 && token.is_open ? (
            <p className="text-xs text-slate-500">
              Moved to the end of the queue once. Your token number has not changed.
            </p>
          ) : null}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Booked from</dt>
              <dd className="font-medium text-slate-900">
                {token.channel === 'APP' ? 'The app' : 'Hospital counter'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Clinic</dt>
              <dd className="font-medium text-slate-900">
                {token.doctor.session_start}–{token.doctor.session_end}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onRefresh}>
              Refresh
            </Button>
            {token.is_open ? (
              <Button variant="danger" onClick={onCancel} disabled={cancelling}>
                {cancelling ? 'Cancelling…' : 'Cancel token'}
              </Button>
            ) : null}
          </div>

          {token.is_open ? (
            <p className="text-xs text-slate-500">
              Cancelling in advance carries no penalty. Not turning up does.
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  )
}
