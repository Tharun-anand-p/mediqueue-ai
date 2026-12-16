import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, BUILT_IN_API_BASE, api, getApiBase, getToken, setApiBase, setToken } from '../api.js'
import PatientShell from '../apps/patient/PatientShell.jsx'
import { initialLanguage, saveLanguage, t } from '../apps/patient/strings.js'
import { IS_NATIVE, getPosition } from '../native.js'
import EmergencyBlock from '../components/EmergencyBlock.jsx'
import FairUseCard from '../components/FairUseCard.jsx'
import HospitalResults from '../components/HospitalResults.jsx'
import TokenCard from '../components/TokenCard.jsx'
import VoiceSearch from '../components/VoiceSearch.jsx'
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

/** Chennai city centre: the fallback when the browser will not give a location. */
const FALLBACK_LOCATION = { latitude: 13.0827, longitude: 80.2707, label: 'Chennai (city centre)' }

const DISTANCE_CHOICES = [
  { value: '', label: 'Any distance' },
  { value: '5', label: 'Within 5 km' },
  { value: '10', label: 'Within 10 km' },
  { value: '20', label: 'Within 20 km' },
]

const KIND_CHOICES = [
  { value: '', label: 'All hospitals' },
  { value: 'GOVERNMENT', label: 'Government' },
  { value: 'PRIVATE', label: 'Private' },
]

