import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, BUILT_IN_API_BASE, api, getApiBase, getToken, setApiBase, setToken } from '../api.js'
import HospitalsTab from '../apps/patient/HospitalsTab.jsx'
import { INDIC, LANGUAGES } from '../apps/patient/languages.js'
import PatientShell from '../apps/patient/PatientShell.jsx'
import SignInForm from '../apps/patient/SignInForm.jsx'
import Welcome from '../apps/patient/Welcome.jsx'
import { initialLanguage, saveLanguage, t } from '../apps/patient/strings.js'
import { IS_NATIVE, getPosition } from '../native.js'
import { voiceDiagnostics } from '../useNativeSpeech.js'
import EmergencyBlock from '../components/EmergencyBlock.jsx'
import FairUseCard from '../components/FairUseCard.jsx'
import HospitalResults from '../components/HospitalResults.jsx'
import Splash from '../components/Splash.jsx'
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
  SuccessNote,
  formatMinutes,
  inputClass,
} from '../components/ui.jsx'

/** Chennai city centre: the fallback when the phone will not give a location. */
const FALLBACK_LOCATION = { latitude: 13.0827, longitude: 80.2707, label: 'Chennai city centre' }

const DISTANCE_CHOICES = [
  { value: '', label: 'Any distance' },
  { value: '5', label: '5 km' },
  { value: '10', label: '10 km' },
  { value: '20', label: '20 km' },
]

const KIND_CHOICES = [
  { value: '', label: 'All' },
  { value: 'GOVERNMENT', label: 'Government' },
  { value: 'PRIVATE', label: 'Private' },
]

