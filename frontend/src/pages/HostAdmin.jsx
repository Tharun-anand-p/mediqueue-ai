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
  inputClass,
} from '../components/ui.jsx'

function Login({ onSignedIn }) {
  const [token, setTokenValue] = useState('demo-host-admin-token')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await api.hostLogin(token.trim())
      setToken('host', response.token)
      onSignedIn()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mx-auto max-w-md px-5 py-6">
      <h2 className="text-lg font-bold text-slate-900">Platform host sign-in</h2>
      <p className="mt-1 text-sm text-slate-600">
        The host approves hospital registrations. Private hospitals are verified before they
        get access.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Field
          label="Host token"
          htmlFor="host-token"
          hint="Set by MEDIQUEUE_ADMIN_TOKEN in .env. The demo default is pre-filled."
        >
          <input
            id="host-token"
            value={token}
            onChange={(event) => setTokenValue(event.target.value)}
            className={`${inputClass} font-mono text-sm`}
            required
          />
        </Field>
        <ErrorNote error={error} onDismiss={() => setError(null)} />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </Card>
  )
}

function Stat({ label, value, tone = 'slate' }) {
  const tones = {
    slate: 'text-slate-900',
    green: 'text-emerald-700',
    amber: 'text-amber-700',
    brand: 'text-brand-100',
  }
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-2xl font-bold ${tones[tone]}`}>{value}</p>
    </div>
  )
}

export default function HostAdmin() {
  const [signedIn, setSignedIn] = useState(Boolean(getToken('host')))
  const [loading, setLoading] = useState(Boolean(getToken('host')))
  const [pending, setPending] = useState([])
  const [overview, setOverview] = useState(null)
  const [hospitals, setHospitals] = useState([])
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [notes, setNotes] = useState({})

  const load = useCallback(async () => {
    if (!getToken('host')) {
      setLoading(false)
      setSignedIn(false)
      return
    }
    try {
      const [pendingResponse, overviewResponse, hospitalsResponse] = await Promise.all([
        api.pendingRegistrations(),
        api.adminOverview(),
        api.adminHospitals(),
      ])
      setPending(pendingResponse.pending)
      setOverview(overviewResponse)
      setHospitals(hospitalsResponse.hospitals)
      setSignedIn(true)
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setToken('host', null)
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

  async function decide(hospital, approve) {
    setBusyId(hospital.id)
    setError(null)
    setNotice(null)
    try {
      const response = await api.decideRegistration(
        hospital.id,
        approve,
        notes[hospital.id] || '',
      )
      setNotice(response.message)
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <div className="py-16">
        <Spinner label="Opening the host console" />
      </div>
    )
  }

  if (!signedIn) return <Login onSignedIn={load} />

  return (
    <div className="space-y-5">
      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Platform host</h2>
            <p className="text-sm text-slate-600">
              Approve hospital registrations and watch the platform{' '}
              {overview ? `· ${overview.day}` : ''}
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setToken('host', null)
              setSignedIn(false)
            }}
          >
            Sign out
          </Button>
        </div>

        {overview ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Stat label="Hospitals approved" value={overview.hospitals_approved} tone="green" />
            <Stat label="Awaiting approval" value={overview.hospitals_pending} tone="amber" />
            <Stat label="Receptions online" value={overview.receptions_online} tone="brand" />
            <Stat label="Doctors listed" value={overview.doctors} />
            <Stat label="Tokens today" value={overview.tokens_today} />
            <Stat label="From the app" value={overview.tokens_today_app} tone="brand" />
            <Stat label="From the counter" value={overview.tokens_today_counter} />
            <Stat label="Suspended patients" value={overview.suspended_patients} tone="amber" />
          </div>
        ) : null}
      </Card>

      {notice ? (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          {notice}
        </div>
      ) : null}
      <ErrorNote error={error} onDismiss={() => setError(null)} />

      <section className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">
          Registrations awaiting a decision ({pending.length})
        </h3>

        {pending.length === 0 ? (
          <EmptyState title="Nothing waiting">
            Every hospital registration has been decided.
          </EmptyState>
        ) : null}

        {pending.map((hospital) => (
          <Card key={hospital.id} className="overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-bold text-slate-900">{hospital.name}</h4>
                  <Badge tone={hospital.kind === 'GOVERNMENT' ? 'green' : 'blue'}>
                    {hospital.kind === 'GOVERNMENT' ? 'Government' : 'Private'}
                  </Badge>
                  {hospital.requires_verification ? (
                    <Badge tone="amber">Verification required first</Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">
                  {hospital.address ? `${hospital.address}, ` : ''}
                  {hospital.city} · {hospital.district}
                </p>
                <p className="text-xs text-slate-500">
                  Applied {hospital.requested_at?.slice(0, 10)} ·{' '}
                  {hospital.latitude.toFixed(4)}, {hospital.longitude.toFixed(4)}
                </p>
              </div>
            </div>

            <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Departments applied for ({hospital.departments?.length ?? 0})
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {hospital.departments?.map((d) => (
                    <span
                      key={d.id}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700"
                    >
                      {d.name}
                      {d.doctors?.length ? ` (${d.doctors.length})` : ''}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Verification checklist
                </p>
                <ul className="mt-2 space-y-1">
                  {hospital.verification_checklist?.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-slate-600">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-5 py-3">
              <Field label="Decision note" htmlFor={`note-${hospital.id}`}>
                <input
                  id={`note-${hospital.id}`}
                  value={notes[hospital.id] || ''}
                  onChange={(event) =>
                    setNotes((current) => ({ ...current, [hospital.id]: event.target.value }))
                  }
                  placeholder={
                    hospital.kind === 'PRIVATE'
                      ? 'e.g. Licence 1234/TN verified, consultants confirmed'
                      : 'e.g. Facility code matches the district record'
                  }
                  className={inputClass}
                />
              </Field>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={() => decide(hospital, true)} disabled={busyId === hospital.id}>
                  {busyId === hospital.id ? 'Saving…' : 'Approve'}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => decide(hospital, false)}
                  disabled={busyId === hospital.id}
                >
                  Reject
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">
          All hospitals ({hospitals.length})
        </h3>
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  {['Hospital', 'Type', 'Status', 'Reception', 'Departments'].map((heading) => (
                    <th
                      key={heading}
                      scope="col"
                      className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hospitals.map((hospital) => (
                  <tr key={hospital.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{hospital.name}</p>
                      <p className="text-xs text-slate-500">{hospital.city}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={hospital.kind === 'GOVERNMENT' ? 'green' : 'blue'}>
                        {hospital.kind === 'GOVERNMENT' ? 'Govt' : 'Private'}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        tone={
                          hospital.registration_status === 'APPROVED'
                            ? 'green'
                            : hospital.registration_status === 'PENDING'
                              ? 'amber'
                              : 'red'
                        }
                      >
                        {hospital.registration_status}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {hospital.reception_online ? 'Online' : 'Offline'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {hospital.departments?.length ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </div>
  )
}
