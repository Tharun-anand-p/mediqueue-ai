import { useCallback, useEffect, useRef, useState } from 'react'
import { getApiBase } from '../api.js'

/** Show the notice only if the server has not answered within this. */
const SLOW_MS = 2500
/** Give up and offer a retry after this long. */
const GIVE_UP_MS = 150000

/**
 * The demo runs on free hosting, whose API sleeps when nobody has used it for
 * a while and takes up to a minute to wake. Without this, the first person to
 * open the app in a quiet hour meets a page that seems to do nothing.
 *
 * On opening, every app pings the API. If it is slow to answer, a small notice
 * says the server is waking and the app will be ready shortly; it disappears
 * the moment the API answers. A healthy, awake server shows nothing at all.
 */
export default function ServerWaking() {
  const [state, setState] = useState('checking') // checking | waking | ready | down
  const runRef = useRef(0)

  const check = useCallback(() => {
    const run = ++runRef.current
    const started = Date.now()
    setState('checking')
    const slow = setTimeout(() => {
      if (run === runRef.current) setState((s) => (s === 'checking' ? 'waking' : s))
    }, SLOW_MS)

    async function ping() {
      const abort = new AbortController()
      const limit = setTimeout(() => abort.abort(), 75000)
      try {
        const response = await fetch(`${getApiBase()}/api/health`, { signal: abort.signal, cache: 'no-store' })
        if (!response.ok) throw new Error(String(response.status))
        if (run === runRef.current) {
          clearTimeout(slow)
          setState('ready')
        }
      } catch {
        if (run !== runRef.current) return
        if (Date.now() - started > GIVE_UP_MS) {
          clearTimeout(slow)
          setState('down')
        } else {
          setTimeout(ping, 4000)
        }
      } finally {
        clearTimeout(limit)
      }
    }
    ping()
  }, [])

  useEffect(() => {
    check()
    return () => {
      runRef.current += 1
    }
  }, [check])

  if (state !== 'waking' && state !== 'down') return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex justify-center px-3"
      style={{ paddingTop: 'calc(env(safe-area-inset-top) + 0.6rem)' }}
    >
      <div className="mq-rise pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink-900/95 px-4 py-3 text-white shadow-lift ring-1 ring-white/10 backdrop-blur">
        {state === 'waking' ? (
          <>
            <span className="relative flex h-3 w-3 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-mint-400" />
            </span>
            <p className="text-sm leading-snug">
              <span className="font-bold">Waking the server…</span>
              <span className="text-white/70"> The free demo host sleeps when idle. Ready in under a minute.</span>
            </p>
          </>
        ) : (
          <>
            <span className="h-3 w-3 shrink-0 rounded-full bg-clay-400" />
            <p className="flex-1 text-sm leading-snug">
              <span className="font-bold">Can't reach the server.</span>
              <span className="text-white/70"> Check the internet connection.</span>
            </p>
            <button
              type="button"
              onClick={check}
              className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-extrabold text-ink-900"
            >
              Retry
            </button>
          </>
        )}
      </div>
    </div>
  )
}
