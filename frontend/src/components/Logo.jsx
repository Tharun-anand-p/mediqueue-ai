/**
 * The MediQueue mark: a queue ticket with a heartbeat running through it, on
 * a blue-to-mint tile. A ticket because the product is a token; a heartbeat
 * because it is a hospital's. The same drawing is used for the app icon,
 * the splash screen and the favicon (public/icons/icon.svg).
 */
export default function Logo({ className = 'h-10 w-10', animated = false, flat = false }) {
  const id = animated ? 'mq-logo-a' : flat ? 'mq-logo-f' : 'mq-logo'
  return (
    <svg
      className={`shrink-0 ${className}`}
      viewBox="0 0 48 48"
      aria-hidden="true"
      style={flat ? undefined : { filter: 'drop-shadow(0 6px 14px rgb(47 79 224 / 0.35))' }}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4364f1" />
          <stop offset="0.62" stopColor="#2f4fe0" />
          <stop offset="1" stopColor="#14a376" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill={`url(#${id})`} />
      <path
        d="M13 13h22a4 4 0 014 4v4a3 3 0 000 6v4a4 4 0 01-4 4H13a4 4 0 01-4-4v-4a3 3 0 000-6v-4a4 4 0 014-4z"
        fill="#ffffff"
      />
      <polyline
        points="13.5,24 18.5,24 21,18.5 25,29.5 27.5,24 34.5,24"
        fill="none"
        stroke="#2f4fe0"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animated ? 'mq-heartbeat' : undefined}
      />
    </svg>
  )
}

/** Mark plus name. `tone="light"` for use on the blue hero or navy bars. */
export function Wordmark({ tone = 'dark', className = '', size = 'md', suffix }) {
  const light = tone === 'light'
  const big = size === 'lg'
  return (
    <span className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <Logo className={big ? 'h-12 w-12' : 'h-9 w-9'} flat={light} />
      <span className="min-w-0 leading-tight">
        <span
          className={`block truncate font-extrabold tracking-tight ${big ? 'text-2xl' : 'text-lg'} ${
            light ? 'text-white' : 'text-ink-900'
          }`}
        >
          MediQueue<span className={light ? 'text-mint-300' : 'text-brand-600'}> AI</span>
        </span>
        {suffix ? (
          <span className={`block truncate text-xs font-medium ${light ? 'text-white/70' : 'text-ink-500'}`}>
            {suffix}
          </span>
        ) : null}
      </span>
    </span>
  )
}