function Steps({ step, language }) {
  const items = [t('stepTell', language), t('stepChoose', language), t('stepToken', language)]
  const indic = INDIC.has(language) ? 'script-indic' : ''
  return (
    <ol className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2.5 shadow-card ring-1 ring-ink-100" aria-label="Progress">
      {items.map((label, index) => {
        const n = index + 1
        const done = n < step
        const current = n === step
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
                current
                  ? 'mq-gradient text-white'
                  : done
                    ? 'bg-mint-100 text-mint-700'
                    : 'bg-ink-100 text-ink-400'
              }`}
              aria-current={current ? 'step' : undefined}
            >
              {done ? '✓' : n}
            </span>
            <span
              className={`truncate text-xs font-bold ${indic} ${
                current ? 'text-ink-900' : 'hidden text-ink-400 sm:inline'
              }`}
            >
              {label}
            </span>
            {n < items.length ? <span className="h-0.5 min-w-3 flex-1 rounded-full bg-ink-100" /> : null}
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
        className="mq-fade absolute inset-0 bg-ink-900/50 backdrop-blur-sm"
      />
      <div
        className="mq-sheet relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[2rem] bg-white px-6 pb-6 pt-3 shadow-lift sm:rounded-[2rem]"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-ink-200" />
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
          <Button type="submit" variant="secondary" size="sm">
            Save and test
          </Button>
          {status ? <span className="text-xs text-ink-500">{status}</span> : null}
        </div>
      </form>
    </Card>
  )
}

/** Android app only: what this phone's speech service can do. */
function VoiceCheck({ language }) {
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const tag = LANGUAGES.find((l) => l.code === language)?.speech_tag || 'en-IN'

  async function run() {
    setBusy(true)
    setReport(null)
    try {
      setReport(await voiceDiagnostics(tag))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold text-ink-900">Voice check</p>
          <p className="text-xs text-ink-500">If the mic does not work, run this and share a screenshot.</p>
        </div>
        <Button size="sm" variant="soft" onClick={run} disabled={busy}>
          {busy ? 'Checking…' : 'Run'}
        </Button>
      </div>
      {report ? (
        <ul className="mt-3 divide-y divide-ink-100 rounded-2xl bg-ink-50 px-3">
          {report.map((row) => (
            <li key={row.label} className="flex items-start gap-2 py-2 text-xs">
              <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${row.ok ? 'bg-mint-500' : 'bg-clay-500'}`} />
              <span className="w-36 shrink-0 font-bold text-ink-700">{row.label}</span>
              <span className="min-w-0 whitespace-pre-line break-words text-ink-600">{row.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  )
}

function Chip({ selected, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition active:scale-95 ${
        selected ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-200 hover:bg-ink-50'
      }`}
    >
      {children}
    </button>
  )
}

export default function PatientApp({ meta }) {
  const [booting, setBooting] = useState(true)
  const [guest, setGuest] = useState(false)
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
  const indic = INDIC.has(language) ? 'script-indic' : ''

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
      setLocationLabel('Your location')
      if (triageResult && !triageResult.blocked) runSearch(departmentOverride, { location: position })
    } catch {
      setLocation(FALLBACK_LOCATION)
      setLocationLabel(FALLBACK_LOCATION.label)
      setError('Location was not shared, so hospitals are ranked from Chennai city centre instead.')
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
      // The reason is shown at the top of the page: take the patient there.
      window.scrollTo({ top: 0, behavior: 'smooth' })
      // A refusal changes the queue state the patient is looking at.
      if (results) runSearch(departmentOverride)
    } finally {
      setBookingDoctorId(null)
    }
  }

  function handleBook(row) {
    // A guest is asked to sign in at the moment it is needed, then the
    // booking they tapped goes through without tapping again.
    if (!patient) {
      setPendingRow(row)
      return Promise.resolve()
    }
    return book(row)
  }

  async function handleSignedIn() {
    const me = await loadMe()
    setGuest(false)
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
    setGuest(false)
    setTab('find')
  }

  // --- launch: splash, then sign-in or the app ------------------------------

  if (booting) return <Splash ready={!loadingMe} onDone={() => setBooting(false)} />

  if (!patient && !guest) {
    return (
      <Welcome
        language={language}
        onLanguage={chooseLanguage}
        onSignedIn={handleSignedIn}
        onBrowse={() => setGuest(true)}
        demoPhones={meta?.demo?.patient_phones}
      />
    )
  }

  // --- render -------------------------------------------------------------

  const unread = notifications.filter((n) => !n.read)
  const hasOpenToken = Boolean(activeToken?.is_open)
  const step = hasOpenToken ? 3 : results || triageResult ? 2 : 1
  const firstName = patient?.name?.split(' ')[0]

  const flash = (
    <>
      <SuccessNote onDismiss={() => setNotice(null)}>{notice}</SuccessNote>
      <ErrorNote error={error} onDismiss={() => setError(null)} />
    </>
  )

  let hero = null
  let content

  if (tab === 'find') {
    hero = (
      <div className="mq-rise">
        <p className={`text-sm font-semibold text-white/70 ${indic}`}>
          {t('hello', language)}, {firstName || t('guest', language)}
        </p>
        <h1 className={`mt-0.5 text-2xl font-extrabold tracking-tight ${indic}`}>
          {t('homeTitle', language)}
        </h1>
      </div>
    )
    content = (
      <div className="space-y-4">
        {hasOpenToken ? (
          <button
            type="button"
            onClick={() => goTo('token')}
            className="mq-rise flex w-full items-center gap-4 rounded-3xl bg-white p-4 text-left shadow-lift ring-1 ring-ink-100 transition hover:ring-brand-200"
          >
            <span className="mq-gradient flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl text-white">
              <span className="text-[9px] font-bold uppercase tracking-wider text-white/70">Token</span>
              <span className="tabular text-xl font-extrabold leading-none">{activeToken.number}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className={`flex items-center gap-1.5 text-xs font-bold text-mint-700 ${indic}`}>
                <span className="mq-pulse h-1.5 w-1.5 rounded-full bg-mint-500" />
                {t('liveToken', language)}
              </span>
              <span className="block truncate text-sm font-extrabold text-ink-900">
                {activeToken.hospital.name}
              </span>
              <span className="block text-xs text-ink-500">
                <span className="tabular font-bold text-ink-800">{activeToken.tokens_ahead}</span>{' '}
                {t('ahead', language)} · ~{formatMinutes(activeToken.estimated_wait_minutes)}
              </span>
            </span>
            <svg className="h-5 w-5 shrink-0 text-ink-300" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M7.2 14.8a.75.75 0 010-1.06L10.94 10 7.2 6.26a.75.75 0 111.06-1.06l4.27 4.27a.75.75 0 010 1.06L8.26 14.8a.75.75 0 01-1.06 0z" clipRule="evenodd" />
            </svg>
          </button>
        ) : null}

        {!triageResult && !results ? (
          <VoiceSearch
            onSubmit={handleTriage}
            busy={triageBusy || searchBusy}
            speechInfo={meta?.speech}
            language={language}
            onLanguageChange={chooseLanguage}
          />
        ) : (
          <Steps step={step} language={language} />
        )}

        {flash}

        {triageBusy ? (
          <Card className="py-10">
            <Spinner label="Understanding what you said" />
          </Card>
        ) : null}

        {triageResult?.blocked ? <EmergencyBlock result={triageResult} onReset={startOver} /> : null}

        {triageResult && !triageResult.blocked ? (
          <Card className="mq-rise overflow-hidden">
            <div className="flex items-start gap-4 px-5 pb-4 pt-5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 21h18M5 21V7l7-4 7 4v14M10 9h4M12 7v4M9 21v-5h6v5" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-400">Go to</p>
                <p
                  lang={triageResult.language}
                  className={`text-2xl font-extrabold leading-tight tracking-tight text-ink-900 ${
                    triageResult.language && triageResult.language !== 'en' ? 'script-indic' : ''
                  }`}
                >
                  {triageResult.department_name_local || triageResult.department_name}
                </p>
                {triageResult.department_name_local &&
                triageResult.department_name_local !== triageResult.department_name ? (
                  <p className="text-sm font-medium text-ink-500">{triageResult.department_name}</p>
                ) : null}
              </div>
              <Badge tone={triageResult.confidence === 'high' ? 'green' : 'slate'} className="shrink-0">
                {triageResult.confidence === 'fallback' ? 'best guess' : triageResult.confidence}
              </Badge>
            </div>

            {triageResult.transcript ? (
              <div className="px-5">
                <p
                  lang={triageResult.language}
                  className="rounded-2xl rounded-tl-md bg-ink-50 px-4 py-2.5 text-sm text-ink-700"
                >
                  “{triageResult.transcript}”
                </p>
              </div>
            ) : null}

            {triageResult.alternatives?.length ? (
              <div className="px-5 pt-4">
                <p className="text-xs font-semibold text-ink-500">Not right? Try:</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {triageResult.alternatives.map((alt) => (
                    <Chip
                      key={alt.department}
                      selected={departmentOverride === alt.department}
                      onClick={() => changeFilter({ department: alt.department })}
                    >
                      {alt.department_name}
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}

            <p lang={triageResult.language} className="px-5 pt-4 text-xs leading-relaxed text-ink-400">
              {triageResult.disclaimer}
            </p>

            <div className="mt-4 flex border-t border-ink-100">
              <button
                type="button"
                onClick={startOver}
                className="flex flex-1 items-center justify-center gap-2 py-3.5 text-sm font-bold text-brand-600 transition hover:bg-brand-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3zm7-3a1 1 0 10-2 0 5 5 0 01-10 0 1 1 0 10-2 0 7 7 0 006 6.93V21a1 1 0 102 0v-3.07A7 7 0 0019 11z" />
                </svg>
                Say it again
              </button>
            </div>
          </Card>
        ) : null}

        {triageResult && !triageResult.blocked ? (
          <div className="space-y-2.5">
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              <button
                type="button"
                onClick={useMyLocation}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-xs font-bold text-white shadow-glow transition active:scale-95"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M10 18s-6-5.3-6-9.8a6 6 0 1112 0C16 12.7 10 18 10 18zm0-7.5a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z" clipRule="evenodd" />
                </svg>
                {locationLabel}
              </button>
              {DISTANCE_CHOICES.map((c) => (
                <Chip key={c.value || 'any'} selected={maxDistance === c.value} onClick={() => changeFilter({ maxDistance: c.value })}>
                  {c.label}
                </Chip>
              ))}
              <span className="w-px shrink-0 bg-ink-200" />
              {KIND_CHOICES.map((c) => (
                <Chip key={c.value || 'all'} selected={kind === c.value} onClick={() => changeFilter({ kind: c.value })}>
                  {c.label}
                </Chip>
              ))}
            </div>
            <label className="sr-only" htmlFor="department">Department</label>
            <select
              id="department"
              value={departmentOverride}
              onChange={(event) => changeFilter({ department: event.target.value })}
              className={`${inputClass} bg-white py-2.5 text-sm font-semibold`}
            >
              <option value="">Any department</option>
              {departments.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div ref={resultsRef} className="scroll-mt-4">
          {searchBusy ? (
            <Card className="py-10">
              <Spinner label="Ranking hospitals by travel and waiting time" />
            </Card>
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
          <div className="grid grid-cols-3 gap-2 pt-1">
            {[
              ['1', 'Speak your problem'],
              ['2', 'We rank nearby hospitals'],
              ['3', 'Get a token & QR'],
            ].map(([n, label]) => (
              <div key={n} className="rounded-2xl bg-white/70 px-3 py-3 text-center ring-1 ring-ink-100">
                <span className="mx-auto flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-600">
                  {n}
                </span>
                <p className="mt-1.5 text-[11px] font-semibold leading-tight text-ink-600">{label}</p>
              </div>
            ))}
            <p className="col-span-3 px-2 pt-2 text-center text-[11px] leading-relaxed text-ink-400">
              MediQueue AI suggests a department. It never diagnoses.
            </p>
          </div>
        ) : null}
      </div>
    )
  } else if (tab === 'hospitals') {
    hero = (
      <div className="mq-rise">
        <h1 className={`text-2xl font-extrabold tracking-tight ${indic}`}>{t('hospitalsTitle', language)}</h1>
        <p className={`mt-1 text-sm text-white/75 ${indic}`}>{t('hospitalsSub', language)}</p>
      </div>
    )
    content = (
      <div className="space-y-4">
        {flash}
        <HospitalsTab
          language={language}
          location={location}
          locationLabel={locationLabel}
          onUseLocation={useMyLocation}
          onBook={handleBook}
          bookingDoctorId={bookingDoctorId}
          canBook={!hasOpenToken}
        />
      </div>
    )
  } else if (tab === 'token') {
    content = (
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h1 className={`text-2xl font-extrabold tracking-tight text-ink-900 ${indic}`}>
            {t('tabToken', language)}
          </h1>
          {hasOpenToken ? (
            <Badge tone="green">
              <span className="mq-pulse h-1.5 w-1.5 rounded-full bg-mint-500" /> Live
            </Badge>
          ) : null}
        </div>

        {flash}

        {unread.length ? (
          <div className="space-y-2">
            {unread.map((note) => (
              <div
                key={note.id}
                className="mq-rise flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-inset ring-amber-200"
              >
                <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M10 2a6 6 0 00-6 6v2.6l-1.3 2.6A1 1 0 003.6 15h12.8a1 1 0 00.9-1.4L16 11V8a6 6 0 00-6-6zM8 16a2 2 0 104 0H8z" />
                </svg>
                <p className="flex-1">{note.message}</p>
              </div>
            ))}
            <button
              type="button"
              onClick={() => api.markNotificationsRead().then(loadNotifications).catch(() => {})}
              className="px-1 text-xs font-bold text-brand-600 hover:underline"
            >
              Mark all as read
            </button>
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
          <EmptyState
            title={<span className={indic}>{t('noToken', language)}</span>}
            icon={
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V7z" />
              </svg>
            }
          >
            <p>Tell us what is troubling you and book in under a minute.</p>
            <span className="mt-5 block">
              <Button onClick={() => goTo('find')}>
                <span className={indic}>{t('tabFind', language)}</span> →
              </Button>
            </span>
          </EmptyState>
        )}

        {patient ? <FairUseCard fairUse={patient.fair_use} rules={meta?.rules} /> : null}
      </div>
    )
  } else {
    hero = patient ? (
      <div className="mq-rise flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-white/15 text-2xl font-extrabold ring-1 ring-white/25">
          {(patient.name || '?').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-xl font-extrabold">{patient.name}</p>
          <p className="truncate text-sm text-white/70">
            +91 {patient.phone}
            {patient.verified ? ' · verified' : ''}
          </p>
        </div>
      </div>
    ) : (
      <div className="mq-rise">
        <p className={`text-2xl font-extrabold ${indic}`}>{t('guest', language)}</p>
        <p className={`text-sm text-white/70 ${indic}`}>{t('signInSub', language)}</p>
      </div>
    )
    content = (
      <div className="space-y-4">
        {flash}

        {!patient ? (
          <Card className="px-5 py-6">
            <h2 className={`mb-4 text-lg font-extrabold text-ink-900 ${indic}`}>{t('signInTitle', language)}</h2>
            <SignInForm language={language} onSignedIn={handleSignedIn} demoPhones={meta?.demo?.patient_phones} />
          </Card>
        ) : null}

        <Card className="px-5 py-4">
          <p className={`text-sm font-extrabold text-ink-900 ${indic}`}>{t('language', language)}</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {LANGUAGES.map((option) => (
              <button
                key={option.code}
                type="button"
                lang={option.code}
                onClick={() => chooseLanguage(option.code)}
                aria-pressed={option.code === language}
                className={`rounded-xl px-2 py-2 text-sm font-bold transition ${
                  option.code === language
                    ? 'bg-brand-600 text-white'
                    : 'bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100 hover:bg-brand-50'
                }`}
              >
                {option.native_name}
              </button>
            ))}
          </div>
        </Card>

        {patient ? <FairUseCard fairUse={patient.fair_use} rules={meta?.rules} /> : null}

        {IS_NATIVE ? <VoiceCheck language={language} /> : null}
        {IS_NATIVE ? <ServerSetting /> : null}

        <Card className="px-5 py-4">
          <p className="text-sm font-extrabold text-ink-900">About this prototype</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            {meta?.simulated_data_notice ||
              'Hospital names and locations are real public facilities; all queue numbers, doctors, patients and crowd counts are simulated.'}
          </p>
          {meta?.speech ? (
            <p className="mt-2 text-xs text-ink-400">
              Speech: <span className="font-mono">{meta.speech.engine}</span>
              {meta.speech.on_device ? ' · on device' : ' · cloud'}
            </p>
          ) : null}
        </Card>

        {patient ? (
          <Button variant="danger-soft" size="lg" onClick={signOut} className="w-full">
            <span className={indic}>{t('signOut', language)}</span>
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <PatientShell
      tab={tab}
      onTab={goTo}
      language={language}
      tokenBadge={hasOpenToken ? `${activeToken.number}` : null}
      alertCount={unread.length}
      hero={hero}
    >
      {content}

      <Sheet open={Boolean(pendingRow)} onClose={() => setPendingRow(null)}>
        <h2 className={`text-xl font-extrabold tracking-tight text-ink-900 ${indic}`}>
          {t('signInToBook', language)}
        </h2>
        {pendingRow ? (
          <p className="mt-1 text-sm text-ink-500">
            Token #{pendingRow.next_token_number} at {pendingRow.hospital.name} is booked the moment
            you verify.
          </p>
        ) : null}
        <div className="mt-5">
          <SignInForm language={language} onSignedIn={handleSignedIn} demoPhones={meta?.demo?.patient_phones} />
        </div>
      </Sheet>
    </PatientShell>
  )
}
