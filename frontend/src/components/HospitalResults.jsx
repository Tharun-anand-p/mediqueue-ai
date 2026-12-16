import { Badge, Button, Card, EmptyState, formatMinutes } from './ui.jsx'

function CrowdMeter({ count }) {
  if (count === null || count === undefined) return null
  const level = count > 45 ? 'red' : count > 20 ? 'amber' : 'green'
  const label = count > 45 ? 'Very crowded' : count > 20 ? 'Busy' : 'Not crowded'
  return (
    <Badge tone={level}>
      <svg className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M7 8a3 3 0 100-6 3 3 0 000 6zM14.5 9a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM1.6 16.4A5.6 5.6 0 017 12a5.6 5.6 0 015.4 4.4.8.8 0 01-.8 1H2.4a.8.8 0 01-.8-1zM13.9 17.4h4.3a.8.8 0 00.8-1A4.6 4.6 0 0014.5 13c-.5 0-1 .1-1.4.2a7.2 7.2 0 011.3 3.4c0 .3 0 .5-.1.8z" />
      </svg>
      {label} · {count} waiting
    </Badge>
  )
}

/**
 * The five nearby hospitals, ranked by travel time plus waiting time.
 *
 * The ranking arithmetic is shown rather than hidden: a patient deciding where
 * to travel deserves to see why one hospital is ranked above another.
 */
export default function HospitalResults({
  results,
  onBook,
  bookingDoctorId,
  canBook,
  rankedBy,
}) {
  if (!results?.length) {
    return (
      <EmptyState title="No hospital found">
        No approved hospital nearby has a doctor available in this department right now.
        Try widening the distance, or removing the government/private filter.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">
          {results.length} {results.length === 1 ? 'hospital' : 'hospitals'} nearby
        </h2>
        <p className="text-xs text-slate-500">
          Ranked by {rankedBy === 'travel_minutes + wait_minutes' ? 'travel + waiting time' : rankedBy}
        </p>
      </div>

      <ol className="space-y-3">
        {results.map((row, index) => {
          const booking = bookingDoctorId === row.doctor.id
          return (
            <li key={`${row.hospital.id}-${row.doctor.id}`}>
              <Card className="overflow-hidden">
                <div className="flex items-start gap-3 px-4 py-4 sm:px-5">
                  <span
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-800"
                    aria-label={`Rank ${index + 1}`}
                  >
                    {index + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{row.hospital.name}</h3>
                      <Badge tone={row.hospital.kind === 'GOVERNMENT' ? 'green' : 'blue'}>
                        {row.hospital.kind === 'GOVERNMENT' ? 'Government' : 'Private'}
                      </Badge>
                    </div>

                    <p className="mt-0.5 text-sm text-slate-600">
                      {row.department.name}
                      {row.department.floor ? ` · ${row.department.floor}` : ''} · Dr{' '}
                      {row.doctor.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {row.doctor.qualification} · speaks {row.doctor.languages} · clinic{' '}
                      {row.doctor.session_start}–{row.doctor.session_end}
                    </p>

                    {/* The ranking, spelled out. */}
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-slate-500">Travel</dt>
                        <dd className="text-sm font-semibold text-slate-900">
                          {formatMinutes(row.travel_minutes)}
                          <span className="ml-1 font-normal text-slate-500">
                            · {row.distance_km} km
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Waiting</dt>
                        <dd className="text-sm font-semibold text-slate-900">
                          {formatMinutes(row.wait_minutes)}
                          <span className="ml-1 font-normal text-slate-500">
                            · {row.people_waiting} ahead
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Total</dt>
                        <dd className="text-sm font-bold text-brand-100">
                          {formatMinutes(row.total_minutes)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Your token</dt>
                        <dd className="text-sm font-semibold text-slate-900">
                          #{row.next_token_number}
                          <span className="ml-1 font-normal text-slate-500">
                            · {row.tokens_left} left
                          </span>
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <CrowdMeter count={row.hospital.crowd_count} />
                      {row.hospital.reception_online ? (
                        <Badge tone="green">
                          <span className="mq-pulse h-1.5 w-1.5 rounded-full bg-emerald-600" />
                          Reception online
                        </Badge>
                      ) : (
                        <Badge tone="amber">Reception offline</Badge>
                      )}
                    </div>

                    {!row.app_booking_open ? (
                      <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
                        {row.booking_blocked_reason}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                    {row.hospital.address ? <span>{row.hospital.address}</span> : null}
                    {row.hospital.phone ? (
                      <a className="font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white" href={`tel:${row.hospital.phone}`}>
                        {row.hospital.phone}
                      </a>
                    ) : null}
                    <a
                      className="font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
                      href={`https://www.google.com/maps/dir/?api=1&destination=${row.hospital.latitude},${row.hospital.longitude}`}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      Directions
                    </a>
                  </div>

                  <Button
                    onClick={() => onBook(row)}
                    disabled={!row.app_booking_open || booking || !canBook}
                    className="w-full sm:w-auto"
                  >
                    {booking
                      ? 'Booking…'
                      : row.app_booking_open
                        ? `Book token #${row.next_token_number}`
                        : 'Booking paused'}
                  </Button>
                </div>
              </Card>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
