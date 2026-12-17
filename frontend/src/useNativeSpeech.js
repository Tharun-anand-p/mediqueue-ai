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
 * 1. **Google's voice dialog** (`popup: true`): the system "Speak now" sheet.
 *    Every phone with the Google app has it, Indian users know it from Google
 *    search, and it is the path least likely to fail silently. Used first.
 * 2. **In-app** (`popup: false`): Android's SpeechRecognizer inside our own
 *    screen. The fallback when the dialog cannot open.
 *
 * Nothing here may leave the patient facing a dead button:
 *
 * - The mic reacts the instant it is tapped ("Starting the microphone…").
 * - Every call into Android has a time limit. A phone whose speech service
 *   never answers gets a message naming the step that stalled, instead of
 *   silence.
 * - Each failure is reported with Android's own words, so it can be fixed.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_ALTERNATIVES = 5

// Loaded only inside the Android app, so the websites never download it.
const plugin = () =>
  import('@capacitor-community/speech-recognition').then((m) => m.SpeechRecognition)

/** Android's "heard nothing" errors: worth a retry, not a fallback. */
const NOTHING_HEARD = /no match|no speech|speech timeout|didn'?t understand/i

/** Reject if Android has not answered in `ms`, naming the step. */
function withTimeout(promise, ms, step) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timeout:${step}`)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

// Remembered for the session: which way of listening worked on this phone.
let preferInApp = false

function explain(raw) {
  const text = String(raw || '').trim()
  if (/^timeout:/.test(text)) {
    const step = text.slice(8)
    return `The phone's speech service did not respond (${step}). Make sure the Google app is installed and up to date, then try again — or type your symptom.`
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
  if (status.speechRecognition === 'granted') return
  // The system dialog waits for the patient, so give it time.
  const asked = await withTimeout(sr.requestPermissions(), 120000, 'permission request')
  if (asked.speechRecognition !== 'granted') throw new Error('permission denied')
}

async function listen(sr, language, popup) {
  const { matches = [] } = await withTimeout(
    sr.start({ language, maxResults: MAX_ALTERNATIVES, partialResults: false, popup }),
    // The dialog closes itself after a pause; the in-app recogniser should
    // have answered well within this.
    popup ? 90000 : 25000,
    popup ? 'voice dialog' : 'in-app recogniser',
  )
  return [...new Set(matches.map((m) => String(m).trim()).filter(Boolean))]
}

export function useNativeSpeech({ language = 'en-IN', onFinalResult } = {}) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(null)

  const callbackRef = useRef(onFinalResult)
  callbackRef.current = onFinalResult
  const languageRef = useRef(language)
  languageRef.current = language
  const runRef = useRef(0)

  const start = useCallback(async () => {
    const run = ++runRef.current
    setError(null)
    // Feedback first: the button changes before Android has said anything.
    setListening(true)
    setInterim('Starting the microphone…')

    try {
      const sr = await withTimeout(plugin(), 8000, 'loading speech')
      await ensurePermission(sr)
      if (run !== runRef.current) return

      setInterim('')
      let readings
      const order = preferInApp ? [false, true] : [true, false]
      try {
        readings = await listen(sr, languageRef.current, order[0])
      } catch (first) {
        const message = String(first?.message || first || '')
        // Heard nothing, or the patient backed out: do not switch methods.
        if (NOTHING_HEARD.test(message) || message === '0') throw first
        if (run !== runRef.current) return
        readings = await listen(sr, languageRef.current, order[1])
        // Remember what worked on this phone.
        preferInApp = order[1] === false
      }
      if (run !== runRef.current) return

      if (!readings.length) {
        setError(explain('no match'))
        return
      }
      const [best, ...rest] = readings
      callbackRef.current?.(best, languageRef.current, rest)
    } catch (err) {
      if (run !== runRef.current) return
      const message = String(err?.message || err || '')
      // The dialog closed with the back button: not an error.
      if (message === '0') return
      setError(explain(message))
    } finally {
      if (run === runRef.current) {
        setListening(false)
        setInterim('')
      }
    }
  }, [])

  /**
   * Finish listening. Android then delivers what it heard, and `start` above
   * hands it on: tapping the mic a second time submits, it does not discard.
   */
  const stop = useCallback(() => {
    plugin()
      .then((sr) => sr.stop())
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
        .then((sr) => sr.stop())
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
 * screen. Each step has a time limit, so a stalled service shows as such.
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
  const sr = await step('Speech plugin', async () => {
    const p = await withTimeout(plugin(), 8000, 'loading speech')
    return p
  })
  if (!sr) return report
  report[report.length - 1].value = 'loaded'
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
  return report
}
