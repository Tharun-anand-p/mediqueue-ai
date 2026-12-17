import { useState } from 'react'
import { api, setToken } from '../../api.js'
import { Button, ErrorNote, inputClass } from '../../components/ui.jsx'
import { INDIC } from './languages.js'
import { t } from './strings.js'

/**
 * Phone number, then a one-time code. Used on the welcome screen and in the
 * sheet that rises when a guest taps "Book".
 *
 * The prototype sends no SMS: the backend returns the code and it is filled
 * in for the patient, with a line saying so.
 */
export default function SignInForm({ language, onSignedIn, demoPhones }) {
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [otp, setOtp] = useState('')
  const [stage, setStage] = useState('phone')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [demoOtp, setDemoOtp] = useState(null)
  const indic = INDIC.has(language) ? 'script-indic' : ''

  const digits = phone.replace(/\D/g, '')

  async function requestOtp(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await api.requestOtp(digits, name.trim() || null)
      setDemoOtp(response.demo_otp)
      setOtp(response.demo_otp ?? '')
      setStage('otp')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function verify(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await api.verifyOtp(digits, otp.trim(), name.trim() || null)
      setToken('patient', response.token)
      onSignedIn(response.patient)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (stage === 'otp') {
    return (
      <form onSubmit={verify} className="mq-rise space-y-4">
        <div className="rounded-2xl bg-brand-50 px-4 py-3 text-sm text-brand-800">
          <span className="font-semibold">+91 {digits}</span>
          <button
            type="button"
            onClick={() => setStage('phone')}
            className={`ml-2 font-bold text-brand-600 underline-offset-4 hover:underline ${indic}`}
          >
            {t('changeNumber', language)}
          </button>
        </div>
        <label className="block" htmlFor="otp">
          <span className={`mb-1.5 block text-sm font-semibold text-ink-700 ${indic}`}>
            {t('otpLabel', language)}
          </span>
          <input
            id="otp"
            value={otp}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            className={`${inputClass} text-center text-2xl font-bold tracking-[0.5em]`}
            required
            autoFocus
          />
          {demoOtp ? (
            <span className="mt-1.5 block text-xs text-ink-500">
              Prototype: no SMS is sent, so your code ({demoOtp}) is filled in for you.
            </span>
          ) : null}
        </label>
        <ErrorNote error={error} onDismiss={() => setError(null)} />
        <Button type="submit" size="lg" disabled={busy || !otp} className="w-full">
          <span className={indic}>{busy ? '…' : t('verify', language)}</span>
        </Button>
      </form>
    )
  }

  return (
    <form onSubmit={requestOtp} className="space-y-4">
      <label className="block" htmlFor="phone">
        <span className={`mb-1.5 block text-sm font-semibold text-ink-700 ${indic}`}>
          {t('phoneLabel', language)}
        </span>
        <span className="flex items-stretch overflow-hidden rounded-2xl bg-ink-50 ring-1 ring-inset ring-ink-200 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500">
          <span className="flex items-center gap-1.5 border-r border-ink-200 px-3.5 text-base font-semibold text-ink-700">
            <span aria-hidden="true" className="flex h-3.5 w-5 flex-col overflow-hidden rounded-[2px] ring-1 ring-ink-200">
              <span className="flex-1 bg-[#ff9933]" />
              <span className="flex-1 bg-white" />
              <span className="flex-1 bg-[#138808]" />
            </span>
            +91
          </span>
          <input
            id="phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="98765 00001"
            className="min-w-0 flex-1 border-0 bg-transparent px-3.5 py-3 text-lg font-semibold tracking-wide text-ink-900 outline-none placeholder:font-normal placeholder:text-ink-400"
            required
          />
        </span>
      </label>
      <label className="block" htmlFor="name">
        <span className={`mb-1.5 block text-sm font-semibold text-ink-700 ${indic}`}>
          {t('nameLabel', language)} <span className="font-normal text-ink-400">· first time only</span>
        </span>
        <input
          id="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          placeholder="Meena Rajendran"
          className={inputClass}
        />
      </label>
      <ErrorNote error={error} onDismiss={() => setError(null)} />
      <Button type="submit" size="lg" disabled={busy || digits.length < 10} className="w-full">
        <span className={indic}>{busy ? '…' : t('getOtp', language)}</span>
        <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M3 10a.75.75 0 01.75-.75h10.6l-3.9-3.7a.75.75 0 111-1.1l5.25 5a.75.75 0 010 1.1l-5.25 5a.75.75 0 11-1-1.1l3.9-3.7H3.75A.75.75 0 013 10z" clipRule="evenodd" />
        </svg>
      </Button>

      {demoPhones?.length ? (
        <div className="rounded-2xl border border-dashed border-ink-200 p-3">
          <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">
            Demo accounts · tap to fill
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {demoPhones.map((entry) => (
              <button
                key={entry.phone}
                type="button"
                title={entry.note}
                onClick={() => {
                  setPhone(entry.phone)
                  setName(entry.name)
                }}
                className="rounded-xl bg-ink-50 px-3 py-2 text-left text-xs ring-1 ring-inset ring-ink-100 transition hover:bg-brand-50 hover:ring-brand-200"
              >
                <span className="block font-bold text-ink-800">{entry.name}</span>
                <span className="block font-mono text-ink-500">{entry.phone}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </form>
  )
}
