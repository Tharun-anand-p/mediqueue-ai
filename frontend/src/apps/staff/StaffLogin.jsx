import { Wordmark } from '../../components/Logo.jsx'

const ICONS = {
  scan: <path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M7 12h10" />,
  queue: <path d="M4 6h16M4 12h10M4 18h7M18 14v6m-3-3h6" />,
  doctor: <path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0M12 15v4m-2-2h4" />,
  shield: <path d="M12 3l8 3v6c0 4.4-3.4 8.3-8 9-4.6-.7-8-4.6-8-9V6l8-3zm-3 9l2 2 4-4" />,
  chart: <path d="M4 20V10m6 10V4m6 16v-7m4 7H2" />,
  hospital: <path d="M3 21h18M5 21V7l7-4 7 4v14M10 9h4M12 7v4M9 21v-5h6v5" />,
}

/**
 * Full-screen sign-in for the staff sites: the brand and what the console
 * does on a blue panel, the form on white. On a phone the panel shrinks to a
 * band above the form.
 */
export default function StaffLogin({ role, title, lead, features = [], children }) {
  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[1.05fr_1fr]">
      <section className="mq-hero relative overflow-hidden px-6 pb-14 pt-6 text-white lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-12">
        <span className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-mint-400/20 blur-3xl" aria-hidden="true" />
        <span className="absolute -bottom-28 -left-16 h-80 w-80 rounded-full bg-brand-400/30 blur-3xl" aria-hidden="true" />

        <div className="relative">
          <Wordmark tone="light" suffix={role} size="lg" />
        </div>

        <div className="relative mt-10 max-w-lg lg:mt-0">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight lg:text-[2.75rem]">{title}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-white/75">{lead}</p>
          <ul className="mt-8 hidden gap-3 lg:grid">
            {features.map((feature, index) => (
              <li
                key={feature.title}
                className="mq-rise flex items-start gap-3.5 rounded-2xl bg-white/10 p-4 ring-1 ring-inset ring-white/15 backdrop-blur"
                style={{ animationDelay: `${0.1 + index * 0.08}s` }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {ICONS[feature.icon]}
                  </svg>
                </span>
                <span>
                  <span className="block text-sm font-bold">{feature.title}</span>
                  <span className="block text-xs leading-relaxed text-white/70">{feature.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative mt-10 hidden text-xs text-white/50 lg:block">
          MediQueue AI · prototype for SNAPDRAGON 2026 · demo data
        </p>
      </section>

      <section className="relative -mt-8 rounded-t-[2rem] bg-white px-6 pb-10 pt-8 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:rounded-none lg:px-14">
        <div className="mx-auto w-full max-w-sm">{children}</div>
      </section>
    </div>
  )
}
