import { useCallback, useEffect, useState } from 'react'
import { ApiError, api, getToken, setToken } from '../api.js'
import StaffLogin from '../apps/staff/StaffLogin.jsx'
import StaffShell from '../apps/staff/StaffShell.jsx'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Field,
  Spinner,
  SuccessNote,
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
    <div>
      <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Host sign-in</h2>
      <p className="mt-1 text-sm text-ink-500">
        The host approves hospital registrations. Private hospitals are verified before they
        get access.
      </p>
      <form onSubmit={submit} className="mt-7 space-y-5">
        <Field
          label="Host token"
          htmlFor="host-token"
          hint="Set by MEDIQUEUE_ADMIN_TOKEN. The demo default is filled in."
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
        <Button type="submit" size="lg" disabled={busy} className="w-full">
          {busy ? 'Signing in…' : 'Open the host console'}
        </Button>
      </form>
    </div>
  )
}

function Stat({ label, value, tone = 'slate' }) {
  const tones = {
    slate: 'text-ink-900',
    green: 'text-mint-600',
    amber: 'text-amber-600',
    brand: 'text-brand-600',
  }
  return (
    <div className="rounded-3xl bg-white px-4 py-4 shadow-card ring-1 ring-ink-100">
      <p className={`tabular text-3xl font-extrabold leading-none ${tones[tone]}`}>{value}</p>
      <p className="mt-1.5 text-xs font-semibold text-ink-500">{label}</p>
    </div>
  )
}

export default function HostAdmin({ meta, metaError }) {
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
      <div className="flex min-h-dvh items-center justify-center bg-canvas">
        <Spinner label="Opening the host console" />
      </div>
    )
  }

  if (!signedIn) {
    return (
      <StaffLogin
        role="Platform host"
        title="Approve hospitals. Watch the whole network."
        lead="Hospitals join MediQueue only after the host checks them. Government facilities are matched to the district record; private ones are verified first."
        features={[
          { icon: 'shield', title: 'Verified hospitals only', text: 'Every registration waits here for an approve or reject decision with a note.' },
          { icon: 'chart', title: 'Network at a glance', text: 'Tokens today, app versus counter, desks online, suspended patients.' },
          { icon: 'hospital', title: 'Every hospital listed', text: 'Status, reception presence and departments in one table.' },
        ]}
      >
        <Login onSignedIn={load} />
      </StaffLogin>
    )
  }

  const actions = (
    <Button
      size="sm"
      variant="glass"
      onClick={() => {
        setToken('host', null)
        setSignedIn(false)
      }}
    >
      Sign out
    </Button>
  )

  return (
    <StaffShell role="Platform host" subtitle="Hospital network" meta={meta} metaError={metaError} actions={actions}>
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-ink-500">{overview ? overview.day : ''}</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink-900">Network overview</h1>
      </div>
      <div>
        {overview ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
      </div>

      <SuccessNote onDismiss={() => setNotice(null)}>{notice}</SuccessNote>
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
    </StaffShell>
  )
}
