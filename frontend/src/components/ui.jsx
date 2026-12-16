/**
 * Small shared pieces, so the three consoles look like one product.
 *
 * Everything here draws from the tokens in index.css: `ink` for text and
 * chrome, `brand` for anything the user can act on, `clay` for anything that
 * stops them. Components elsewhere should reach for these rather than picking
 * their own greys.
 */

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="flex items-center gap-3 text-ink-500" role="status" aria-live="polite">
      <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.37 0 0 5.37 0 12h4z"
        />
      </svg>
      <span className="text-sm">{label}…</span>
    </div>
  )
}

export function Card({ children, className = '' }) {
  return (
    <div className={`rounded-3xl border border-white/10 bg-surface shadow-card ${className}`}>
      {children}
    </div>
  )
}

export function Badge({ children, tone = 'slate', className = '' }) {
  const tones = {
    slate: 'bg-ink-100 text-ink-700 ring-ink-200',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    red: 'bg-clay-50 text-clay-700 ring-clay-200',
    brand: 'bg-white/15 text-white ring-white/25',
    blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}) {
  const variants = {
    primary:
      'bg-white text-brand-800 shadow-card hover:bg-brand-50 active:scale-[0.99] disabled:bg-white/25 disabled:text-white/70 disabled:shadow-none',
    secondary:
      'bg-white/5 text-white ring-1 ring-inset ring-white/40 hover:bg-white/10 hover:ring-white/70 active:scale-[0.99] disabled:text-ink-400 disabled:ring-white/20',
    danger:
      'bg-clay-600 text-white shadow-card hover:bg-clay-700 active:scale-[0.99] disabled:bg-ink-300',
    ghost:
      'bg-transparent text-white underline-offset-4 hover:bg-white/10 active:scale-[0.99] disabled:text-ink-400',
  }
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition duration-150 disabled:cursor-not-allowed disabled:active:scale-100 ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function Field({ label, hint, children, htmlFor }) {
  return (
    <label className="block" htmlFor={htmlFor}>
      <span className="mb-1.5 block text-sm font-medium text-ink-700">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-ink-500">{hint}</span> : null}
    </label>
  )
}

export const inputClass =
  'block w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-base text-night-900 ring-1 ring-inset ring-white/0 shadow-card transition placeholder:text-night-400 focus:ring-2 focus:ring-inset focus:ring-brand-400 disabled:bg-white/70'

export function ErrorNote({ error, onDismiss }) {
  if (!error) return null
  const message = typeof error === 'string' ? error : error.message
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-clay-50 p-3.5 text-sm text-clay-700 ring-1 ring-inset ring-clay-200">
      <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M18 10A8 8 0 11 2 10a8 8 0 0116 0zm-8-4a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 8a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
      <p className="flex-1">{message}</p>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold text-clay-700 hover:bg-clay-100"
        >
          Dismiss
        </button>
      ) : null}
    </div>
  )
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-3xl border border-dashed border-white/30 bg-surface/60 p-8 text-center">
      <p className="text-sm font-semibold text-ink-700">{title}</p>
      {children ? <p className="mt-1 text-sm text-ink-500">{children}</p> : null}
    </div>
  )
}

/** Minutes as "1 h 10 min", because waiting times get long. */
export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined) return '—'
  const value = Math.max(0, Math.round(minutes))
  if (value < 60) return `${value} min`
  const hours = Math.floor(value / 60)
  const rest = value % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}
