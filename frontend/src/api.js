/**
 * One place that talks to the backend.
 *
 * Session tokens live in localStorage, keyed by role, so the patient app, the
 * reception console and the host admin can be open in three tabs at once
 * during a demo without signing each other out.
 */

const BUILT_IN_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const API_BASE_KEY = 'mediqueue.apiBase'

/**
 * Where the backend is. The websites leave this empty and call their own
 * origin (the dev proxy, or a rewrite on the host). The Android app has no
 * origin of its own, so it is built with VITE_API_BASE pointing at the
 * deployed backend; a tester can override it in the app's Account tab.
 */
export function getApiBase() {
  try {
    return localStorage.getItem(API_BASE_KEY) || BUILT_IN_BASE
  } catch {
    return BUILT_IN_BASE
  }
}

export function setApiBase(url) {
  try {
    const clean = String(url || '').trim().replace(/\/+$/, '')
    if (clean && clean !== BUILT_IN_BASE) localStorage.setItem(API_BASE_KEY, clean)
    else localStorage.removeItem(API_BASE_KEY)
  } catch {
    /* not persisted */
  }
}

export const BUILT_IN_API_BASE = BUILT_IN_BASE

const TOKEN_KEYS = {
  patient: 'mediqueue.patient.token',
  reception: 'mediqueue.reception.token',
  host: 'mediqueue.host.token',
}

export function getToken(role) {
  try {
    return localStorage.getItem(TOKEN_KEYS[role]) || null
  } catch {
    return null
  }
}

export function setToken(role, token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEYS[role], token)
    else localStorage.removeItem(TOKEN_KEYS[role])
  } catch {
    /* private browsing: the session just will not persist */
  }
}

export class ApiError extends Error {
  constructor(status, detail) {
    const message =
      typeof detail === 'string'
        ? detail
        : detail?.message || detail?.detail || 'Something went wrong.'
    super(message)
    this.status = status
    this.detail = detail
    // Domain errors carry a stable code the UI switches on.
    this.code = typeof detail === 'object' ? detail?.code : undefined
  }
}

async function request(path, { method = 'GET', body, role, params } = {}) {
  const url = new URL(`${getApiBase()}${path}`, window.location.origin)
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value)
      }
    })
  }

  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = role ? getToken(role) : null
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Cannot reach the MediQueue AI server. Is the backend running?')
  }

  if (response.status === 204) return null

  let payload = null
  const text = await response.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = text
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, payload?.detail ?? payload)
  }
  return payload
}

