import { Badge, Button, EmptyState, formatMinutes } from './ui.jsx'

function CrowdMeter({ count }) {
  if (count === null || count === undefined) return null
  const level = count > 45 ? 'red' : count > 20 ? 'amber' : 'green'
  const label = count > 45 ? 'Very crowded' : count > 20 ? 'Busy' : 'Calm'
  return (
    <Badge tone={level}>
      <svg className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M7 8a3 3 0 100-6 3 3 0 000 6zM14.5 9a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM1.6 16.4A5.6 5.6 0 017 12a5.6 5.6 0 015.4 4.4.8.8 0 01-.8 1H2.4a.8.8 0 01-.8-1zM13.9 17.4h4.3a.8.8 0 00.8-1A4.6 4.6 0 0014.5 13c-.5 0-1 .1-1.4.2a7.2 7.2 0 011.3 3.4c0 .3 0 .5-.1.8z" />
      </svg>
      {label} · {count}
    </Badge>
  )
}

const Icon = {
  car: (
    <path d="M5 11l1.5-4.5A2 2 0 018.4 5h7.2a2 2 0 011.9 1.5L19 11m-14 0h14m-14 0a2 2 0 00-2 2v3h2m14-5a2 2 0 012 2v3h-2M5 16v2m14-2v2M7.5 14h.01M16.5 14h.01" />
  ),
  clock: <path d="M12 7v5l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />,
  pin: <path d="M12 21s-7-6.2-7-11.5a7 7 0 1114 0C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />,
  phone: (
    <path d="M3 5.5A2.5 2.5 0 015.5 3h1.1a1.7 1.7 0 011.6 1.2l.7 2.4a1.7 1.7 0 01-.5 1.7l-1 .9a13 13 0 005.4 5.4l.9-1a1.7 1.7 0 011.7-.5l2.4.7a1.7 1.7 0 011.2 1.6v1.1a2.5 2.5 0 01-2.5 2.5A15.5 15.5 0 013 5.5z" />
  ),
}

