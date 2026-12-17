/**
 * The browser half of the speech seam.
 *
 * This hook wraps the Web Speech API and hands the backend a finished
 * transcript. It is deliberately the only file in the frontend that knows
 * speech recognition exists; everything else just receives text.
 *
 * When the backend is switched to a cloud or on-device engine
 * (MEDIQUEUE_STT_BACKEND), this hook is replaced by one that records audio and
 * posts it. No page or component changes.
 *
 * ## Getting a usable transcript out of a medical symptom
 *
 * Dictating a symptom is a hard case for a general-purpose recogniser: the
 * vocabulary is unusual, the speaker is often unwell, and in Tamil, Malayalam,
 * Kannada or Telugu they may code-switch into English mid-sentence. Four
 * things here are about accuracy rather than plumbing:
 *
 * 1. **Keep every alternative.** The recogniser returns a ranked list, and for
 *    medical words its top guess is frequently wrong - "fever" comes back as
 *    "favour", "chest pain" as "just pain". All of them are posted to the
 *    backend, which re-reads them against the symptom tables and takes the one
 *    that actually matches. A danger sign in *any* of them blocks the booking.
 * 2. **Do not cut the speaker off.** `continuous` is on and the run is ended
 *    by a silence timer, so someone speaking slowly, or pausing to think, is
 *    not truncated after the first phrase the way the default behaviour does.
 * 3. **Recover from an empty result.** A `no-speech` error on the first try is
 *    usually the patient not having started yet, so it restarts once silently
 *    instead of showing an error.
 * 4. **Accumulate finals.** With `continuous` on, a long sentence arrives as
 *    several final chunks; they are joined rather than each replacing the last.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IS_NATIVE } from './native.js'
import { useNativeSpeech } from './useNativeSpeech.js'

const IS_ANDROID = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)

/** How long to wait after the patient stops talking before submitting. */
const SILENCE_MS = 1600

/** Restarts allowed while waiting for the patient to begin speaking. */
const MAX_RESTARTS = 2

/** How many competing readings to ask for. More costs nothing locally. */
const MAX_ALTERNATIVES = 5

function getRecognitionClass() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

/**
 * Collapse the recogniser's per-chunk alternatives into whole-sentence ones.
 *
 * The API gives alternatives per result chunk. Rank 0 of every chunk joined
 * together is the recogniser's preferred reading of the whole sentence; rank 1
 * of every chunk is the next, and so on. Joining them this way keeps each
 * candidate a sentence the recogniser actually considered.
 */
function buildAlternatives(finalResults) {
  if (finalResults.length === 0) return []
  const depth = Math.min(
    MAX_ALTERNATIVES,
    Math.max(...finalResults.map((result) => result.length)),
  )
  const sentences = []
  for (let rank = 0; rank < depth; rank += 1) {
    const text = finalResults
      .map((result) => (result[Math.min(rank, result.length - 1)] || result[0]).transcript)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (text && !sentences.includes(text)) sentences.push(text)
  }
  return sentences
}