export const api = {
  meta: () => request('/api/meta'),
  health: () => request('/api/health'),

  // --- triage -------------------------------------------------------------
  triageConfig: () => request('/api/triage/config'),
  // `alternatives` are the recogniser's lower-ranked readings of the same
  // sentence. The backend re-reads them against the symptom tables and keeps
  // whichever one actually matches, so a mis-heard word still finds the right
  // department - and a danger sign in any of them blocks the booking.
  triage: (text, language, alternatives = []) =>
    request('/api/triage', {
      method: 'POST',
      body: { text, language, alternatives },
    }),

  // --- patient ------------------------------------------------------------
  requestOtp: (phone, name) =>
    request('/api/auth/patient/request-otp', { method: 'POST', body: { phone, name } }),
  verifyOtp: (phone, otp, name) =>
    request('/api/auth/patient/verify', { method: 'POST', body: { phone, otp, name } }),
  me: () => request('/api/me', { role: 'patient' }),
  myTokens: () => request('/api/me/tokens', { role: 'patient' }),
  myNotifications: () => request('/api/me/notifications', { role: 'patient' }),
  markNotificationsRead: () =>
    request('/api/me/notifications/read', { method: 'POST', body: {}, role: 'patient' }),

  // --- hospitals ----------------------------------------------------------
  searchHospitals: (params) => request('/api/hospitals/search', { params }),
  departments: () => request('/api/hospitals/departments'),
  hospitalDirectory: (params) => request('/api/hospitals/directory', { params }),
  hospital: (id) => request(`/api/hospitals/${id}`),

  // --- tokens -------------------------------------------------------------
  bookToken: (doctorId, departmentCode) =>
    request('/api/tokens/book', {
      method: 'POST',
      body: { doctor_id: doctorId, department_code: departmentCode },
      role: 'patient',
    }),
  checkIn: (qrCode) =>
    request('/api/tokens/check-in', { method: 'POST', body: { qr_code: qrCode } }),
  cancelToken: (tokenId) =>
    request(`/api/tokens/${tokenId}/cancel`, {
      method: 'POST',
      body: { reason: 'PATIENT_ADVANCE_CANCEL' },
      role: 'patient',
    }),
  tokenQrUrl: (tokenId) => `${getApiBase()}/api/tokens/${tokenId}/qr.svg`,

  // --- reception ----------------------------------------------------------
  receptionHospitals: () => request('/api/auth/reception/hospitals'),
  receptionLogin: (hospitalId, pin) =>
    request('/api/auth/reception/login', {
      method: 'POST',
      body: { hospital_id: hospitalId, pin },
    }),
  receptionDashboard: () => request('/api/reception/dashboard', { role: 'reception' }),
  /** Desk check-in: a scanned code, or a doctor and token number typed in. */
  receptionCheckIn: ({ qrCode, doctorId, number }) =>
    request('/api/reception/check-in', {
      method: 'POST',
      body: qrCode ? { qr_code: qrCode } : { doctor_id: doctorId, number },
      role: 'reception',
    }),
  setPresence: (online) =>
    request('/api/reception/presence', { method: 'POST', body: { online }, role: 'reception' }),
  dailyAvailability: (availableIds, unavailableIds, note) =>
    request('/api/reception/availability/daily', {
      method: 'POST',
      body: {
        available_doctor_ids: availableIds,
        unavailable_doctor_ids: unavailableIds,
        note,
      },
      role: 'reception',
    }),
  setDoctorAvailability: (doctorId, available, note) =>
    request('/api/reception/availability/doctor', {
      method: 'POST',
      body: { doctor_id: doctorId, available, note },
      role: 'reception',
    }),
  issueCounterToken: (doctorId, walkInName, patientPhone) =>
    request('/api/reception/tokens/counter', {
      method: 'POST',
      body: { doctor_id: doctorId, walk_in_name: walkInName, patient_phone: patientPhone },
      role: 'reception',
    }),
  callNext: (doctorId) =>
    request('/api/reception/queue/call-next', {
      method: 'POST',
      body: { doctor_id: doctorId, outcome: 'served' },
      role: 'reception',
    }),
  advanceQueue: (doctorId, outcome) =>
    request('/api/reception/queue/advance', {
      method: 'POST',
      body: { doctor_id: doctorId, outcome },
      role: 'reception',
    }),
  closeDay: (doctorId) =>
    request('/api/reception/queue/close-day', {
      method: 'POST',
      body: { doctor_id: doctorId, outcome: 'served' },
      role: 'reception',
    }),
  updateCrowd: (count) =>
    request('/api/reception/crowd', { method: 'POST', body: { count }, role: 'reception' }),

  // --- host admin ---------------------------------------------------------
  hostLogin: (token) => request('/api/auth/host/login', { method: 'POST', body: { token } }),
  pendingRegistrations: () => request('/api/admin/registrations/pending', { role: 'host' }),
  decideRegistration: (hospitalId, approve, note) =>
    request(`/api/admin/registrations/${hospitalId}/decide`, {
      method: 'POST',
      body: { approve, note },
      role: 'host',
    }),
  adminHospitals: () => request('/api/admin/hospitals', { role: 'host' }),
  adminOverview: () => request('/api/admin/overview', { role: 'host' }),
}
