/**
 * Voice input inside the Android app.
 *
 * Android's WebView does not implement the Web Speech API, so the browser
 * hook in useSpeech.js cannot listen there. This uses Android's own
 * SpeechRecognizer through a Capacitor plugin instead, and keeps exactly the
 * same contract: the caller gets the best reading plus the runners-up, and
 * the backend picks the reading that matches the symptom tables.
 *
 * Android ends the utterance itself when the speaker stops, so there is no
 * silence timer here, and it returns its ranked readings in one list.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

// Loaded only inside the Android app, so the websites never download it.
const plugin = () =>
  import('@capacitor-community/speech-recognition').then((m) => m.SpeechRecognition)

const MAX_ALTERNATIVES = 5

export function useNativeSpeech({ language = 'en-IN', onFinalResult } = {}) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState(null)
  const [supported, setSupported] = useState(true)

  const callbackRef = useRef(onFinalResult)
  callbackRef.current = onFinalResult
  const languageRef = useRef(language)
  languageRef.current = language
  const runRef = useRef(0)

  useEffect(() => {
    plugin()
      .then((sr) => sr.available())
      .then(({ available }) => setSupported(available))
      .catch(() => setSupported(false))
  }, [])

  const stop = useCallback(() => {
    runRef.current += 1 // results from the run being stopped are dropped
    plugin().then((sr) => sr.stop()).catch(() => {})
    setListening(false)
  }, [])

  const start = useCallback(async () => {
    setError(null)
    let SpeechRecognition
    try {
      SpeechRecognition = await plugin()
      const permission = await SpeechRecognition.requestPermissions()
      if (permission.speechRecognition !== 'granted') {
        setError('Microphone access was not allowed. You can type your symptom instead.')
        return
      }
    } catch {
      setError('Could not ask for the microphone. You can type your symptom instead.')
      return
    }

    const run = ++runRef.current
    setListening(true)
    try {
      const { matches = [] } = await SpeechRecognition.start({
        language: languageRef.current,
        maxResults: MAX_ALTERNATIVES,
        partialResults: false,
        popup: false,
      })
      if (run !== runRef.current) return
      const readings = [...new Set(matches.map((m) => m.trim()).filter(Boolean))]
      if (readings.length === 0) {
        setError('Nothing was heard. Tap the microphone and speak again.')
        return
      }
      const [best, ...rest] = readings
      callbackRef.current?.(best, languageRef.current, rest)
    } catch (err) {
      if (run !== runRef.current) return
      const text = String(err?.message || err || '')
      setError(
        /no match|no speech|didn't understand/i.test(text)
          ? 'Nothing was heard. Tap the microphone and speak again.'
          : /language/i.test(text)
            ? 'This phone cannot recognise speech in that language yet. Install the language in Google voice typing, or type instead.'
            : 'Could not listen. Try again, or type your symptom.',
      )
    } finally {
      if (run === runRef.current) setListening(false)
    }
  }, [])

  const toggle = useCallback(() => {
    if (listening) stop()
    else start()
  }, [listening, start, stop])

  useEffect(() => () => {
    runRef.current += 1
    plugin().then((sr) => sr.stop()).catch(() => {})
  }, [])

  return {
    supported,
    listening,
    interim: '',
    error,
    start,
    stop,
    toggle,
    clearError: () => setError(null),
  }
}
