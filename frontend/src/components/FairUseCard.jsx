import { Badge, Card } from './ui.jsx'

/**
 * The fair-use standing, shown plainly rather than sprung on the patient when
 * a booking is refused.
 */
export default function FairUseCard({ fairUse, rules }) {
  if (!fairUse) return null

  const used = fairUse.missed_days_in_window
  const limit = fairUse.missed_days_limit

  return (
    <Card className="px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Fair use</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Missed appointments between {fairUse.window_start} and {fairUse.window_end}
          </p>
        </div>
        {fairUse.app_booking_allowed ? (
          <Badge tone="green">App booking open</Badge>
        ) : (
          <Badge tone="red">App booking suspended</Badge>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2" aria-hidden="true">
        {Array.from({ length: limit }).map((_, index) => (
          <span
            key={index}
            className={`h-2 flex-1 rounded-full ${
              index < used ? 'bg-rose-500' : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
      <p className="mt-2 text-sm text-slate-700">
        {used} of {limit} missed days used
        {used > 0 ? ` (${fairUse.missed_dates.join(', ')})` : ''}
      </p>

      {!fairUse.app_booking_allowed ? (
        <p className="mt-3 rounded-xl bg-rose-50 px-3.5 py-3 text-sm text-rose-900 ring-1 ring-inset ring-rose-200">
          App booking reopens on <strong>{fairUse.suspended_until}</strong>. You can still take a
          token at the hospital counter — counter booking is never suspended.
        </p>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          {limit} missed days without checking in inside{' '}
          {rules?.missed_window_months ?? 3} months pause app booking for{' '}
          {rules?.suspension_months ?? 1} month. Cancelling in advance, a doctor being absent
          and system faults never count.
        </p>
      )}
    </Card>
  )
}
