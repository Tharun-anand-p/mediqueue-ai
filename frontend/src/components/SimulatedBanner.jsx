/**
 * A standing notice that the data is not real.
 *
 * The hospital names and map locations are real public facilities so the
 * ranking can be judged against a real map; every queue number, doctor,
 * patient and crowd count is invented. Saying so plainly, on every screen, is
 * part of being honest about what the prototype is.
 */
export default function SimulatedBanner({ notice }) {
  return (
    <div className="border-b border-amber-200/70 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
      <strong className="font-semibold">Demo data.</strong>{' '}
      {(notice || 'Hospital names and locations are real public facilities; all queue numbers, doctors, patients and crowd counts are simulated.')
        .replace(/^\s*Demo data\.\s*/i, '')}
    </div>
  )
}
