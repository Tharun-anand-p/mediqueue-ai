import { useEffect, useState } from 'react'
import Logo from './Logo.jsx'

/**
 * The launch screen: the mark lands, its heartbeat draws, the name follows.
 *
 * It lasts about a second and a half - long enough to register the brand,
 * short enough not to be a wait - and any tap skips it. It also covers the
 * moment the app is fetching the signed-in patient, so they never see a
 * half-loaded screen flash past.
 */
export default function Splash({ subtitle = 'Smart hospital queues', onDone, minMs = 1500, ready = true }) {
  const [elapsed, setElapsed] = useState(false)
  const leaving = elapsed && ready

  useEffect(() => {
    const timer = setTimeout(() => setElapsed(true), minMs)
    return () => clearTimeout(timer)
  }, [minMs])

  // index.html paints the page navy so nothing light (or the Android
  // WebView's own colour) shows before this screen. Once it has gone, the
  // light pages behind it take over.
  useEffect(
    () => () => {
      document.documentElement.style.backgroundColor = ''
    },
    [],
  )

  // Fade out once the minimum time has passed and the app is ready behind it.
  useEffect(() => {
    if (!leaving) return undefined
    const done = setTimeout(() => onDone?.(), 280)
    return () => clearTimeout(done)
  }, [leaving, onDone])

  return (
    <button
      type="button"
      onClick={() => ready && onDone?.()}
      aria-label="MediQueue AI is starting. Tap to continue."
      className={`mq-hero fixed inset-0 z-[60] flex cursor-default flex-col items-center justify-center text-white transition-opacity duration-300 ${
        leaving ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <span className="absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-mint-400/20 blur-3xl" aria-hidden="true" />
      <span className="absolute -right-24 bottom-1/4 h-72 w-72 rounded-full bg-brand-400/30 blur-3xl" aria-hidden="true" />

      <span className="mq-pop relative">
        <span className="absolute inset-0 -m-3 rounded-[2rem] bg-white/10 blur-md" aria-hidden="true" />
        <Logo className="relative h-24 w-24" animated flat />
      </span>
      <span className="mq-rise mt-6 text-3xl font-extrabold tracking-tight" style={{ animationDelay: '0.35s' }}>
        MediQueue<span className="text-mint-300"> AI</span>
      </span>
      <span className="mq-rise mt-1.5 text-sm font-medium text-white/75" style={{ animationDelay: '0.5s' }}>
        {subtitle}
      </span>

      <span
        className="mq-fade absolute bottom-0 left-0 right-0 flex flex-col items-center gap-3 px-6 text-center"
        style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom))', animationDelay: '0.6s' }}
      >
        <span className="relative h-1 w-24 overflow-hidden rounded-full bg-white/20">
          <span className="mq-bar absolute inset-y-0 left-0 w-2/5 rounded-full bg-white" />
        </span>
        <span className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/55">
          Speak · Find · Skip the queue
        </span>
      </span>
    </button>
  )
}