function useWebSpeech({ language = 'en-IN', onFinalResult } = {}) {
  const RecognitionClass = useMemo(getRecognitionClass, [])
  const supported = Boolean(RecognitionClass)

  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(null)

  const recognitionRef = useRef(null)
  const silenceTimerRef = useRef(null)
  const finalResultsRef = useRef([])
  const retriedRef = useRef(false)
  const stoppingRef = useRef(false)
  const restartsRef = useRef(0)

  const callbackRef = useRef(onFinalResult)
  callbackRef.current = onFinalResult

  // Keep the language current without tearing down an active recogniser.
  const languageRef = useRef(language)
  languageRef.current = language

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
  }, [])

  const stop = useCallback(() => {
    clearSilenceTimer()
    stoppingRef.current = true
    const recognition = recognitionRef.current
    if (recognition) {
      try {
        recognition.stop()
      } catch {
        /* already stopped */
      }
    }
    setListening(false)
  }, [clearSilenceTimer])

  /** Hand the collected sentence, and its runners-up, to the caller. */
  const deliver = useCallback(() => {
    const alternatives = buildAlternatives(finalResultsRef.current)
    finalResultsRef.current = []
    if (alternatives.length === 0) return
    const [best, ...rest] = alternatives
    setInterim('')
    callbackRef.current?.(best, languageRef.current, rest)
  }, [])

  const startRecognition = useCallback(() => {
    // A fresh instance per run: reusing one across languages is unreliable.
    const recognition = new RecognitionClass()
    recognition.lang = languageRef.current
    recognition.interimResults = true
    // Chrome on Android mishandles continuous mode (repeated chunks, and a
    // restart loop that beeps). There, let the recogniser end the utterance
    // itself; desktop browsers keep continuous mode and the silence timer.
    recognition.continuous = !IS_ANDROID
    recognition.maxAlternatives = MAX_ALTERNATIVES

    recognition.onresult = (event) => {
      let interimText = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        if (result.isFinal) {
          finalResultsRef.current.push(result)
          retriedRef.current = true // something was heard; no silent retry
        } else {
          interimText += result[0].transcript
        }
      }
      if (interimText) setInterim(interimText)

      // Restart the clock on every bit of speech, final or not, so a pause
      // mid-sentence does not submit half a symptom.
      clearSilenceTimer()
      silenceTimerRef.current = setTimeout(() => {
        stoppingRef.current = true
        try {
          recognition.stop()
        } catch {
          /* already stopped */
        }
      }, SILENCE_MS)
    }

    recognition.onerror = (event) => {
      // An empty first attempt is usually the patient not having started yet.
      if (event.error === 'no-speech' && !retriedRef.current) {
        retriedRef.current = true
        return
      }
      if (event.error === 'aborted') return
      const messages = {
        'not-allowed':
          'Microphone access was blocked. Allow it in the browser, or type your symptom instead.',
        'service-not-allowed':
          'Microphone access was blocked. Allow it in the browser, or type your symptom instead.',
        'no-speech': 'Nothing was heard. Tap the microphone and speak again.',
        'audio-capture': 'No microphone was found on this device.',
        network:
          'Voice search needs a network connection in this browser. You can type your symptom instead.',
      }
      setError(messages[event.error] || `Could not listen: ${event.error}`)
      clearSilenceTimer()
      setListening(false)
    }

    recognition.onend = () => {
      clearSilenceTimer()
      // The recogniser also ends itself on a long silence. If the patient has
      // not asked to stop and nothing was captured, go round again.
      if (
        !stoppingRef.current &&
        finalResultsRef.current.length === 0 &&
        restartsRef.current < MAX_RESTARTS
      ) {
        restartsRef.current += 1
        try {
          recognition.start()
          return
        } catch {
          /* fall through and finish */
        }
      }
      setListening(false)
      setInterim('')
      deliver()
    }

    recognitionRef.current = recognition
    recognition.start()
  }, [RecognitionClass, clearSilenceTimer, deliver])

  const start = useCallback(() => {
    if (!RecognitionClass) {
      setError(
        'This browser cannot listen. Chrome or Edge support voice search; you can also type your symptom.',
      )
      return
    }

    setError(null)
    setInterim('')
    finalResultsRef.current = []
    retriedRef.current = false
    stoppingRef.current = false
    restartsRef.current = 0

    try {
      startRecognition()
      setListening(true)
    } catch {
      setError('Could not start listening. Try again.')
      setListening(false)
    }
  }, [RecognitionClass, startRecognition])

  const toggle = useCallback(() => {
    if (listening) stop()
    else start()
  }, [listening, start, stop])

  useEffect(
    () => () => {
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
      const recognition = recognitionRef.current
      if (recognition) {
        stoppingRef.current = true
        try {
          recognition.abort()
        } catch {
          /* nothing to abort */
        }
      }
    },
    [],
  )

  return {
    supported,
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
 * The one hook components use. In the Android app it is Android's own
 * recogniser; in a browser it is the Web Speech API. IS_NATIVE never changes
 * while the app runs, so the same hook is always called.
 */
export const useSpeech = IS_NATIVE ? useNativeSpeech : useWebSpeech
