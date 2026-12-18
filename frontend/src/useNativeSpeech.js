/**
 * Voice input inside the Android app.
 *
 * Android's WebView does not implement the Web Speech API, so the browser
 * hook in useSpeech.js cannot listen there. This uses Android's own speech
 * recogniser through a Capacitor plugin instead, and keeps exactly the same
 * contract: the caller gets the best reading plus the runners-up, and the
 * backend picks the reading that matches the symptom tables.
 *
 * Two ways to listen, because phones differ:
 *
 * 1. **In-app, with live words** (`popup: false, partialResults: true`):
 *    Android's SpeechRecognizer inside our own screen. The patient sees the
 *    words appear as they speak, which is the reassurance a first-time user
 *    needs. We decide when they have finished (a short pause), because in
 *    this mode Android keeps listening until told to stop.
 * 2. **Google's voice dialog** (`popup: true`): the system "Speak now" sheet.
 *    The fallback when the in-app recogniser gives nothing at all.
 *
 * Nothing may end in silence. Every outcome - words, nothing heard, the dialog
 * closing without text, a stalled service - reaches the patient as text or a
 * message. Each step is also written to a small log that the Account screen's
 * "Voice check" shows, so a failure on a phone we do not have can be read off
 * a screenshot.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_ALTERNATIVES = 5
/** No new words for this long: the patient has finished. */
const PAUSE_MS = 2200
/** In-app recogniser has reported nothing at all after this long. */
const NOTHING_MS = 9000
/** After asking Android to stop, wait this long for its final words. */
const FINAL_GRACE_MS = 1200
/** Hard limit on one in-app listen. */
const MAX_LISTEN_MS = 30000

// Loaded only inside the Android app, so the websites never download it.
//
// The plugin object is a Capacitor proxy that answers to ANY property name,
// including "then". A promise that resolves with it therefore treats it as
// another promise and waits for it forever. So it is always handed around
// inside a plain wrapper object, never as a promise's value.
const plugin = () =>
  import('@capacitor-community/speech-recognition').then((m) => ({ sr: m.SpeechRecognition }))

/** Android's "heard nothing" errors: worth a retry, not a fallback. */
const NOTHING_HEARD = /no match|no speech|speech timeout|didn'?t understand|nothing heard/i

// ---------------------------------------------------------------- event log

const LOG = []
function log(event) {
  LOG.push(`${new Date().toTimeString().slice(0, 8)} ${event}`)
  if (LOG.length > 30) LOG.shift()
}
export const voiceLog = () => [...LOG]

// ------------------------------------------------------------------ helpers

function withTimeout(promise, ms, step) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timeout:${step}`)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

const clean = (matches) => [...new Set((matches || []).map((m) => String(m).trim()).filter(Boolean))]

// Remembered for the session: which way of listening worked on this phone.
let preferPopup = false

function explain(raw) {
  const text = String(raw || '').trim()
  if (/^timeout:/.test(text)) {
    return `The phone's speech service did not respond (${text.slice(8)}). Make sure the Google app is installed and up to date, then try again, or type your symptom.`
  }
  if (text === 'dialog closed') {
    return "Google's voice window closed without any words. Tap the mic and start speaking as soon as it opens. If this keeps happening, run Account → Voice check and send a screenshot."
  }
  if (/permission|denied/i.test(text)) {
    return 'Microphone access is off. Allow it in Settings → Apps → MediQueue → Permissions, or type your symptom.'
  }
  if (/not available|unavailable|not implemented|no activity|activitynotfound/i.test(text)) {
    return 'This phone has no speech service. Install or enable the Google app, or type your symptom.'
  }
  if (/language/i.test(text)) {
    return 'This phone cannot recognise that language yet. In the Google app go to Settings → Voice → Offline speech recognition and add it, or type instead.'
  }
  if (/network|server/i.test(text)) {
    return 'Speech recognition needs the internet on this phone. Check the connection, or type your symptom.'
  }
  if (NOTHING_HEARD.test(text)) {
    return 'Nothing was heard. Tap the microphone and speak again, a little closer to the phone.'
  }
  return `Could not listen${text ? ` (${text})` : ''}. Try again, or type your symptom.`
}

