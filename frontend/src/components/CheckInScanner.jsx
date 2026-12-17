import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { Button, formatMinutes, inputClass } from './ui.jsx'

/**
 * Checking patients in at the reception desk.
 *
 * Three ways in, because desks differ:
 *
 * 1. **Camera** - the desk PC's webcam or a phone/tablet camera reads the QR
 *    code on the patient's screen. Decoding runs in the browser (qr-scanner,
 *    in a web worker); no image leaves the machine.
 * 2. **USB scanner** - a handheld barcode scanner acts as a keyboard: it
 *    "types" the code and presses Enter. The console also listens for this
 *    when the panel is closed, so the desk can scan without clicking first.
 * 3. **Token number** - when a cracked or dim phone screen will not scan, the
 *    patient says their token number and doctor.
 *
 * Every check-in goes to POST /api/reception/check-in, which refuses a code
 * from another hospital or another day, and replies with who has arrived and
 * where to send them. A tone and a colour confirm it without looking up.
 */

const MODES = [
  { id: 'camera', label: 'Camera', icon: <path d="M3 8a2 2 0 012-2h2l1.5-2h7L17 6h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8zm9 9a4 4 0 100-8 4 4 0 000 8z" /> },
  { id: 'scanner', label: 'USB scanner', icon: <path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M7 12h10" /> },
  { id: 'number', label: 'Token number', icon: <path d="M5 9h14M5 15h14M10 3L8 21M16 3l-2 18" /> },
]

/** Short tones, so the desk hears the result without looking at the screen. */
function beep(kind) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = beep.ctx || (beep.ctx = new Ctx())
    const notes = kind === 'ok' ? [880, 1320] : kind === 'warn' ? [660] : [220, 180]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = kind === 'error' ? 'square' : 'sine'
      osc.frequency.value = freq
      const start = ctx.currentTime + i * 0.13
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.13)
    })
    navigator.vibrate?.(kind === 'ok' ? 60 : [80, 60, 80])
  } catch {
    /* sound is a nicety */
  }
}

const ERROR_HINTS = {
  WRONG_HOSPITAL: 'Ask the patient to go to the hospital on their token.',
  TOKEN_NOT_TODAY: 'Old token. Issue a fresh counter token if they need to be seen today.',
  TOKEN_CLOSED: 'This token was cancelled or missed. Issue a counter token instead.',
  TOKEN_NOT_FOUND: 'Not a MediQueue code. Ask for the token number instead.',
  ALREADY_SEEN: 'The doctor has already seen this token.',
}

