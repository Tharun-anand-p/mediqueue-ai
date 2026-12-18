import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api.js'
import { Badge, Button, EmptyState, ErrorNote, Spinner, formatMinutes } from '../../components/ui.jsx'
import { INDIC } from './languages.js'
import { t } from './strings.js'

/**
 * The Hospitals tab: find a hospital by name, area or department, see its
 * departments and every doctor's live queue, and book with one of them.
 *
 * The symptom search answers "where should I go for this?". This answers
 * "I already know where" - a follow-up visit, the hospital near home, the
 * one a neighbour recommended.
 */

const KINDS = [
  { value: '', label: 'All' },
  { value: 'GOVERNMENT', label: 'Government' },
  { value: 'PRIVATE', label: 'Private' },
]

const QUICK = ['Eye', 'Heart', 'Children', 'Bone', 'Pregnancy', 'Skin', 'Teeth', 'ENT']

function Svg({ children, className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

const I = {
  search: <path d="M11 19a8 8 0 100-16 8 8 0 000 16zm10 2l-4.35-4.35" />,
  pin: <path d="M12 21s-7-6.2-7-11.5a7 7 0 1114 0C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />,
  phone: (
    <path d="M3 5.5A2.5 2.5 0 015.5 3h1.1a1.7 1.7 0 011.6 1.2l.7 2.4a1.7 1.7 0 01-.5 1.7l-1 .9a13 13 0 005.4 5.4l.9-1a1.7 1.7 0 011.7-.5l2.4.7a1.7 1.7 0 011.2 1.6v1.1a2.5 2.5 0 01-2.5 2.5A15.5 15.5 0 013 5.5z" />
  ),
  back: <path d="M15 18l-6-6 6-6" />,
  chevron: <path d="M9 18l6-6-6-6" />,
  x: <path d="M18 6L6 18M6 6l12 12" />,
  hospital: <path d="M4 21V7l8-4 8 4v14M9 21v-5h6v5M12 8v4m-2-2h4" />,
  locate: <path d="M12 2v3m0 14v3M2 12h3m14 0h3M12 17a5 5 0 100-10 5 5 0 000 10z" />,
}

function mapsLink(h) {
  return `https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`
}

function IconLink({ href, label, children, external }) {
  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
      aria-label={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100 transition hover:bg-brand-50 hover:text-brand-700"
    >
      {children}
    </a>
  )
}

// ---------------------------------------------------------------- the list

function HospitalCard({ hospital, index, onOpen }) {
  const govt = hospital.kind === 'GOVERNMENT'
  const shown = hospital.matched_departments.length ? hospital.matched_departments : null
  return (
    <li className="mq-rise" style={{ animationDelay: `${Math.min(index, 8) * 0.04}s` }}>
      <button
        type="button"
        onClick={() => onOpen(hospital)}
        className="group w-full rounded-3xl bg-white p-4 text-left shadow-card ring-1 ring-ink-100 transition hover:ring-brand-200 active:scale-[0.99]"
      >
        <div className="flex items-start gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              govt ? 'bg-mint-50 text-mint-700' : 'bg-brand-50 text-brand-700'
            }`}
          >
            <Svg className="h-5 w-5">{I.hospital}</Svg>
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-extrabold leading-snug text-ink-900">{hospital.name}</h3>
            <p className="mt-0.5 truncate text-xs text-ink-500">
              {[hospital.address, hospital.district].filter(Boolean).join(' · ')}
            </p>
          </div>
          <span className="mt-1 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500">
            <Svg className="h-5 w-5">{I.chevron}</Svg>
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Badge tone={govt ? 'green' : 'blue'}>{govt ? 'Govt' : 'Private'}</Badge>
          {hospital.distance_km !== null ? (
            <Badge tone="slate">
              {hospital.distance_km} km · {formatMinutes(hospital.travel_minutes)}
            </Badge>
          ) : null}
          {hospital.departments_open_today ? (
            <Badge tone="brand">
              {hospital.shortest_wait_minutes ? `Wait from ${formatMinutes(hospital.shortest_wait_minutes)}` : 'No wait now'}
            </Badge>
          ) : (
            <Badge tone="amber">No doctor free today</Badge>
          )}
          {hospital.reception_online ? null : <Badge tone="amber">Desk offline</Badge>}
        </div>

        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-ink-500">
          {shown ? (
            <>
              <span className="font-bold text-brand-700">Has {shown.join(', ')}</span>
              {' · '}
            </>
          ) : null}
          {hospital.departments.length} departments · {hospital.doctors_listed} doctors
        </p>
      </button>
    </li>
  )
}

// ------------------------------------------------------- one hospital, live

function DoctorRow({ hospital, department, doctor, canBook, booking, onBook }) {
  const free = doctor.available_today && doctor.tokens_left > 0
  const bookable = free && hospital.app_booking_open && canBook
  return (
    <li className="rounded-2xl bg-ink-50/70 p-3.5 ring-1 ring-inset ring-ink-100">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-extrabold text-brand-700 ring-1 ring-ink-100">
          {doctor.name.replace(/^Dr\.?\s*/i, '').slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink-900">Dr {doctor.name}</p>
          <p className="text-xs text-ink-500">
            {doctor.qualification} · {doctor.session_start}–{doctor.session_end}
            {doctor.languages ? ` · speaks ${doctor.languages}` : ''}
          </p>
        </div>
      </div>

      {doctor.available_today ? (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white px-2 py-2">
            <p className="tabular text-base font-extrabold text-ink-900">{doctor.current_token_number || '–'}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Serving</p>
          </div>
          <div className="rounded-xl bg-white px-2 py-2">
            <p className="tabular text-base font-extrabold text-ink-900">{doctor.people_waiting}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Waiting</p>
          </div>
          <div className="rounded-xl bg-white px-2 py-2">
            <p className="tabular text-base font-extrabold text-ink-900">{formatMinutes(doctor.estimated_wait_minutes)}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Wait</p>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">
          Not available today{doctor.availability_note ? `: ${doctor.availability_note}` : '.'}
        </p>
      )}

      {doctor.available_today ? (
        <Button
          className="mt-3 h-11 w-full"
          size="sm"
          disabled={!bookable || booking}
          onClick={() =>
            onBook({
              hospital,
              department: { code: department.code, name: department.name, floor: department.floor },
              doctor,
              next_token_number: doctor.next_token_number,
            })
          }
        >
          {booking
            ? 'Booking…'
            : !canBook
              ? 'You already hold a token'
              : doctor.tokens_left <= 0
                ? "Today's tokens are full"
                : !hospital.app_booking_open
                  ? 'App booking paused: use the counter'
                  : `Book token #${doctor.next_token_number} · ${doctor.tokens_left} left`}
        </Button>
      ) : null}
    </li>
  )
}

