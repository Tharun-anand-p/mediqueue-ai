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
 * 1. **In-app** (`popup: false`): Android's SpeechRecognizer inside our own
 *    screen. Seamless, but on some phones - usually where the default speech
 *    service is not Google's - it fails with a client or busy error.
 * 2. **Google's voice dialog** (`popup: true`): the system "Speak now" sheet.
 *    Every phone with the Google app has it, and Indian users know it from
 *    Google search.
 *
 * We try (1), and fall back to (2) for anything other than "heard nothing".
 * Once (2) has been needed it is used from then on, for this session.
 *
 * The mic is never silently disabled: if listening is impossible the patient
 * is told why, and the raw Android error is included so it can be reported.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_ALTERNATIVES = 5

// Loaded only inside the Android app, so the websites never download it.
const plugin = () =>
  import('@capacitor-community/speech-recognition').then((m) => m.SpeechRecognition)

/** Android's "heard nothing" errors: worth a retry, not a fallback. */
const NOTHING_HEARD = /no match|no speech|speech timeout|didn'?t understand/i

let preferPopup = false

function explain(raw) {
  const text = String(raw || '').trim()
  if (/permission/i.test(text)) {
    return 'Microphone access is off. Allow it in Settings → Apps → MediQueue → Permissions, or type your symptom.'
  }
  if (/not available|unavailable|not implemented/i.test(text)) {
    return 'This phone has no speech service. Install or enable the Google app, or type your symptom.'
  }
  if (/language/i.test(text)) {
    return 'This phone cannot recognise that language yet. In the Google app go to Settings → Voice → Offline speech recognition and add it, or type instead.'
  }
  if (/network/i.test(text)) {
    return 'Speech recognition needs the internet on this phone. Check the connection, or type your symptom.'
  }
  if (NOTHING_HEARD.test(text)) {
    return 'Nothing was heard. Tap the microphone and speak again, a little closer to the phone.'
  }
  return `Could not listen${text ? ` (${text})` : ''}. Try again, or type your symptom.`
}

export function useNativeSpeech({ language = 'en-IN', onFinalResult } = {}) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState(null)

  const callbackRef = useRef(onFinalResult)
  callbackRef.current = onFinalResult
  const languageRef = useRef(language)
  languageRef.current = language
  const runRef = useRef(0)

  const listenOnce = useCallback(async (sr, popup) => {
    const { matches = [] } = await sr.start({
      language: languageRef.current,
      maxResults: MAX_ALTERNATIVES,
      partialResults: false,
      popup,
    })
    return matches
  }, [])

  const start = useCallback(async () => {
    setError(null)
    const run = ++runRef.current

    let sr
    try {
      sr = await plugin()
    } catch (err) {
      setError(explain(err?.message || 'speech plugin did not load'))
      return
    }

    // Permission first, so the system prompt appears on the first tap.
    try {
      const status = await sr.checkPermissions()
      if (status.speechRecognition !== 'granted') {
        const asked = await sr.requestPermissions()
        if (asked.speechRecognition !== 'granted') {
          setError(explain('permission'))
          return
        }
      }
    } catch (err) {
      setError(explain(err?.message || 'permission'))
      return
    }

    let inAppAvailable = true
    try {
      inAppAvailable = (await sr.available()).available
    } catch {
      inAppAvailable = false
    }

    setListening(true)
    try {
      let matches
      const usePopup = preferPopup || !inAppAvailable
      try {
        matches = await listenOnce(sr, usePopup)
      } catch (first) {
        const message = String(first?.message || first || '')
        if (usePopup || NOTHING_HEARD.test(message)) throw first
        // The in-app recogniser failed on this phone: use Google's dialog.
        preferPopup = true
        matches = await listenOnce(sr, true)
      }
      if (run !== runRef.current) return
      const readings = [...new Set(matches.map((m) => String(m).trim()).filter(Boolean))]
      if (readings.length === 0) {
        setError(explain('no match'))
        return
      }
      const [best, ...rest] = readings
      callbackRef.current?.(best, languageRef.current, rest)
    } catch (err) {
      if (run !== runRef.current) return
      // A popup closed with the back button resolves as code "0": not an error.
      const message = String(err?.message || err || '')
      if (message === '0') return
      setError(explain(message))
    } finally {
      if (run === runRef.current) setListening(false)
    }
  }, [listenOnce])

  /**
   * Finish listening. Android then delivers what it heard, and `start` above
   * hands it on - tapping the mic a second time submits, it does not discard.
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
    interim: '',
    error,
    start,
    stop,
    toggle,
    clearError: () => setError(null),
  }
}