function SignIn({ onSignedIn, demoPhones, title = 'Sign in to book a token' }) {
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [otp, setOtp] = useState('')
  const [stage, setStage] = useState('phone')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [demoOtp, setDemoOtp] = useState(null)

  async function requestOtp(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await api.requestOtp(phone.trim(), name.trim() || null)
      setDemoOtp(response.demo_otp)
      setOtp(response.demo_otp ?? '')
      setStage('otp')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function verify(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await api.verifyOtp(phone.trim(), otp.trim(), name.trim() || null)
      setToken('patient', response.token)
      onSignedIn(response.patient)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">
        A verified phone number lets you hold one active token. Searching needs no sign-in.
      </p>

      {stage === 'phone' ? (
        <form onSubmit={requestOtp} className="mt-5 space-y-4">
          <Field label="Phone number" htmlFor="phone">
            <input
              id="phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              inputMode="tel"
              autoComplete="tel"
              placeholder="9876500001"
              className={inputClass}
              required
              minLength={10}
            />
          </Field>
          <Field label="Your name" htmlFor="name" hint="Only needed the first time.">
            <input
              id="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              placeholder="Meena Rajendran"
              className={inputClass}
            />
          </Field>
          <ErrorNote error={error} onDismiss={() => setError(null)} />
          <Button type="submit" disabled={busy || phone.trim().length < 10} className="w-full">
            {busy ? 'Sending…' : 'Send verification code'}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-5 space-y-4">
          <Field
            label="Verification code"
            htmlFor="otp"
            hint={
              demoOtp
                ? `Prototype only: no SMS is sent, so the code is ${demoOtp}.`
                : undefined
            }
          >
            <input
              id="otp"
              value={otp}
              onChange={(event) => setOtp(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              className={`${inputClass} tracking-[0.3em]`}
              required
            />
          </Field>
          <ErrorNote error={error} onDismiss={() => setError(null)} />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Verifying…' : 'Verify and continue'}
          </Button>
          <Button variant="ghost" onClick={() => setStage('phone')} className="w-full">
            Use a different number
          </Button>
        </form>
      )}

      {demoPhones?.length ? (
        <div className="mt-6 rounded-xl bg-slate-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Demo accounts
          </p>
          <ul className="mt-2 space-y-1.5">
            {demoPhones.map((entry) => (
              <li key={entry.phone}>
                <button
                  type="button"
                  onClick={() => {
                    setPhone(entry.phone)
                    setName(entry.name)
                    setStage('phone')
                  }}
                  className="text-left text-sm text-brand-100 hover:underline"
                >
                  <span className="font-mono">{entry.phone}</span> — {entry.name}
                  <span className="block text-xs text-slate-500">{entry.note}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function Steps({ step, language }) {
  const items = [t('stepTell', language), t('stepChoose', language), t('stepToken', language)]
  return (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {items.map((label, index) => {
        const n = index + 1
        const done = n < step
        const current = n === step
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                current
                  ? 'bg-white text-brand-800'
                  : done
                    ? 'bg-white/30 text-white'
                    : 'text-ink-400 ring-1 ring-inset ring-white/25'
              }`}
              aria-current={current ? 'step' : undefined}
            >
              {done ? '✓' : n}
            </span>
            <span
              className={`truncate text-xs font-semibold ${
                current ? 'text-white' : 'hidden text-ink-400 sm:inline'
              }`}
            >
              {label}
            </span>
            {n < items.length ? <span className="h-px min-w-3 flex-1 bg-white/20" /> : null}
          </li>
        )
      })}
    </ol>
  )
}

/** A panel that rises from the bottom of the screen, the way phone apps ask. */
function Sheet({ open, onClose, children }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-deep/70 backdrop-blur-sm"
      />
      <div
        className="mq-rise relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-surface px-5 pb-6 pt-3 shadow-lift sm:rounded-3xl"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/30 sm:hidden" />
        {children}
      </div>
    </div>
  )
}

/** Android app only: which backend to talk to. */
function ServerSetting() {
  const [value, setValue] = useState(getApiBase)
  const [status, setStatus] = useState(null)

  async function save(event) {
    event.preventDefault()
    setApiBase(value)
    setStatus('Checking…')
    try {
      await api.health()
      setStatus('Connected.')
    } catch {
      setStatus('Cannot reach that server.')
    }
  }

  return (
    <Card className="px-5 py-4">
      <form onSubmit={save} className="space-y-3">
        <Field
          label="Server address"
          htmlFor="server"
          hint={`Built in: ${BUILT_IN_API_BASE || 'none'}. Must start with https://`}
        >
          <input
            id="server"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            className={inputClass}
            placeholder="https://mediqueue-api.onrender.com"
          />
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary">Save and test</Button>
          {status ? <span className="text-xs text-slate-500">{status}</span> : null}
        </div>
      </form>
    </Card>
  )
}

export default function PatientApp({ meta }) {
  const [tab, setTab] = useState('find')
  const [language, setLanguage] = useState(initialLanguage)

  const [patient, setPatient] = useState(null)
  const [activeToken, setActiveToken] = useState(null)
  const [loadingMe, setLoadingMe] = useState(Boolean(getToken('patient')))

  const [triageResult, setTriageResult] = useState(null)
  const [triageBusy, setTriageBusy] = useState(false)

  const [results, setResults] = useState(null)
  const [searchBusy, setSearchBusy] = useState(false)
  const [rankedBy, setRankedBy] = useState('')

  const [location, setLocation] = useState(FALLBACK_LOCATION)
  const [locationLabel, setLocationLabel] = useState(FALLBACK_LOCATION.label)
  const [maxDistance, setMaxDistance] = useState('')
  const [kind, setKind] = useState('')
  const [departmentOverride, setDepartmentOverride] = useState('')
  const [departments, setDepartments] = useState([])

  const [bookingDoctorId, setBookingDoctorId] = useState(null)
  const [pendingRow, setPendingRow] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [notifications, setNotifications] = useState([])

  const resultsRef = useRef(null)

  function chooseLanguage(code) {
    setLanguage(code)
    saveLanguage(code)
  }

  function goTo(next) {
    setTab(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // --- session ------------------------------------------------------------

  const loadMe = useCallback(async () => {
    if (!getToken('patient')) {
      setLoadingMe(false)
      return null
    }
    try {
      const response = await api.me()
      setPatient(response.patient)
      setActiveToken(response.active_token)
      return response
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken('patient', null)
        setPatient(null)
        setActiveToken(null)
      } else {
        setError(err)
      }
      return null
    } finally {
      setLoadingMe(false)
    }
  }, [])

  const loadNotifications = useCallback(() => {
    api
      .myNotifications()
      .then((r) => setNotifications(r.notifications))
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadMe()
  }, [loadMe])

  useEffect(() => {
    api.departments().then((r) => setDepartments(r.departments)).catch(() => {})
  }, [])

  // Keep a live token fresh while the patient has one.
  useEffect(() => {
    if (!activeToken?.is_open) return undefined
    const timer = setInterval(() => {
      loadMe()
      loadNotifications()
    }, 10000)
    return () => clearInterval(timer)
  }, [activeToken?.is_open, loadMe, loadNotifications])

  useEffect(() => {
    if (patient) loadNotifications()
  }, [patient, loadNotifications])

  // --- location -----------------------------------------------------------

  async function useMyLocation() {
    setLocationLabel('Finding you…')
    try {
      const position = await getPosition()
      setLocation(position)
      setLocationLabel('Your current location')
      if (triageResult && !triageResult.blocked) runSearch(departmentOverride, { location: position })
    } catch {
      setLocation(FALLBACK_LOCATION)
      setLocationLabel(FALLBACK_LOCATION.label)
      setError('Location was not shared, so results are ranked from Chennai city centre instead.')
    }
  }

  // --- search -------------------------------------------------------------

  const runSearch = useCallback(
    async (departmentCode, overrides = {}) => {
      setSearchBusy(true)
      setError(null)
      try {
        const response = await api.searchHospitals({
          latitude: (overrides.location ?? location).latitude,
          longitude: (overrides.location ?? location).longitude,
          department: departmentCode || undefined,
          max_distance_km: overrides.maxDistance ?? maxDistance,
          kind: overrides.kind ?? kind,
          limit: 5,
        })
        setResults(response.results)
        setRankedBy(response.ranked_by)
        requestAnimationFrame(() => {
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      } catch (err) {
        setError(err)
      } finally {
        setSearchBusy(false)
      }
    },
    [kind, location.latitude, location.longitude, maxDistance],
  )

  async function handleTriage(text, speechTag, alternatives = []) {
    setTriageBusy(true)
    setError(null)
    setNotice(null)
    setResults(null)
    try {
      const result = await api.triage(text, speechTag, alternatives)
      setTriageResult(result)
      setDepartmentOverride(result.department ?? '')
      if (!result.blocked) await runSearch(result.department)
    } catch (err) {
      setError(err)
    } finally {
      setTriageBusy(false)
    }
  }

  function changeFilter(next) {
    if (next.maxDistance !== undefined) setMaxDistance(next.maxDistance)
    if (next.kind !== undefined) setKind(next.kind)
    if (next.department !== undefined) setDepartmentOverride(next.department)
    const department = next.department !== undefined ? next.department : departmentOverride
    runSearch(department, next)
  }

  function startOver() {
    setTriageResult(null)
    setResults(null)
    setNotice(null)
    setError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // --- booking ------------------------------------------------------------

  async function book(row) {
    setBookingDoctorId(row.doctor.id)
    setError(null)
    try {
      const response = await api.bookToken(row.doctor.id, row.department.code)
      setActiveToken(response.token)
      setNotice(response.message)
      setResults(null)
      setTriageResult(null)
      await loadMe()
      goTo('token')
    } catch (err) {
      setError(err)
      // A refusal changes the queue state the patient is looking at.
      runSearch(departmentOverride)
    } finally {
      setBookingDoctorId(null)
    }
  }

  function handleBook(row) {
    // Sign-in is asked for at the moment it is needed, not up front: searching
    // a hospital should never be gated behind a phone number.
    if (!patient) {
      setPendingRow(row)
      return
    }
    book(row)
  }

  async function handleSignedIn() {
    const me = await loadMe()
    const row = pendingRow
    setPendingRow(null)
    if (row && me?.patient) {
      if (me.active_token?.is_open) {
        setNotice('You already hold a token. One active token per patient keeps queues fair.')
        goTo('token')
      } else {
        book(row)
      }
    }
  }

  async function handleCancel() {
    if (!activeToken) return
    setCancelling(true)
    setError(null)
    try {
      const response = await api.cancelToken(activeToken.id)
      setNotice(response.message)
      setActiveToken(null)
      await loadMe()
    } catch (err) {
      setError(err)
    } finally {
      setCancelling(false)
    }
  }

  function signOut() {
    setToken('patient', null)
    setPatient(null)
    setActiveToken(null)
    setNotifications([])
  }

  // --- render -------------------------------------------------------------

  const unread = notifications.filter((n) => !n.read)
  const hasOpenToken = Boolean(activeToken?.is_open)
  const step = hasOpenToken ? 3 : results || triageResult ? 2 : 1

  const flash = (
    <>
      {notice ? (
        <div className="mq-rise rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          {notice}
        </div>
      ) : null}
      <ErrorNote error={error} onDismiss={() => setError(null)} />
    </>
  )

  let content
  if (loadingMe) {
    content = (
      <div className="py-16">
        <Spinner label="Opening your account" />
      </div>
    )
  } else if (tab === 'find') {
    content = (
      <div className="space-y-5">
        <Steps step={step} language={language} />

        {hasOpenToken ? (
          <button
            type="button"
            onClick={() => goTo('token')}
            className="flex w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3.5 text-left text-brand-800 shadow-card transition hover:bg-brand-50"
          >
            <span>
              <span className="block text-xs font-semibold uppercase tracking-wider text-brand-600">
                {t('tabToken', language)}
              </span>
              <span className="block text-base font-bold">
                #{activeToken.number} · {activeToken.hospital.name}
              </span>
            </span>
            <span className="tabular shrink-0 text-sm font-semibold">
              {activeToken.tokens_ahead} ahead →
            </span>
          </button>
        ) : null}

        {flash}

        {!triageResult && !results ? (
          <VoiceSearch
            onSubmit={handleTriage}
            busy={triageBusy || searchBusy}
            speechInfo={meta?.speech}
            language={language}
            onLanguageChange={chooseLanguage}
          />
        ) : null}

        {triageBusy ? (
          <div className="py-6">
            <Spinner label="Understanding what you said" />
          </div>
        ) : null}

        {triageResult?.blocked ? (
          <EmergencyBlock result={triageResult} onReset={startOver} />
        ) : null}

        {triageResult && !triageResult.blocked ? (
          <Card className="mq-rise px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Suggested department
                </p>
                <p
                  lang={triageResult.language}
                  className={`mt-0.5 text-2xl font-bold text-white ${
                    triageResult.language && triageResult.language !== 'en' ? 'script-indic' : ''
                  }`}
                >
                  {triageResult.department_name_local || triageResult.department_name}
                </p>
                {triageResult.department_name_local &&
                triageResult.department_name_local !== triageResult.department_name ? (
                  <p className="text-sm text-slate-500">{triageResult.department_name}</p>
                ) : null}
              </div>
              <Badge tone={triageResult.confidence === 'high' ? 'green' : 'slate'}>
                {triageResult.confidence === 'fallback'
                  ? 'best guess'
                  : `${triageResult.confidence} confidence`}
              </Badge>
            </div>

            {triageResult.transcript ? (
              <p
                lang={triageResult.language}
                className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700"
              >
                “{triageResult.transcript}”
              </p>
            ) : null}

            {triageResult.alternatives?.length ? (
              <div className="mt-3">
                <p className="text-xs text-slate-500">Not right? Try:</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {triageResult.alternatives.map((alt) => (
                    <button
                      key={alt.department}
                      type="button"
                      onClick={() => changeFilter({ department: alt.department })}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
                        departmentOverride === alt.department
                          ? 'bg-white text-brand-800 ring-white'
                          : 'text-white ring-white/30 hover:bg-white/10'
                      }`}
                    >
                      {alt.department_name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <p lang={triageResult.language} className="mt-3 text-xs leading-relaxed text-slate-500">
              {triageResult.disclaimer}
            </p>

            <div className="mt-3 flex justify-end">
              <Button variant="ghost" onClick={startOver}>
                ← Say it again
              </Button>
            </div>
          </Card>
        ) : null}

        {triageResult && !triageResult.blocked ? (
          <details className="group rounded-3xl border border-white/10 bg-surface shadow-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-semibold text-white">
              <span>
                Filters
                <span className="ml-2 font-normal text-slate-500">
                  {[
                    departments.find((d) => d.code === departmentOverride)?.name || 'Any department',
                    DISTANCE_CHOICES.find((c) => c.value === maxDistance)?.label,
                    KIND_CHOICES.find((c) => c.value === kind)?.label,
                  ].join(' · ')}
                </span>
              </span>
              <span className="transition group-open:rotate-180" aria-hidden="true">⌄</span>
            </summary>
            <div className="space-y-3 border-t border-white/10 px-5 py-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Department" htmlFor="department">
                  <select
                    id="department"
                    value={departmentOverride}
                    onChange={(event) => changeFilter({ department: event.target.value })}
                    className={inputClass}
                  >
                    <option value="">Any department</option>
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Distance" htmlFor="distance">
                  <select
                    id="distance"
                    value={maxDistance}
                    onChange={(event) => changeFilter({ maxDistance: event.target.value })}
                    className={inputClass}
                  >
                    {DISTANCE_CHOICES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Type" htmlFor="kind">
                  <select
                    id="kind"
                    value={kind}
                    onChange={(event) => changeFilter({ kind: event.target.value })}
                    className={inputClass}
                  >
                    {KIND_CHOICES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={useMyLocation}>
                  Use my location
                </Button>
                <span className="text-xs text-slate-500">From: {locationLabel}</span>
              </div>
            </div>
          </details>
        ) : null}

        <div ref={resultsRef} className="scroll-mt-24">
          {searchBusy ? (
            <div className="py-10">
              <Spinner label="Ranking hospitals by travel and waiting time" />
            </div>
          ) : null}

          {results && !searchBusy ? (
            <HospitalResults
              results={results}
              onBook={handleBook}
              bookingDoctorId={bookingDoctorId}
              canBook={!hasOpenToken}
              rankedBy={rankedBy}
            />
          ) : null}
        </div>

        {!triageResult && !results ? (
          <p className="px-1 text-center text-xs leading-relaxed text-ink-400">
            You get a department, then the five nearest hospitals with a doctor in today, ranked by
            travel plus waiting time. MediQueue AI never diagnoses.
          </p>
        ) : null}
      </div>
    )
  } else if (tab === 'token') {
    content = (
      <div className="space-y-5">
        {flash}

        {unread.length ? (
          <div className="space-y-2">
            {unread.map((note) => (
              <div
                key={note.id}
                className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200"
              >
                <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M10 2a6 6 0 00-6 6v2.6l-1.3 2.6A1 1 0 003.6 15h12.8a1 1 0 00.9-1.4L16 11V8a6 6 0 00-6-6zM8 16a2 2 0 104 0H8z" />
                </svg>
                <p className="flex-1">{note.message}</p>
              </div>
            ))}
            <Button
              variant="ghost"
              onClick={() =>
                api.markNotificationsRead().then(loadNotifications).catch(() => {})
              }
            >
              Mark as read
            </Button>
          </div>
        ) : null}

        {activeToken ? (
          <TokenCard
            token={activeToken}
            onCancel={activeToken.is_open ? handleCancel : undefined}
            cancelling={cancelling}
            onRefresh={loadMe}
          />
        ) : (
          <EmptyState title={t('noToken', language)}>
            <span className="mt-4 block">
              <Button onClick={() => goTo('find')}>{t('tabFind', language)} →</Button>
            </span>
          </EmptyState>
        )}

        {patient ? <FairUseCard fairUse={patient.fair_use} rules={meta?.rules} /> : null}
      </div>
    )
  } else {
    content = (
      <div className="space-y-5">
        {flash}
        {patient ? (
          <>
            <Card className="flex items-center justify-between gap-3 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-lg font-bold text-brand-800">
                  {(patient.name || '?').slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-white">{patient.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {patient.phone} · {patient.verified ? 'verified' : 'not verified'}
                  </p>
                </div>
              </div>
              <Button variant="secondary" onClick={signOut}>
                Sign out
              </Button>
            </Card>
            <FairUseCard fairUse={patient.fair_use} rules={meta?.rules} />
          </>
        ) : (
          <Card className="px-5 py-6">
            <SignIn onSignedIn={handleSignedIn} demoPhones={meta?.demo?.patient_phones} title="Sign in" />
          </Card>
        )}

        {IS_NATIVE ? <ServerSetting /> : null}

        <Card className="px-5 py-4">
          <p className="text-sm font-semibold text-white">About this prototype</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {meta?.simulated_data_notice ||
              'Hospital names and locations are real public facilities; all queue numbers, doctors, patients and crowd counts are simulated.'}
          </p>
          {meta?.speech ? (
            <p className="mt-2 text-xs text-slate-500">
              Speech: <span className="font-mono">{meta.speech.engine}</span>
              {meta.speech.on_device ? ' · on device' : ' · cloud'}
            </p>
          ) : null}
        </Card>
      </div>
    )
  }

  return (
    <PatientShell
      tab={tab}
      onTab={goTo}
      language={language}
      tokenBadge={hasOpenToken ? `#${activeToken.number}` : null}
      alertCount={unread.length}
    >
      {content}

      <Sheet open={Boolean(pendingRow)} onClose={() => setPendingRow(null)}>
        <SignIn
          onSignedIn={handleSignedIn}
          demoPhones={meta?.demo?.patient_phones}
          title={t('signInToBook', language)}
        />
      </Sheet>
    </PatientShell>
  )
}