function HospitalDetail({ summary, focus, onBack, onBook, bookingDoctorId, canBook }) {
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(() => new Set(focus))

  async function load() {
    try {
      setDetail(await api.hospital(summary.id))
      setError(null)
    } catch (err) {
      setError(err)
    }
  }

  useEffect(() => {
    load()
    // Queues move: keep the numbers live while the page is open.
    const timer = setInterval(load, 15000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.id])

  const hospital = detail ?? summary
  const departments = useMemo(() => {
    const list = detail?.departments ?? []
    // Departments the patient searched for come first.
    return [...list].sort((a, b) => Number(focus.includes(b.name)) - Number(focus.includes(a.name)))
  }, [detail, focus])

  function toggle(name) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  async function book(row) {
    await onBook(row)
    load()
  }

  const govt = hospital.kind === 'GOVERNMENT'

  return (
    <div className="mq-rise space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-ink-700 shadow-card ring-1 ring-ink-100"
      >
        <Svg className="h-4 w-4">{I.back}</Svg> All hospitals
      </button>

      <section className="overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-ink-100">
        <div className="mq-hero px-5 pb-5 pt-5 text-white">
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider">
              {govt ? 'Government' : 'Private'}
            </span>
            {hospital.reception_online ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-400/25 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider">
                <span className="mq-pulse h-1.5 w-1.5 rounded-full bg-mint-300" /> Desk online
              </span>
            ) : (
              <span className="rounded-full bg-amber-400/25 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider">
                Desk offline
              </span>
            )}
          </div>
          <h2 className="mt-3 text-xl font-extrabold leading-tight tracking-tight">{hospital.name}</h2>
          <p className="mt-1 text-sm text-white/75">
            {[hospital.address, hospital.city, hospital.district].filter(Boolean).join(', ')}
          </p>
          {summary.distance_km !== null ? (
            <p className="mt-2 text-sm font-semibold text-white/90">
              {summary.distance_km} km away · about {formatMinutes(summary.travel_minutes)} by road
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2 px-4 py-3">
          <IconLink href={mapsLink(hospital)} label={`Directions to ${hospital.name}`} external>
            <Svg className="h-5 w-5">{I.pin}</Svg>
          </IconLink>
          {hospital.phone ? (
            <IconLink href={`tel:${hospital.phone}`} label={`Call ${hospital.name}`}>
              <Svg className="h-5 w-5">{I.phone}</Svg>
            </IconLink>
          ) : null}
          <div className="min-w-0 flex-1 text-right text-xs text-ink-500">
            {hospital.crowd_count !== null && hospital.crowd_count !== undefined ? (
              <p>
                <span className="font-bold text-ink-800">{hospital.crowd_count}</span> people in the waiting hall
              </p>
            ) : null}
            {hospital.phone ? <p className="tabular">{hospital.phone}</p> : null}
          </div>
        </div>
      </section>

      {!hospital.app_booking_open && detail ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          Reception is offline, so app booking is paused. Tokens are still given at the hospital counter.
        </p>
      ) : null}

      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <div className="flex items-baseline justify-between px-1">
        <h3 className="text-lg font-extrabold tracking-tight text-ink-900">Departments</h3>
        <p className="text-xs font-medium text-ink-400">Live · updates every 15 s</p>
      </div>

      {!detail ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <ul className="space-y-2.5">
          {departments.map((department) => {
            const expanded = open.has(department.name)
            const free = department.doctors.filter((d) => d.available_today && d.tokens_left > 0)
            const shortest = free.length ? Math.min(...free.map((d) => d.estimated_wait_minutes)) : null
            const searched = focus.includes(department.name)
            return (
              <li
                key={department.id}
                className={`overflow-hidden rounded-3xl bg-white shadow-card ring-1 ${
                  searched ? 'ring-2 ring-brand-300' : 'ring-ink-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggle(department.name)}
                  aria-expanded={expanded}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-extrabold text-ink-900">{department.name}</p>
                    <p className="text-xs text-ink-500">
                      {department.floor ? `${department.floor} · ` : ''}
                      {department.doctors.length} {department.doctors.length === 1 ? 'doctor' : 'doctors'}
                    </p>
                  </div>
                  {free.length ? (
                    <Badge tone="green">{shortest ? formatMinutes(shortest) : 'No wait'}</Badge>
                  ) : (
                    <Badge tone="amber">Full / away</Badge>
                  )}
                  <span className={`text-ink-400 transition ${expanded ? 'rotate-90' : ''}`}>
                    <Svg className="h-5 w-5">{I.chevron}</Svg>
                  </span>
                </button>
                {expanded ? (
                  <ul className="space-y-2 border-t border-ink-100 px-3 pb-3 pt-3">
                    {department.doctors.map((doctor) => (
                      <DoctorRow
                        key={doctor.id}
                        hospital={hospital}
                        department={department}
                        doctor={doctor}
                        canBook={canBook}
                        booking={bookingDoctorId === doctor.id}
                        onBook={book}
                      />
                    ))}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// --------------------------------------------------------------------- tab

export default function HospitalsTab({
  language,
  location,
  locationLabel,
  onUseLocation,
  onBook,
  bookingDoctorId,
  canBook,
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)
  const requestRef = useRef(0)
  const indic = INDIC.has(language) ? 'script-indic' : ''

  // Search as the patient types, a moment after they pause.
  useEffect(() => {
    const id = ++requestRef.current
    setBusy(true)
    const timer = setTimeout(async () => {
      try {
        const response = await api.hospitalDirectory({
          q: query.trim() || undefined,
          kind: kind || undefined,
          latitude: location.latitude,
          longitude: location.longitude,
        })
        if (id === requestRef.current) {
          setResults(response.results)
          setError(null)
        }
      } catch (err) {
        if (id === requestRef.current) setError(err)
      } finally {
        if (id === requestRef.current) setBusy(false)
      }
    }, query ? 250 : 0)
    return () => clearTimeout(timer)
  }, [query, kind, location.latitude, location.longitude])

  function open(hospital) {
    setSelected(hospital)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (selected) {
    return (
      <HospitalDetail
        summary={selected}
        focus={selected.matched_departments}
        onBack={() => setSelected(null)}
        onBook={onBook}
        bookingDoctorId={bookingDoctorId}
        canBook={canBook}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100">
        <label className="relative block">
          <span className="sr-only">{t('hospitalsSearch', language)}</span>
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400">
            <Svg className="h-5 w-5">{I.search}</Svg>
          </span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('hospitalsSearch', language)}
            enterKeyHint="search"
            className={`h-14 w-full rounded-2xl bg-ink-50 pl-12 pr-12 text-[15px] font-semibold text-ink-900 outline-none ring-1 ring-inset ring-ink-100 placeholder:font-medium placeholder:text-ink-400 focus:bg-white focus:ring-2 focus:ring-brand-400 ${indic}`}
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink-200 text-ink-600"
            >
              <Svg className="h-4 w-4">{I.x}</Svg>
            </button>
          ) : null}
        </label>

        <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {QUICK.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => setQuery(word)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset transition ${
                query.toLowerCase() === word.toLowerCase()
                  ? 'bg-brand-600 text-white ring-brand-600'
                  : 'bg-white text-ink-600 ring-ink-200 hover:ring-brand-300'
              }`}
            >
              {word}
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex rounded-full bg-ink-100 p-1">
            {KINDS.map((choice) => (
              <button
                key={choice.value}
                type="button"
                onClick={() => setKind(choice.value)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  kind === choice.value ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
                }`}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onUseLocation}
            className="inline-flex min-w-0 items-center gap-1 text-xs font-bold text-brand-700"
          >
            <Svg className="h-4 w-4 shrink-0">{I.locate}</Svg>
            <span className="truncate">{locationLabel}</span>
          </button>
        </div>
      </div>

      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-lg font-extrabold tracking-tight text-ink-900">
          {results ? `${results.length} ${results.length === 1 ? 'hospital' : 'hospitals'}` : 'Hospitals'}
        </h2>
        <p className="text-xs font-medium text-ink-400">{busy ? 'Searching…' : 'Nearest first'}</p>
      </div>

      {results === null ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : results.length === 0 ? (
        <EmptyState title="No hospital matches" icon={<Svg className="h-7 w-7">{I.hospital}</Svg>}>
          Try part of the name ("Stanley"), an area ("Anna Nagar") or what you need ("eye", "bone").
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {results.map((hospital, index) => (
            <HospitalCard key={hospital.id} hospital={hospital} index={index} onOpen={open} />
          ))}
        </ul>
      )}
    </div>
  )
}
