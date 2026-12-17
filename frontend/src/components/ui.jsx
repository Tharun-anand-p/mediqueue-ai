/**
 * Small shared pieces, so the three apps look like one product.
 *
 * Everything draws from the tokens in index.css: `ink` for text and chrome,
 * `brand` (royal blue) for anything the user can act on, `mint` for good
 * news, `clay` (rose) for anything that stops them.
 */

export function Spinner({ label = 'Loading', className = '' }) {
  return (
    <div
      className={`flex flex-col items-center gap-3 text-ink-500 ${className}`}
      role="status"
      aria-live="polite"
    >
      <span className="relative h-1.5 w-28 overflow-hidden rounded-full bg-brand-100">
        <span className="mq-bar mq-gradient absolute inset-y-0 left-0 w-2/5 rounded-full" />
      </span>
      <span className="text-sm font-medium">{label}…</span>
    </div>
  )
}

export function Card({ children, className = '', as: Tag = 'div', ...props }) {
  return (
    <Tag
      className={`rounded-3xl border border-ink-100 bg-surface shadow-card ${className}`}
      {...props}
    >
      {children}
    </Tag>
  )
}

export function Badge({ children, tone = 'slate', className = '' }) {
  const tones = {
    slate: 'bg-ink-100 text-ink-700',
    green: 'bg-mint-50 text-mint-700',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-clay-50 text-clay-700',
    brand: 'bg-brand-50 text-brand-700',
    blue: 'bg-sky-50 text-sky-700',
    dark: 'bg-white/15 text-white',
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) {
  const variants = {
    primary:
      'mq-gradient text-white shadow-glow hover:brightness-110 disabled:bg-none disabled:bg-ink-200 disabled:text-ink-400 disabled:shadow-none',
    secondary:
      'bg-white text-ink-800 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 hover:ring-ink-300 disabled:text-ink-400',
    soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100 disabled:text-ink-400',
    success:
      'mq-gradient-mint text-white shadow-card hover:brightness-105 disabled:bg-none disabled:bg-ink-200',
    danger:
      'bg-clay-600 text-white shadow-card hover:bg-clay-700 disabled:bg-ink-200 disabled:text-ink-400',
    'danger-soft': 'bg-clay-50 text-clay-700 hover:bg-clay-100',
    ghost: 'bg-transparent text-ink-600 hover:bg-ink-100 hover:text-ink-900 disabled:text-ink-300',
    light: 'bg-white text-brand-700 shadow-card hover:bg-brand-50',
    glass: 'bg-white/15 text-white ring-1 ring-inset ring-white/25 backdrop-blur hover:bg-white/25',
  }
  const sizes = {
    sm: 'rounded-xl px-3 py-2 text-xs',
    md: 'rounded-2xl px-4 py-3 text-sm',
    lg: 'rounded-2xl px-5 py-4 text-base',
  }
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-bold transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function Field({ label, hint, children, htmlFor }) {
  return (
    <label className="block" htmlFor={htmlFor}>
      <span className="mb-1.5 block text-sm font-semibold text-ink-700">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs text-ink-500">{hint}</span> : null}
    </label>
  )
}

export const inputClass =
  'block w-full rounded-2xl border-0 bg-ink-50 px-4 py-3 text-base text-ink-900 ring-1 ring-inset ring-ink-200 transition placeholder:text-ink-400 focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-500 disabled:opacity-60'

function CloseIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path d="M6.3 5.3a1 1 0 00-1.4 1.4L8.6 10l-3.7 3.3a1 1 0 101.4 1.4L10 11.4l3.7 3.3a1 1 0 001.4-1.4L11.4 10l3.7-3.3a1 1 0 00-1.4-1.4L10 8.6 6.3 5.3z" />
    </svg>
  )
}

export function ErrorNote({ error, onDismiss }) {
  if (!error) return null
  const message = typeof error === 'string' ? error : error.message
  return (
    <div className="mq-rise flex items-start gap-3 rounded-2xl bg-clay-50 p-3.5 text-sm text-clay-700 ring-1 ring-inset ring-clay-100">
      <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M18 10A8 8 0 11 2 10a8 8 0 0116 0zm-8-4a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 8a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
      <p className="flex-1 font-medium">{message}</p>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-m-1 shrink-0 rounded-lg p-1 hover:bg-clay-100"
        >
          <CloseIcon />
        </button>
      ) : null}
    </div>
  )
}

export function SuccessNote({ children, onDismiss }) {
  if (!children) return null
  return (
    <div className="mq-rise flex items-start gap-3 rounded-2xl bg-mint-50 p-3.5 text-sm text-mint-700 ring-1 ring-inset ring-mint-100">
      <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.7-9.3a1 1 0 00-1.4-1.4L9 10.6 7.7 9.3a1 1 0 00-1.4 1.4l2 2a1 1 0 001.4 0l4-4z"
          clipRule="evenodd"
        />
      </svg>
      <p className="flex-1 font-medium">{children}</p>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-m-1 shrink-0 rounded-lg p-1 hover:bg-mint-100"
        >
          <CloseIcon />
        </button>
      ) : null}
    </div>
  )
}

export function EmptyState({ title, children, icon }) {
  return (
    <div className="rounded-3xl border border-dashed border-ink-200 bg-white/60 px-6 py-10 text-center">
      {icon ? (
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          {icon}
        </div>
      ) : null}
      <p className="text-base font-bold text-ink-900">{title}</p>
      {children ? <div className="mt-1.5 text-sm text-ink-500">{children}</div> : null}
    </div>
  )
}

/** A label above a group of cards. */
export function SectionTitle({ children, action }) {
  return (
    <div className="flex items-end justify-between gap-3 px-1">
      <h2 className="text-base font-extrabold tracking-tight text-ink-900">{children}</h2>
      {action}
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