async function ensurePermission(sr) {
  const status = await withTimeout(sr.checkPermissions(), 8000, 'permission check')
  log(`permission: ${status.speechRecognition}`)
  if (status.speechRecognition === 'granted') return
  // The system dialog waits for the patient, so give it time.
  const asked = await withTimeout(sr.requestPermissions(), 120000, 'permission request')
  log(`permission asked: ${asked.speechRecognition}`)
  if (asked.speechRecognition !== 'granted') throw new Error('permission denied')
}

/**
 * Listen inside the app, showing words as they arrive. Resolves with the
 * readings, or rejects with "nothing heard" / "in-app silent" / an error.
 * `control.finish` lets a second tap end it early.
 */
export function listenInApp(sr, language, onWords, control) {
  return new Promise((resolve, reject) => {
    let latest = []
    let settled = false
    let stopping = false
    const handles = []
    const timers = new Set()
    let pauseTimer = null

    const later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id)
        fn()
      }, ms)
      timers.add(id)
      return id
    }
    const cleanup = () => {
      settled = true
      timers.forEach(clearTimeout)
      handles.forEach((h) => h.remove?.())
      control.finish = null
    }
    const settle = (why) => {
      if (settled) return
      cleanup()
      log(`in-app done: ${why}, ${latest.length} reading(s)`)
      if (latest.length) resolve(latest)
      else reject(new Error(why))
    }
    // Ask Android to stop, then give it a moment to send its final words.
    const finish = (why) => {
      if (settled || stopping) return
      stopping = true
      sr.stop().catch(() => {})
      later(() => settle(why), FINAL_GRACE_MS)
    }
    control.finish = () => finish('tapped')

    ;(async () => {
      try {
        handles.push(
          await sr.addListener('partialResults', ({ matches }) => {
            const readings = clean(matches)
            if (!readings.length || settled) return
            if (!latest.length) log('in-app: first words')
            latest = readings
            onWords(readings[0])
            if (pauseTimer) {
              clearTimeout(pauseTimer)
              timers.delete(pauseTimer)
            }
            if (!stopping) pauseTimer = later(() => finish('pause'), PAUSE_MS)
          }),
        )
        handles.push(
          await sr.addListener('listeningState', ({ status }) => {
            log(`in-app state: ${status}`)
            // Android decided the speech ended: collect the final words.
            if (status === 'stopped' && !stopping && !settled) {
              stopping = true
              later(() => settle('ended'), FINAL_GRACE_MS)
            }
          }),
        )
        log(`in-app start (${language})`)
        await withTimeout(
          sr.start({ language, maxResults: MAX_ALTERNATIVES, partialResults: true, popup: false }),
          8000,
          'in-app recogniser',
        )
        log('in-app listening')
      } catch (err) {
        log(`in-app failed: ${err?.message || err}`)
        if (!settled) {
          cleanup()
          reject(err)
        }
        return
      }
      // In this mode Android reports its errors nowhere we can see, so watch:
      // nothing at all after a while means it is not working on this phone.
      later(() => {
        if (!latest.length && !stopping) finish('in-app silent')
      }, NOTHING_MS)
      later(() => finish('time limit'), MAX_LISTEN_MS)
    })()
  })
}

/** Google's "Speak now" dialog. */
export async function listenPopup(sr, language) {
  log(`dialog start (${language})`)
  try {
    const { matches } = await withTimeout(
      sr.start({ language, maxResults: MAX_ALTERNATIVES, partialResults: false, popup: true }),
      90000,
      'voice dialog',
    )
    const readings = clean(matches)
    log(`dialog returned ${readings.length} reading(s)`)
    if (!readings.length) throw new Error('no match')
    return readings
  } catch (err) {
    const message = String(err?.message || err || '')
    log(`dialog error: ${message || '(empty)'}`)
    // Result code 0: the dialog closed without giving text back.
    if (message === '0') throw new Error('dialog closed')
    throw err
  }
}

// --------------------------------------------------------------------- hook