function Svg({ children, className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

/**
 * The five nearby hospitals, ranked by travel time plus waiting time.
 *
 * The ranking is shown rather than hidden: a bar splits each total into its
 * travel and waiting parts, so a patient can see why the hospital a little
 * further away can still be the quicker one.
 */
export default function HospitalResults({ results, onBook, bookingDoctorId, canBook, rankedBy }) {
  if (!results?.length) {
    return (
      <EmptyState
        title="No hospital found"
        icon={
          <Svg className="h-7 w-7">{Icon.pin}</Svg>
        }
      >
        No approved hospital nearby has a doctor in this department right now. Try a wider
        distance, or remove the government/private filter.
      </EmptyState>
    )
  }

  const longest = Math.max(...results.map((r) => r.total_minutes || 0), 1)

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-lg font-extrabold tracking-tight text-ink-900">
          {results.length} {results.length === 1 ? 'hospital' : 'hospitals'} near you
        </h2>
        <p className="text-xs font-medium text-ink-400">
          {rankedBy === 'travel_minutes + wait_minutes' ? 'Fastest total first' : rankedBy}
        </p>
      </div>

      <ol className="space-y-3">
        {results.map((row, index) => {
          const booking = bookingDoctorId === row.doctor.id
          const best = index === 0
          const travelShare = row.total_minutes ? (row.travel_minutes / row.total_minutes) * 100 : 50
          return (
            <li
              key={`${row.hospital.id}-${row.doctor.id}`}
              className="mq-rise"
              style={{ animationDelay: `${index * 0.06}s` }}
            >
              <article
                className={`overflow-hidden rounded-3xl bg-white shadow-card ring-1 ${
                  best ? 'ring-2 ring-brand-300' : 'ring-ink-100'
                }`}
              >
                {best ? (
                  <div className="mq-gradient flex items-center gap-2 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                    <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                      <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.8l-5.2 2.8 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
                    </svg>
                    Best match · quickest overall
                  </div>
                ) : null}

                <div className="px-4 pb-4 pt-4 sm:px-5">
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold ${
                        best ? 'mq-gradient text-white' : 'bg-ink-100 text-ink-600'
                      }`}
                      aria-label={`Rank ${index + 1}`}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-extrabold leading-snug text-ink-900">
                        {row.hospital.name}
                      </h3>
                      <p className="mt-0.5 text-sm text-ink-500">
                        {row.department.name}
                        {row.department.floor ? ` · ${row.department.floor}` : ''}
                      </p>
                    </div>
                    <Badge tone={row.hospital.kind === 'GOVERNMENT' ? 'green' : 'blue'} className="shrink-0">
                      {row.hospital.kind === 'GOVERNMENT' ? 'Govt' : 'Private'}
                    </Badge>
                  </div>

                  {/* ---- the ranking, as one bar --------------------------- */}
                  <div className="mt-4 rounded-2xl bg-ink-50 p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-400">Total time</span>
                      <span className="tabular text-xl font-extrabold text-ink-900">
                        {formatMinutes(row.total_minutes)}
                      </span>
                    </div>
                    <div
                      className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-ink-200"
                      style={{ width: `${Math.max(30, (row.total_minutes / longest) * 100)}%` }}
                      aria-hidden="true"
                    >
                      <span className="h-full bg-brand-500" style={{ width: `${travelShare}%` }} />
                      <span className="h-full bg-mint-400" style={{ width: `${100 - travelShare}%` }} />
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 text-sm">
                      <p className="flex items-center gap-2 text-ink-700">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
                          <Svg className="h-3.5 w-3.5">{Icon.car}</Svg>
                        </span>
                        <span>
                          <span className="font-bold">{formatMinutes(row.travel_minutes)}</span>
                          <span className="text-ink-400"> · {row.distance_km} km</span>
                        </span>
                      </p>
                      <p className="flex items-center gap-2 text-ink-700">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-mint-100 text-mint-700">
                          <Svg className="h-3.5 w-3.5">{Icon.clock}</Svg>
                        </span>
                        <span>
                          <span className="font-bold">{formatMinutes(row.wait_minutes)}</span>
                          <span className="text-ink-400"> · {row.people_waiting} ahead</span>
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-extrabold text-brand-700">
                      {row.doctor.name.replace(/^Dr\.?\s*/i, '').slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink-900">Dr {row.doctor.name}</p>
                      <p className="truncate text-xs text-ink-500">
                        {row.doctor.qualification} · speaks {row.doctor.languages} ·{' '}
                        {row.doctor.session_start}–{row.doctor.session_end}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {row.hospital.reception_online ? (
                      <Badge tone="green">
                        <span className="mq-pulse h-1.5 w-1.5 rounded-full bg-mint-500" />
                        Desk online
                      </Badge>
                    ) : (
                      <Badge tone="amber">Desk offline</Badge>
                    )}
                    <CrowdMeter count={row.hospital.crowd_count} />
                    <Badge tone="slate">{row.tokens_left} tokens left</Badge>
                  </div>

                  {!row.app_booking_open ? (
                    <p className="mt-3 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
                      {row.booking_blocked_reason}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 border-t border-ink-100 px-4 py-3 sm:px-5">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${row.hospital.latitude},${row.hospital.longitude}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100 transition hover:bg-brand-50 hover:text-brand-700"
                    aria-label={`Directions to ${row.hospital.name}`}
                    title={row.hospital.address || 'Directions'}
                  >
                    <Svg className="h-5 w-5">{Icon.pin}</Svg>
                  </a>
                  {row.hospital.phone ? (
                    <a
                      href={`tel:${row.hospital.phone}`}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100 transition hover:bg-brand-50 hover:text-brand-700"
                      aria-label={`Call ${row.hospital.name}`}
                    >
                      <Svg className="h-5 w-5">{Icon.phone}</Svg>
                    </a>
                  ) : null}
                  <Button
                    onClick={() => onBook(row)}
                    disabled={!row.app_booking_open || booking || !canBook}
                    className="h-12 flex-1"
                  >
                    {booking
                      ? 'Booking…'
                      : !canBook
                        ? 'You already hold a token'
                        : row.app_booking_open
                          ? `Book token #${row.next_token_number}`
                          : 'Booking paused'}
                  </Button>
                </div>
              </article>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
