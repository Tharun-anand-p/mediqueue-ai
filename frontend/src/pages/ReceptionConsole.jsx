import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError, api, getToken, setToken } from '../api.js'
import StaffLogin from '../apps/staff/StaffLogin.jsx'
import StaffShell from '../apps/staff/StaffShell.jsx'
import CheckInScanner from '../components/CheckInScanner.jsx'
import {
  Badge,
  Button,
  EmptyState,
  ErrorNote,
  Field,
  Spinner,
  SuccessNote,
  inputClass,
} from '../components/ui.jsx'

function Svg({ children, className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

const SCAN_ICON = <path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M7 12h10" />

function LoginForm({ onSignedIn }) {
  const [hospitals, setHospitals] = useState([])
  const [hospitalId, setHospitalId] = useState('')
  const [pin, setPin] = useState('1234')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    api
      .receptionHospitals()
      .then((r) => {
        setHospitals(r.hospitals)
        if (r.hospitals.length) setHospitalId(String(r.hospitals[0].id))
      })
      .catch(setError)
  }, [])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await api.receptionLogin(Number(hospitalId), pin.trim())
      setToken('reception', response.token)
      onSignedIn()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Sign in to your desk</h2>
      <p className="mt-1 text-sm text-ink-500">
        Only hospitals approved by the platform host can sign in.
      </p>
      <form onSubmit={submit} className="mt-7 space-y-5">
        <Field label="Hospital" htmlFor="hospital">
          <select
            id="hospital"
            value={hospitalId}
            onChange={(event) => setHospitalId(event.target.value)}
            className={inputClass}
            required
          >
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.kind === 'GOVERNMENT' ? 'Govt' : 'Private'})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Desk PIN" htmlFor="pin" hint="Prototype demo PIN: 1234">
          <input
            id="pin"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            inputMode="numeric"
            type="password"
            autoComplete="current-password"
            className={`${inputClass} text-center text-2xl font-extrabold tracking-[0.6em]`}
            required
          />
        </Field>
        <ErrorNote error={error} onDismiss={() => setError(null)} />
        <Button type="submit" size="lg" disabled={busy || !hospitalId} className="w-full">
          {busy ? 'Signing in…' : 'Open the desk'}
          <Svg className="h-5 w-5"><path d="M5 12h14m-6-6l6 6-6 6" /></Svg>
        </Button>
      </form>
    </div>
  )
}

function Stat({ label, value, hint, tone = 'ink', icon }) {
  const tones = {
    ink: 'bg-ink-100 text-ink-600',
    brand: 'bg-brand-50 text-brand-600',
    mint: 'bg-mint-50 text-mint-600',
    amber: 'bg-amber-50 text-amber-600',
  }
  return (
    <div className="flex items-center gap-3.5 rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${tones[tone]}`}>
        <Svg>{icon}</Svg>
      </span>
      <div className="min-w-0">
        <p className="tabular text-2xl font-extrabold leading-none text-ink-900">{value}</p>
        <p className="mt-1 truncate text-xs font-semibold text-ink-500">
          {label}
          {hint ? <span className="font-normal text-ink-400"> · {hint}</span> : null}
        </p>
      </div>
    </div>
  )
}

