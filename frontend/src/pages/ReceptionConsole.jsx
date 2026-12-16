import { useCallback, useEffect, useState } from 'react'
import { ApiError, api, getToken, setToken } from '../api.js'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Field,
  Spinner,
  formatMinutes,
  inputClass,
} from '../components/ui.jsx'

function Login({ onSignedIn }) {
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
    <Card className="mx-auto max-w-md px-5 py-6">
      <h2 className="text-lg font-bold text-slate-900">Reception desk sign-in</h2>
      <p className="mt-1 text-sm text-slate-600">
        This console runs on the hospital's own computer. Only hospitals the platform host has
        approved can sign in.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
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
        <Field label="Reception PIN" htmlFor="pin" hint="Prototype demo PIN: 1234">
          <input
            id="pin"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            inputMode="numeric"
            className={inputClass}
            required
          />
        </Field>
        <ErrorNote error={error} onDismiss={() => setError(null)} />
        <Button type="submit" disabled={busy || !hospitalId} className="w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </Card>
  )
}

function DoctorQueue({ entry, onAction, busyAction }) {
  const { doctor, department } = entry
  const [walkInName, setWalkInName] = useState('')

  const busy = (name) => busyAction === `${name}:${doctor.id}`

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-slate-900">Dr {doctor.name}</h3>
          <p className="text-sm text-slate-600">
            {department.name} · {doctor.session_start}–{doctor.session_end} ·{' '}
            {doctor.minutes_per_patient} min per patient
          </p>
        </div>
        {entry.available_today ? (
          <Badge tone="green">Available today</Badge>
        ) : (
          <Badge tone="red">{entry.availability_note || 'Not available'}</Badge>
        )}
      </div>

      <div className="grid gap-4 px-5 py-4 sm:grid-cols-4">
        {[
          ['Now serving', entry.current_token_number || '—'],
          ['Last issued', entry.last_issued_number],
          ['Waiting', entry.people_waiting],
          ['Served', entry.served_count],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-2xl font-bold text-slate-900">{value}</p>
          </div>
        ))}
      </div>

      {entry.current ? (
        <div className="mx-5 mb-4 rounded-xl bg-white/10 px-4 py-3 ring-1 ring-inset ring-white/25">
          <p className="text-sm font-semibold text-white">
            With the doctor: token {entry.current.number} — {entry.current.patient_name}
          </p>
          <p className="text-xs text-ink-500">
            {entry.current.channel === 'APP' ? 'Booked from the app' : 'Counter walk-in'} ·{' '}
            {entry.current.checked_in ? 'checked in by QR' : 'not checked in'}
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        {entry.current ? (
          <>
            <Button
              onClick={() => onAction('served', doctor.id)}
              disabled={Boolean(busyAction)}
            >
              {busy('served') ? 'Saving…' : 'Seen — call next'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => onAction('absent', doctor.id)}
              disabled={Boolean(busyAction)}
            >
              {busy('absent') ? 'Saving…' : 'Absent — hold and call next'}
            </Button>
          </>
        ) : (
          <Button
            onClick={() => onAction('call-next', doctor.id)}
            disabled={Boolean(busyAction) || !entry.available_today}
          >
            {busy('call-next') ? 'Calling…' : 'Call next patient'}
          </Button>
        )}

        <Button
          variant="secondary"
          onClick={() => onAction(entry.available_today ? 'mark-away' : 'mark-back', doctor.id)}
          disabled={Boolean(busyAction)}
        >
          {entry.available_today ? 'Doctor not available' : 'Doctor is back'}
        </Button>

        <Button
          variant="ghost"
          onClick={() => onAction('close-day', doctor.id)}
          disabled={Boolean(busyAction)}
        >
          Close clinic
        </Button>
      </div>

      <div className="border-t border-slate-100 px-5 py-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            onAction('counter', doctor.id, walkInName.trim())
            setWalkInName('')
          }}
        >
          <div className="min-w-[180px] flex-1">
            <Field label="Issue a counter token" htmlFor={`walkin-${doctor.id}`}>
              <input
                id={`walkin-${doctor.id}`}
                value={walkInName}
                onChange={(event) => setWalkInName(event.target.value)}
                placeholder="Patient name at the counter"
                className={inputClass}
              />
            </Field>
          </div>
          <Button type="submit" variant="secondary" disabled={Boolean(busyAction)}>
            {busy('counter') ? 'Issuing…' : `Issue token #${entry.last_issued_number + 1}`}
          </Button>
        </form>
        <p className="mt-1.5 text-xs text-slate-500">
          The counter and the app draw from the same sequence, so numbers interleave in the
          order they were actually handed out.
        </p>
      </div>

      {entry.queue.length ? (
        <div className="border-t border-slate-100 px-5 py-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Queue ({entry.queue.length})
          </p>
          <ol className="divide-y divide-slate-100">
            {entry.queue.map((row) => (
              <li key={row.id} className="flex items-center gap-3 py-2">
                <span className="w-10 shrink-0 text-base font-bold text-slate-900">
                  {row.number}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                  {row.patient_name}
                </span>
                <Badge tone={row.channel === 'APP' ? 'brand' : 'slate'}>
                  {row.channel === 'APP' ? 'App' : 'Counter'}
                </Badge>
                {row.checked_in ? <Badge tone="green">Checked in</Badge> : null}
                {row.status === 'HELD' ? <Badge tone="amber">Held</Badge> : null}
                {row.status === 'CALLED' ? <Badge tone="green">Called</Badge> : null}
                {row.times_requeued > 0 ? <Badge tone="amber">Moved to end</Badge> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </Card>
  )
}

export default function ReceptionConsole() {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(Boolean(getToken('reception')))
  const [signedIn, setSignedIn] = useState(Boolean(getToken('reception')))
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busyAction, setBusyAction] = useState(null)
  const [crowd, setCrowd] = useState('')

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
    const allDoctorIds = dashboard.departments.flatMap((d) =>
      d.doctors.map((entry) => entry.doctor.id),
    )
    const available = dashboard.departments.flatMap((d) =>
      d.doctors.filter((entry) => entry.available_today).map((entry) => entry.doctor.id),
    )
    try {
      const response = await api.dailyAvailability(available, [], 'Daily 6 a.m. update')
      setNotice(
        `Daily availability confirmed for ${response.doctors_updated} of ${allDoctorIds.length} doctors.`,
      )
      await load()
    } catch (err) {
      setError(err)
    }
  }

  if (loading) {
    return (
      <div className="py-16">
        <Spinner label="Opening the reception console" />
      </div>
    )
  }

  if (!signedIn) return <Login onSignedIn={load} />
  if (!dashboard) return <ErrorNote error={error} />

  const { hospital } = dashboard
  const totalWaiting = dashboard.departments.reduce(
    (sum, d) => sum + d.doctors.reduce((inner, entry) => inner + entry.people_waiting, 0),
    0,
  )

  return (
    <div className="space-y-5">
      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">{hospital.name}</h2>
            <p className="text-sm text-slate-600">
              {hospital.city} · {dashboard.day} · {totalWaiting} patients waiting across{' '}
              {dashboard.departments.length} departments
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hospital.reception_online ? (
              <Badge tone="green">
                <span className="mq-pulse h-1.5 w-1.5 rounded-full bg-emerald-600" />
                Online — app booking open
              </Badge>
            ) : (
              <Badge tone="amber">Offline — app booking paused</Badge>
            )}
            <Button
              variant={hospital.reception_online ? 'secondary' : 'primary'}
              onClick={togglePresence}
            >
              {hospital.reception_online ? 'Go offline' : 'Go online'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setToken('reception', null)
                setSignedIn(false)
                setDashboard(null)
              }}
            >
              Sign out
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div
            className={`rounded-xl px-4 py-3 text-sm ring-1 ring-inset ${
              dashboard.availability_updated_today
                ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                : 'bg-amber-50 text-amber-900 ring-amber-200'
            }`}
          >
            <p className="font-semibold">
              {dashboard.availability_updated_today
                ? 'Daily availability confirmed for today'
                : 'Daily availability not confirmed yet'}
            </p>
            <p className="mt-0.5 text-xs">
              Hospitals confirm which doctors are in at 6 a.m. each day.
            </p>
            {!dashboard.availability_updated_today ? (
              <Button variant="secondary" onClick={runDailyUpdate} className="mt-2">
                Confirm today's availability
              </Button>
            ) : null}
          </div>

          <form
            onSubmit={submitCrowd}
            className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-inset ring-slate-200"
          >
            <p className="text-sm font-semibold text-slate-800">
              Waiting crowd:{' '}
              {hospital.crowd_count === null || hospital.crowd_count === undefined
                ? 'not reported'
                : `${hospital.crowd_count} people`}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              The reception camera reports a head count only. No video or image is stored.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                value={crowd}
                onChange={(event) => setCrowd(event.target.value)}
                type="number"
                min="0"
                placeholder="Count"
                className={`${inputClass} max-w-28`}
              />
              <Button type="submit" variant="secondary" disabled={crowd === ''}>
                Update
              </Button>
            </div>
          </form>
        </div>
      </Card>

      {notice ? (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          {notice}
        </div>
      ) : null}
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      {dashboard.departments.length === 0 ? (
        <EmptyState title="No departments listed">
          This hospital has not listed any departments yet.
        </EmptyState>
      ) : null}

      {dashboard.departments.map((department) => (
        <section key={department.id} className="space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            {department.name}
            {department.floor ? (
              <span className="ml-2 text-sm font-normal text-slate-500">{department.floor}</span>
            ) : null}
          </h3>
          {department.doctors.map((entry) => (
            <DoctorQueue
              key={entry.doctor.id}
              entry={entry}
              onAction={handleAction}
              busyAction={busyAction}
            />
          ))}
        </section>
      ))}
    </div>
  )
}
