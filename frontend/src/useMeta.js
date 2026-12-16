import { useEffect, useState } from 'react'
import { api } from './api.js'

/** The server's public facts: demo notice, rules, speech engine, demo logins. */
export function useMeta() {
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    api.meta().then(setMeta).catch(setError)
  }, [])
  return { meta, error }
}
