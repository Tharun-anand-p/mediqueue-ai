/** The mark: a queue ticket with a medical cross, white on the teal. */
export default function Logo({ className = 'h-10 w-10' }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-card ${className}`}
      aria-hidden="true"
    >
      <svg className="h-[55%] w-[55%]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V7z" />
        <path d="M12 9v4M10 11h4" />
      </svg>
    </span>
  )
}