export function useNativeSpeech({ language = 'en-IN', onFinalResult } = {}) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(null)

  const callbackRef = useRef(onFinalResult)
  callbackRef.current = onFinalResult
  const languageRef = useRef(language)
  languageRef.current = language
  const runRef = useRef(0)
  const controlRef = useRef({ finish: null })

  const start = useCallback(async () => {
    const run = ++runRef.current
    const current = () => run === runRef.current
    setError(null)
    // Feedback first: the button changes before Android has said anything.
    setListening(true)
    setInterim('Starting the microphone…')

    try {
      const { sr } = await withTimeout(plugin(), 8000, 'loading speech')
      await ensurePermission(sr)
      if (!current()) return

      const lang = languageRef.current
      setInterim('')
      let readings
      if (preferPopup) {
        readings = await listenPopup(sr, lang)
      } else {
        try {
          readings = await listenInApp(sr, lang, (words) => current() && setInterim(words), controlRef.current)
        } catch (first) {
          const message = String(first?.message || first || '')
          if (!current()) return
          // Listening worked but no words came: say so rather than switch.
          if (NOTHING_HEARD.test(message) || message === 'tapped' || message === 'pause') {
            throw new Error('nothing heard')
          }
          // The in-app recogniser does nothing on this phone: use Google's dialog.
          setInterim('')
          readings = await listenPopup(sr, lang)
          preferPopup = true
        }
      }
      if (!current()) return

      const [best, ...rest] = readings
      log(`delivered: "${best.slice(0, 40)}"`)
      callbackRef.current?.(best, lang, rest)
    } catch (err) {
      if (!current()) return
      setError(explain(err?.message || err))
    } finally {
      if (current()) {
        setListening(false)
        setInterim('')
      }
    }
  }, [])

  /**
   * Finish listening. What was heard so far is submitted: tapping the mic a
   * second time sends, it does not discard.
   */
  const stop = useCallback(() => {
    if (controlRef.current.finish) controlRef.current.finish()
    else
      plugin()
        .then(({ sr }) => sr.stop())
        .catch(() => {})
  }, [])

  const toggle = useCallback(() => {
    if (listening) stop()
    else start()
  }, [listening, start, stop])

  useEffect(
    () => () => {
      runRef.current += 1
      plugin()
        .then(({ sr }) => sr.stop())
        .catch(() => {})
    },
    [],
  )

  return {
    // Always offered: if listening turns out to be impossible, the patient is
    // told why when they tap, rather than facing a dead button.
    supported: true,
    listening,
    interim,
    error,
    start,
    stop,
    toggle,
    clearError: () => setError(null),
  }
}

/**
 * A readout of what this phone's speech service can do, for the Account
 * screen, followed by the log of the last attempts to listen.
 */
export async function voiceDiagnostics(language = 'en-IN') {
  const report = []
  const step = async (label, fn) => {
    try {
      const value = await fn()
      report.push({ label, ok: true, value })
      return value
    } catch (err) {
      report.push({ label, ok: false, value: String(err?.message || err) })
      return undefined
    }
  }
  report.push({
    label: 'Native app',
    ok: Boolean(window.Capacitor?.isNativePlatform?.()),
    value: `${window.Capacitor?.getPlatform?.() || 'unknown'}`,
  })
  const loaded = await step('Speech plugin', () => withTimeout(plugin(), 8000, 'loading speech'))
  if (!loaded) return report
  report[report.length - 1].value = 'loaded'
  const { sr } = loaded
  await step('Recogniser available', async () => {
    const { available } = await withTimeout(sr.available(), 8000, 'available')
    if (!available) throw new Error('no recogniser on this phone')
    return 'yes'
  })
  await step('Microphone permission', async () => {
    const s = await withTimeout(sr.checkPermissions(), 8000, 'permission check')
    if (s.speechRecognition !== 'granted') throw new Error(s.speechRecognition)
    return 'granted'
  })
  await step('Languages on this phone', async () => {
    const { languages = [] } = await withTimeout(sr.getSupportedLanguages(), 8000, 'languages')
    const want = ['en-IN', 'ta-IN', 'ml-IN', 'kn-IN', 'te-IN', 'hi-IN']
    if (!languages.length) return 'not reported by this phone (normal on Android 13+)'
    const have = want.filter((tag) => languages.some((l) => String(l).toLowerCase() === tag.toLowerCase()))
    return `${have.length}/6 Indian languages: ${have.join(', ') || 'none'}`
  })
  report.push({ label: 'Testing in', ok: true, value: language })
  report.push({ label: 'Listening mode', ok: true, value: preferPopup ? 'Google voice window' : 'in-app, live words' })
  const recent = voiceLog()
  report.push({
    label: 'Last attempts',
    ok: true,
    value: recent.length ? recent.slice(-12).join('\n') : 'none yet: tap the mic first',
  })
  return report
}
