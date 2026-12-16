/**
 * Where the other two apps live, so each can point people to the right one.
 *
 * Set at build time; the defaults are the local dev ports.
 */
export const LINKS = {
  patient: import.meta.env.VITE_PATIENT_URL || 'http://localhost:5173',
  reception: import.meta.env.VITE_RECEPTION_URL || 'http://localhost:5174',
  host: import.meta.env.VITE_HOST_URL || 'http://localhost:5175',
}