function Svg({ children, className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

function Result({ result }) {
  if (!result) {
    return (
      <div className="flex h-full min-h-64 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-ink-200 px-6 py-10 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
          <Svg className="h-8 w-8">
            <path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M8 8h3v3H8zM13 13h3v3h-3zM13 8h3M8 16h3" />
          </Svg>
        </span>
        <p className="mt-4 text-base font-extrabold text-ink-900">Ready to scan</p>
        <p className="mt-1 max-w-xs text-sm text-ink-500">
          Hold the patient's phone up to the camera, or scan it with the handheld scanner. The
          result shows here.
        </p>
      </div>
    )
  }

  if (result.kind === 'error') {
    return (
      <div className="mq-shake overflow-hidden rounded-3xl bg-white shadow-lift ring-2 ring-clay-200">
        <div className="flex items-center gap-3 bg-clay-600 px-5 py-4 text-white">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20">
            <Svg className="h-6 w-6"><path d="M6 6l12 12M18 6L6 18" /></Svg>
          </span>
          <div>
            <p className="text-lg font-extrabold">Not checked in</p>
            <p className="text-sm text-white/80">{result.code?.replaceAll('_', ' ').toLowerCase() || 'error'}</p>
          </div>
        </div>
        <div className="space-y-2 px-5 py-4">
          <p className="text-base font-bold text-ink-900">{result.message}</p>
          {ERROR_HINTS[result.code] ? <p className="text-sm text-ink-500">{ERROR_HINTS[result.code]}</p> : null}
        </div>
      </div>
    )
  }

  const { data } = result
  const token = data.token
  const warn = result.kind === 'warn'
  return (
    <div className={`mq-rise overflow-hidden rounded-3xl bg-white shadow-lift ring-2 ${warn ? 'ring-amber-200' : 'ring-mint-200'}`}>
      <div className={`relative flex items-center gap-3 overflow-hidden px-5 py-4 text-white ${warn ? 'bg-amber-500' : 'mq-gradient-mint'}`}>
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20">
          <Svg className="h-6 w-6">{warn ? <path d="M12 8v5m0 3h.01" /> : <path d="M5 12l5 5 9-10" />}</Svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-extrabold">{warn ? 'Already checked in' : data.was_held ? 'Back in the queue' : 'Checked in'}</p>
          <p className="truncate text-sm text-white/85">{data.message}</p>
        </div>
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-5 px-5 py-5">
        <div className="mq-hero flex h-24 w-24 flex-col items-center justify-center rounded-3xl text-white">
          <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">Token</span>
          <span className="tabular text-4xl font-extrabold leading-none">{token.number}</span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-xl font-extrabold text-ink-900">{data.patient_name}</p>
          <p className="truncate text-sm font-semibold text-ink-600">
            Dr {token.doctor.name} · {token.department.name}
          </p>
          <p className="text-sm text-ink-500">
            {token.department.floor ? `${token.department.floor} · ` : ''}
            {token.channel === 'APP' ? 'Booked on the app' : 'Counter token'}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-3 divide-x divide-ink-100 border-t border-ink-100 text-center">
        <div className="px-2 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Ahead</p>
          <p className="tabular text-lg font-extrabold text-ink-900">{token.tokens_ahead}</p>
        </div>
        <div className="px-2 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Wait</p>
          <p className="text-lg font-extrabold text-ink-900">{formatMinutes(token.estimated_wait_minutes)}</p>
        </div>
        <div className="px-2 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Serving</p>
          <p className="tabular text-lg font-extrabold text-ink-900">{token.current_token_number || '—'}</p>
        </div>
      </div>
    </div>
  )
}

export default function CheckInScanner({ open, onClose, doctors = [], onCheckedIn, initialCode }) {
  const [mode, setMode] = useState('camera')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState([])
  const [cameraError, setCameraError] = useState(null)
  const [cameras, setCameras] = useState([])
  const [cameraId, setCameraId] = useState('')
  const [wedge, setWedge] = useState('')
  const [doctorId, setDoctorId] = useState('')
  const [number, setNumber] = useState('')

  const videoRef = useRef(null)
  const scannerRef = useRef(null)
  const lockRef = useRef(false)
  const lastRef = useRef({ code: '', at: 0 })
  const wedgeRef = useRef(null)
  // Held in a ref so a parent re-render never restarts the camera.
  const onCheckedInRef = useRef(onCheckedIn)
  onCheckedInRef.current = onCheckedIn

  const submit = useCallback(
    async (payload) => {
      if (lockRef.current) return
      lockRef.current = true
      setBusy(true)
      try {
        const response = await api.receptionCheckIn(payload)
        const kind = response.already_checked_in ? 'warn' : 'ok'
        setResult({ kind, data: response })
        beep(kind)
        setHistory((h) =>
          [{ at: new Date(), kind, number: response.token.number, name: response.patient_name, doctor: response.token.doctor.name }, ...h].slice(0, 8),
        )
        onCheckedInRef.current?.(response)
      } catch (err) {
        setResult({ kind: 'error', message: err.message, code: err.code })
        beep('error')
        setHistory((h) => [{ at: new Date(), kind: 'error', number: payload.number ?? '—', name: err.message }, ...h].slice(0, 8))
      } finally {
        setBusy(false)
        // A short pause so the same code held in front of the camera is not
        // read again and again.
        setTimeout(() => {
          lockRef.current = false
        }, 1800)
      }
    },
    [],
  )

  const handleCode = useCallback(
    (raw) => {
      const code = String(raw || '').trim()
      if (!code) return
      const now = Date.now()
      if (code === lastRef.current.code && now - lastRef.current.at < 5000) return
      lastRef.current = { code, at: now }
      submit({ qrCode: code })
    },
    [submit],
  )

  // Each opening starts clean; the method last used and the session list stay.
  useEffect(() => {
    if (open) setResult(null)
  }, [open])

  // A code captured by the console's keyboard listener while this was closed.
  useEffect(() => {
    if (open && initialCode) {
      setMode('scanner')
      handleCode(initialCode.value)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCode])

  // Esc closes.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Camera: start when the camera tab is showing, stop the moment it is not.
  useEffect(() => {
    if (!open || mode !== 'camera') return undefined
    let cancelled = false
    let scanner = null
    setCameraError(null)
    ;(async () => {
      const { default: QrScanner } = await import('qr-scanner')
      if (cancelled) return
      if (!(await QrScanner.hasCamera())) {
        setCameraError('No camera found on this computer. Use a USB scanner or type the token number.')
        return
      }
      scanner = new QrScanner(videoRef.current, (decoded) => handleCode(decoded.data), {
        returnDetailedScanResult: true,
        preferredCamera: cameraId || 'environment',
        maxScansPerSecond: 8,
        highlightScanRegion: false,
        highlightCodeOutline: false,
      })
      scannerRef.current = scanner
      await scanner.start()
      if (cancelled) return
      const list = await QrScanner.listCameras(true)
      if (!cancelled) setCameras(list)
    })().catch((err) => {
      if (cancelled) return
      const text = String(err?.name || '') + ' ' + String(err?.message || err || '')
      setCameraError(
        /denied|permission|notallowed/i.test(text)
          ? 'Camera access was blocked. Allow the camera in the browser’s address bar, or use the USB scanner.'
          : /not ?found|no camera|notreadable|in use/i.test(text)
            ? 'No camera is available on this computer (or another app is using it). Use the USB scanner or type the token number.'
            : `The camera could not start (${String(err?.message || err).replace(/\.$/, '')}). Use the USB scanner or type the token number.`,
      )
    })
    return () => {
      cancelled = true
      scanner?.stop()
      scanner?.destroy()
      scannerRef.current = null
    }
  }, [open, mode, cameraId, handleCode])

  // USB scanner: keep the hidden field focused so every scan lands in it.
  useEffect(() => {
    if (open && mode === 'scanner') wedgeRef.current?.focus()
  }, [open, mode, result])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Check in a patient">
      <button type="button" aria-label="Close" onClick={onClose} className="mq-fade absolute inset-0 bg-ink-900/60 backdrop-blur-sm" />

      <div className="mq-rise relative flex max-h-dvh w-full max-w-5xl flex-col overflow-hidden bg-canvas shadow-lift sm:max-h-[92dvh] sm:rounded-[2rem]">
        <header className="flex items-center justify-between gap-3 bg-deep px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="mq-gradient flex h-10 w-10 items-center justify-center rounded-2xl">
              <Svg><path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M7 12h10" /></Svg>
            </span>
            <div>
              <p className="text-base font-extrabold">Check in a patient</p>
              <p className="text-xs text-white/60">Scan the QR code on their token</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl px-3 py-2 text-sm font-bold text-white/80 ring-1 ring-inset ring-white/20 hover:bg-white/10">
            Done <span className="ml-1 hidden text-white/40 sm:inline">Esc</span>
          </button>
        </header>

        <div className="grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-[1.15fr_1fr]">
          {/* ---- input side --------------------------------------------- */}
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-card ring-1 ring-ink-100" role="tablist">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-xs font-bold transition sm:text-sm ${
                    mode === m.id ? 'bg-ink-900 text-white' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-900'
                  }`}
                >
                  <Svg className="h-4 w-4">{m.icon}</Svg>
                  {m.label}
                </button>
              ))}
            </div>

            {mode === 'camera' ? (
              <div className="space-y-3">
                <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-ink-900">
                  <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
                  {!cameraError ? (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="relative h-[62%] aspect-square">
                        {['left-0 top-0 border-l-4 border-t-4 rounded-tl-2xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-2xl', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-2xl', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-2xl'].map((c) => (
                          <span key={c} className={`absolute h-10 w-10 border-white ${c}`} />
                        ))}
                        <span className="mq-scan absolute left-3 right-3 h-0.5 rounded-full bg-mint-300 shadow-[0_0_16px_4px_rgb(103_214_173/0.7)]" />
                      </div>
                    </div>
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                      <Svg className="h-10 w-10 text-white/50"><path d="M3 3l18 18M10.6 5H15l1.5 2H19a2 2 0 012 2v8.4M17 20H5a2 2 0 01-2-2V9a2 2 0 012-2h1" /></Svg>
                      <p className="max-w-xs text-sm font-semibold text-white/85">{cameraError}</p>
                    </div>
                  )}
                  {busy ? (
                    <div className="absolute inset-x-0 bottom-0 bg-ink-900/70 py-2 text-center text-xs font-bold text-white">Checking…</div>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
                  <span>Decoded in this browser. No image is stored or sent.</span>
                  {cameras.length > 1 ? (
                    <select
                      value={cameraId}
                      onChange={(event) => setCameraId(event.target.value)}
                      className="rounded-xl border-0 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 ring-1 ring-inset ring-ink-200"
                      aria-label="Camera"
                    >
                      <option value="">Default camera</option>
                      {cameras.map((c) => (
                        <option key={c.id} value={c.id}>{c.label || c.id}</option>
                      ))}
                    </select>
                  ) : null}
                </div>
              </div>
            ) : null}

            {mode === 'scanner' ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  if (wedge.trim()) handleCode(wedge)
                  setWedge('')
                }}
                className="space-y-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-100"
              >
                <div className="flex items-center gap-4">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-mint-600">
                    <span className="mq-ripple absolute inset-0 rounded-2xl bg-mint-200/60" />
                    <Svg className="relative h-7 w-7"><path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M7 12h10" /></Svg>
                  </span>
                  <div>
                    <p className="text-base font-extrabold text-ink-900">Scanner ready</p>
                    <p className="text-sm text-ink-500">Point the handheld scanner at the patient’s QR code. It types the code and presses Enter for you.</p>
                  </div>
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-ink-400">Scanned code</span>
                  <input
                    ref={wedgeRef}
                    value={wedge}
                    onChange={(event) => setWedge(event.target.value)}
                    onBlur={() => setTimeout(() => mode === 'scanner' && open && wedgeRef.current?.focus(), 150)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="MQ-…"
                    className={`${inputClass} font-mono`}
                  />
                </label>
                <Button type="submit" variant="secondary" className="w-full" disabled={!wedge.trim() || busy}>
                  Check in this code
                </Button>
                <p className="text-xs text-ink-400">
                  Tip: the scanner also works with this window closed — just scan while the console is open.
                </p>
              </form>
            ) : null}

            {mode === 'number' ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  submit({ doctorId: Number(doctorId), number: Number(number) })
                }}
                className="space-y-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-100"
              >
                <p className="text-sm text-ink-500">
                  When the screen will not scan: ask for the doctor’s name and the token number
                  shown on their ticket.
                </p>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-ink-700">Doctor</span>
                  <select value={doctorId} onChange={(event) => setDoctorId(event.target.value)} className={inputClass} required>
                    <option value="">Choose the doctor…</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        Dr {d.name} — {d.department}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-ink-700">Token number</span>
                  <input
                    value={number}
                    onChange={(event) => setNumber(event.target.value.replace(/\D/g, ''))}
                    inputMode="numeric"
                    placeholder="e.g. 20"
                    className={`${inputClass} text-center text-3xl font-extrabold tracking-widest`}
                    required
                  />
                </label>
                <Button type="submit" size="lg" className="w-full" disabled={busy || !doctorId || !number}>
                  {busy ? 'Checking…' : 'Check in'}
                </Button>
              </form>
            ) : null}
          </div>

          {/* ---- result side -------------------------------------------- */}
          <div className="space-y-4" aria-live="assertive">
            <Result result={result} />

            {history.length ? (
              <div className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100">
                <p className="px-1 text-xs font-bold uppercase tracking-wider text-ink-400">This session</p>
                <ul className="mt-2 divide-y divide-ink-100">
                  {history.map((h, i) => (
                    <li key={i} className="flex items-center gap-3 px-1 py-2">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          h.kind === 'ok' ? 'bg-mint-500' : h.kind === 'warn' ? 'bg-amber-400' : 'bg-clay-500'
                        }`}
                      />
                      <span className="tabular w-10 shrink-0 text-sm font-extrabold text-ink-900">#{h.number}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-600">{h.name}</span>
                      <span className="tabular shrink-0 text-xs text-ink-400">
                        {h.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