function DoctorQueue({ entry, onAction, busyAction }) {
  const { doctor, department } = entry
  const [walkInName, setWalkInName] = useState('')
  const [showAll, setShowAll] = useState(false)
  const busy = (name) => busyAction === `${name}:${doctor.id}`
  const anyBusy = Boolean(busyAction)
  const rows = showAll ? entry.queue : entry.queue.slice(0, 5)
  const checkedIn = entry.queue.filter((r) => r.checked_in).length

  return (
    <article className="flex flex-col overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-ink-100">
      <div className="flex items-start gap-3 px-5 pb-4 pt-5">
        <span className="mq-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold text-white">
          {doctor.name.replace(/^Dr\.?\s*/i, '').slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-extrabold text-ink-900">Dr {doctor.name}</h3>
          <p className="truncate text-xs text-ink-500">
            {department.name}
            {department.floor ? ` · ${department.floor}` : ''} · {doctor.session_start}–{doctor.session_end}
          </p>
        </div>
        {entry.available_today ? (
          <Badge tone="green">
            <span className="h-1.5 w-1.5 rounded-full bg-mint-500" /> In today
          </Badge>
        ) : (
          <Badge tone="red">{entry.availability_note || 'Away'}</Badge>
        )}
      </div>

      {/* ---- with the doctor ------------------------------------------- */}
      <div className="px-5">
        {entry.current ? (
          <div className="mq-hero flex items-center gap-4 rounded-2xl px-4 py-3.5 text-white">
            <div className="text-center">
              <p className="text-[10px] font-bold uppercase tracking-widest text-white/60">Now</p>
              <p className="tabular text-3xl font-extrabold leading-none">{entry.current.number}</p>
            </div>
            <div className="min-w-0 flex-1 border-l border-white/20 pl-4">
              <p className="truncate text-sm font-extrabold">{entry.current.patient_name}</p>
              <p className="text-xs text-white/70">
                {entry.current.channel === 'APP' ? 'App booking' : 'Counter'} ·{' '}
                {entry.current.checked_in ? 'checked in ✓' : 'not checked in'}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl bg-ink-50 px-4 py-3.5 text-sm text-ink-500 ring-1 ring-inset ring-ink-100">
            <Svg className="h-5 w-5 text-ink-400"><path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0" /></Svg>
            Nobody is with the doctor
          </div>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2 px-5 py-4 text-center">
        {[
          ['Waiting', entry.people_waiting],
          ['Checked in', checkedIn],
          ['Served', entry.served_count],
          ['Last no.', entry.last_issued_number],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-ink-50 px-1 py-2">
            <p className="tabular text-lg font-extrabold text-ink-900">{value}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">{label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 px-5">
        {entry.current ? (
          <>
            <Button variant="success" onClick={() => onAction('served', doctor.id)} disabled={anyBusy} className="flex-1">
              {busy('served') ? 'Saving…' : 'Seen · call next'}
            </Button>
            <Button variant="secondary" onClick={() => onAction('absent', doctor.id)} disabled={anyBusy} className="flex-1">
              {busy('absent') ? 'Saving…' : 'Absent · hold'}
            </Button>
          </>
        ) : (
          <Button
            onClick={() => onAction('call-next', doctor.id)}
            disabled={anyBusy || !entry.available_today || entry.people_waiting === 0}
            className="flex-1"
          >
            {busy('call-next') ? 'Calling…' : entry.people_waiting === 0 ? 'Queue is empty' : 'Call next patient'}
          </Button>
        )}
      </div>

      {/* ---- queue ------------------------------------------------------ */}
      {entry.queue.length ? (
        <div className="mt-4 border-t border-ink-100 px-5 py-3">
          <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">
            Up next ({entry.queue.length})
          </p>
          <ol className="divide-y divide-ink-100">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center gap-3 py-2">
                <span className="tabular w-9 shrink-0 text-base font-extrabold text-ink-900">{row.number}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-ink-700">{row.patient_name}</span>
                {row.status === 'HELD' ? <Badge tone="amber">Held</Badge> : null}
                {row.times_requeued > 0 ? <Badge tone="amber">Moved</Badge> : null}
                {row.checked_in ? (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mint-100 text-mint-700" title="Checked in">
                    <Svg className="h-3.5 w-3.5"><path d="M5 12l5 5 9-10" /></Svg>
                  </span>
                ) : (
                  <span className="h-6 w-6 rounded-full border-2 border-dashed border-ink-200" title="Not checked in yet" />
                )}
                <span
                  className={`w-14 shrink-0 rounded-full py-0.5 text-center text-[10px] font-extrabold uppercase tracking-wider ${
                    row.channel === 'APP' ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-600'
                  }`}
                >
                  {row.channel === 'APP' ? 'App' : 'Counter'}
                </span>
              </li>
            ))}
          </ol>
          {entry.queue.length > 5 ? (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-1 text-xs font-bold text-brand-600 hover:underline">
              {showAll ? 'Show fewer' : `Show all ${entry.queue.length}`}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-4" />
      )}

      {/* ---- counter token + doctor controls --------------------------- */}
      <div className="mt-auto space-y-3 border-t border-ink-100 bg-ink-50/60 px-5 py-4">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            onAction('counter', doctor.id, walkInName.trim())
            setWalkInName('')
          }}
        >
          <label className="sr-only" htmlFor={`walkin-${doctor.id}`}>Walk-in patient name</label>
          <input
            id={`walkin-${doctor.id}`}
            value={walkInName}
            onChange={(event) => setWalkInName(event.target.value)}
            placeholder="Walk-in patient name"
            className={`${inputClass} bg-white py-2.5 text-sm`}
          />
          <Button type="submit" variant="soft" disabled={anyBusy} className="shrink-0">
            {busy('counter') ? '…' : `+ Token #${entry.last_issued_number + 1}`}
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAction(entry.available_today ? 'mark-away' : 'mark-back', doctor.id)}
            disabled={anyBusy}
          >
            {entry.available_today ? 'Doctor not available' : 'Doctor is back'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onAction('close-day', doctor.id)} disabled={anyBusy}>
            Close clinic
          </Button>
        </div>
      </div>
    </article>
  )
}

export default function ReceptionConsole({ meta, metaError }) {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(Boolean(getToken('reception')))
  const [signedIn, setSignedIn] = useState(Boolean(getToken('reception')))
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busyAction, setBusyAction] = useState(null)
  const [crowd, setCrowd] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [wedgeCode, setWedgeCode] = useState(null)

  const load = useCallback(async () => {
    if (!getToken('reception')) {
      setLoading(false)
      setSignedIn(false)
      return
    }
    try {
      const response = await api.receptionDashboard()
      setDashboard(response)
      setSignedIn(true)
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setToken('reception', null)
        setSignedIn(false)
      } else {
        setError(err)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Keep the desk's view current without a manual refresh.
  useEffect(() => {
    if (!signedIn) return undefined
    const timer = setInterval(load, 12000)
    return () => clearInterval(timer)
  }, [signedIn, load])

  // A handheld USB scanner types the code fast and presses Enter. Catch that
  // anywhere on the console, so the desk never has to click before scanning.
  // "/" also opens the scanner, like search boxes on many sites.
  useEffect(() => {
    if (!signedIn || scannerOpen) return undefined
    let buffer = ''
    let last = 0
    const onKey = (event) => {
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const now = performance.now()
      if (now - last > 100) buffer = ''
      last = now
      if (event.key === 'Enter') {
        if (/^MQ-[\w-]{6,}$/.test(buffer)) {
          event.preventDefault()
          setWedgeCode({ value: buffer, at: Date.now() })
          setScannerOpen(true)
        }
        buffer = ''
        return
      }
      if (event.key === '/' && !buffer) {
        event.preventDefault()
        setWedgeCode(null)
        setScannerOpen(true)
        return
      }
      if (event.key.length === 1) buffer += event.key
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [signedIn, scannerOpen])

  async function handleAction(action, doctorId, payload) {
    setBusyAction(`${action}:${doctorId}`)
    setError(null)
    setNotice(null)
    try {
      let response
      if (action === 'served' || action === 'absent') {
        response = await api.advanceQueue(doctorId, action)
      } else if (action === 'call-next') {
        response = await api.callNext(doctorId)
      } else if (action === 'counter') {
        response = await api.issueCounterToken(doctorId, payload || '', null)
      } else if (action === 'mark-away') {
        response = await api.setDoctorAvailability(doctorId, false, 'Not available today')
      } else if (action === 'mark-back') {
        response = await api.setDoctorAvailability(doctorId, true, '')
      } else if (action === 'close-day') {
        response = await api.closeDay(doctorId)
      }
      if (response?.message) setNotice(response.message)
      if (action === 'mark-away' && response?.tokens_cancelled_without_penalty) {
        setNotice(
          `${response.tokens_cancelled_without_penalty} tokens cancelled. A doctor being absent carries no penalty for any patient.`,
        )
      }
      await load()
    } catch (err) {
      setError(err)
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  async function togglePresence() {
    setError(null)
    try {
      const response = await api.setPresence(!dashboard.hospital.reception_online)
      setNotice(response.message)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  async function submitCrowd(event) {
    event.preventDefault()
    setError(null)
    try {
      await api.updateCrowd(Number(crowd))
      setCrowd('')
      setNotice('Crowd count updated. No image or video is stored.')
      await load()
    } catch (err) {
      setError(err)
    }
  }

  async function runDailyUpdate() {
    setError(null)
    const allDoctorIds = dashboard.departments.flatMap((d) => d.doctors.map((entry) => entry.doctor.id))
    const available = dashboard.departments.flatMap((d) =>
      d.doctors.filter((entry) => entry.available_today).map((entry) => entry.doctor.id),
    )
    try {
      const response = await api.dailyAvailability(available, [], 'Daily 6 a.m. update')
      setNotice(`Daily availability confirmed for ${response.doctors_updated} of ${allDoctorIds.length} doctors.`)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  function signOut() {
    setToken('reception', null)
    setSignedIn(false)
    setDashboard(null)
  }

  const doctors = useMemo(
    () =>
      dashboard?.departments.flatMap((d) =>
        d.doctors.map((entry) => ({ id: entry.doctor.id, name: entry.doctor.name, department: d.name })),
      ) ?? [],
    [dashboard],
  )

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas">
        <Spinner label="Opening the reception desk" />
      </div>
    )
  }

  if (!signedIn) {
    return (
      <StaffLogin
        role="Reception desk"
        title="Run today's OPD queue from one screen."
        lead="Every token — booked on a phone or at this counter — lands in one queue per doctor. Scan patients in as they arrive and call them in order."
        features={[
          { icon: 'scan', title: 'Scan to check in', text: 'Webcam, handheld USB scanner or token number. A tone confirms each patient.' },
          { icon: 'queue', title: 'One fair queue', text: 'App and counter tokens share one sequence. Absent patients are held, then moved to the end.' },
          { icon: 'doctor', title: 'Doctor availability', text: 'Mark a doctor away and their tokens are cancelled without penalty to anyone.' },
        ]}
      >
        <LoginForm onSignedIn={load} />
      </StaffLogin>
    )
  }

  if (!dashboard) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
        <ErrorNote error={error || 'Could not open the desk.'} />
      </div>
    )
  }

  const { hospital } = dashboard
  const entries = dashboard.departments.flatMap((d) => d.doctors.map((entry) => ({ ...entry, department: d })))
  const totalWaiting = entries.reduce((sum, e) => sum + e.people_waiting, 0)
  const totalServed = entries.reduce((sum, e) => sum + e.served_count, 0)
  const totalCheckedIn = entries.reduce((sum, e) => sum + e.queue.filter((r) => r.checked_in).length, 0)
  const doctorsIn = entries.filter((e) => e.available_today).length
  const visibleDepartments =
    departmentFilter === 'all'
      ? dashboard.departments
      : dashboard.departments.filter((d) => String(d.id) === departmentFilter)

  const actions = (
    <>
      <button
        type="button"
        onClick={togglePresence}
        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold ring-1 ring-inset transition ${
          hospital.reception_online
            ? 'bg-mint-500/15 text-mint-200 ring-mint-400/30 hover:bg-mint-500/25'
            : 'bg-amber-400/15 text-amber-200 ring-amber-300/30 hover:bg-amber-400/25'
        }`}
        title={hospital.reception_online ? 'Go offline: pauses app booking' : 'Go online: opens app booking'}
      >
        <span className={`h-2 w-2 rounded-full ${hospital.reception_online ? 'mq-pulse bg-mint-400' : 'bg-amber-400'}`} />
        {hospital.reception_online ? 'Online · app booking open' : 'Offline · app booking paused'}
      </button>
      <Button size="sm" onClick={() => { setWedgeCode(null); setScannerOpen(true) }} className="px-4">
        <Svg className="h-4 w-4">{SCAN_ICON}</Svg>
        Scan QR
        <kbd className="hidden rounded-md bg-white/20 px-1.5 text-[10px] font-bold sm:inline">/</kbd>
      </Button>
      <Button size="sm" variant="glass" onClick={signOut}>
        Sign out
      </Button>
    </>
  )

  return (
    <StaffShell role="Reception desk" subtitle={hospital.name} meta={meta} metaError={metaError} actions={actions}>
      <div className="space-y-6">
        {/* ---- title + stats ------------------------------------------- */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-ink-500">
              {new Date(dashboard.day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · {hospital.city}
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink-900">{hospital.name}</h1>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Waiting now" value={totalWaiting} tone="brand" icon={<path d="M12 7v5l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />} />
          <Stat label="Checked in" value={totalCheckedIn} tone="mint" icon={<path d="M5 12l5 5 9-10" />} />
          <Stat label="Seen today" value={totalServed} tone="ink" icon={<path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0" />} />
          <Stat label="Doctors in" value={`${doctorsIn}/${entries.length}`} tone="mint" icon={<path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0M12 15v4m-2-2h4" />} />
          <Stat
            label="Crowd"
            value={hospital.crowd_count ?? '—'}
            hint="head count"
            tone={hospital.crowd_count > 45 ? 'amber' : 'ink'}
            icon={<path d="M7 8a3 3 0 100-6 3 3 0 000 6zm10 1a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM1.6 17A5.6 5.6 0 0112.4 17M13 17a4.6 4.6 0 018.9 0" />}
          />
        </div>

        {/* ---- scan banner + housekeeping ------------------------------ */}
        <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr_1fr]">
          <button
            type="button"
            onClick={() => { setWedgeCode(null); setScannerOpen(true) }}
            className="mq-hero group relative flex items-center gap-4 overflow-hidden rounded-3xl p-5 text-left text-white shadow-lift"
          >
            <span className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-mint-400/25 blur-2xl" aria-hidden="true" />
            <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 transition group-hover:scale-105">
              <Svg className="h-7 w-7">{SCAN_ICON}</Svg>
            </span>
            <span className="relative min-w-0">
              <span className="block text-lg font-extrabold">Patient arrived? Scan their QR</span>
              <span className="block text-sm text-white/75">
                Webcam, USB scanner (just scan — no click needed) or token number. Press{' '}
                <kbd className="rounded bg-white/20 px-1.5 font-bold">/</kbd> any time.
              </span>
            </span>
          </button>

          <div
            className={`rounded-3xl p-4 ring-1 ring-inset ${
              dashboard.availability_updated_today
                ? 'bg-mint-50 text-mint-700 ring-mint-100'
                : 'bg-amber-50 text-amber-900 ring-amber-200'
            }`}
          >
            <p className="text-sm font-extrabold">
              {dashboard.availability_updated_today ? 'Availability confirmed today' : 'Confirm today’s doctors'}
            </p>
            <p className="mt-0.5 text-xs opacity-80">Hospitals confirm which doctors are in at 6 a.m. each day.</p>
            {!dashboard.availability_updated_today ? (
              <Button size="sm" variant="secondary" onClick={runDailyUpdate} className="mt-3">
                Confirm availability
              </Button>
            ) : null}
          </div>

          <form onSubmit={submitCrowd} className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100">
            <p className="text-sm font-extrabold text-ink-900">Waiting-hall head count</p>
            <p className="mt-0.5 text-xs text-ink-500">From the hall camera. Count only, never images.</p>
            <div className="mt-3 flex gap-2">
              <input
                value={crowd}
                onChange={(event) => setCrowd(event.target.value)}
                type="number"
                min="0"
                placeholder={String(hospital.crowd_count ?? 'Count')}
                className={`${inputClass} py-2 text-sm`}
                aria-label="Head count"
              />
              <Button type="submit" size="sm" variant="soft" disabled={crowd === ''}>
                Update
              </Button>
            </div>
          </form>
        </div>

        <SuccessNote onDismiss={() => setNotice(null)}>{notice}</SuccessNote>
        <ErrorNote error={error} onDismiss={() => setError(null)} />

        {/* ---- department filter --------------------------------------- */}
        {dashboard.departments.length > 1 ? (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {[{ id: 'all', name: 'All departments' }, ...dashboard.departments].map((d) => {
              const selected = departmentFilter === String(d.id)
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDepartmentFilter(String(d.id))}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                    selected ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-200 hover:bg-ink-50'
                  }`}
                >
                  {d.name}
                </button>
              )
            })}
          </div>
        ) : null}

        {dashboard.departments.length === 0 ? (
          <EmptyState title="No departments listed">This hospital has not listed any departments yet.</EmptyState>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {visibleDepartments.flatMap((department) =>
            department.doctors.map((entry) => (
              <DoctorQueue
                key={entry.doctor.id}
                entry={{ ...entry, department }}
                onAction={handleAction}
                busyAction={busyAction}
              />
            )),
          )}
        </div>
      </div>

      <CheckInScanner
        open={scannerOpen}
        onClose={() => {
          setScannerOpen(false)
          setWedgeCode(null)
        }}
        doctors={doctors}
        initialCode={wedgeCode}
        onCheckedIn={() => load()}
      />
    </StaffShell>
  )
}
