import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { friendlyError, type Row } from './db'
import { session } from './session'

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const reload = useCallback(() => {
    const n = ++seq.current
    setLoading(true)
    fnRef.current()
      .then((d) => { if (n === seq.current) { setData(d); setError(null) } })
      .catch((e) => { if (n === seq.current) { console.error(e); setError(friendlyError(e)) } })
      .finally(() => { if (n === seq.current) setLoading(false) })
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps)
  return { data, error, loading, reload, setData }
}

export function useSession() {
  return useSyncExternalStore((cb) => session.subscribe(cb), () => session.user)
}

export interface Settings extends Row {
  business_name: string
  base_currency: string
  default_tax_rate: string
  payment_terms_days: number
  auto_lock_minutes: number
  fiscal_year_start_month: number
}
export const SettingsCtx = createContext<{ settings: Settings; reload: () => void }>({
  settings: { business_name: '', base_currency: 'USD', default_tax_rate: '0', payment_terms_days: 14, auto_lock_minutes: 15, fiscal_year_start_month: 1 },
  reload: () => {},
})
export const useSettings = () => useContext(SettingsCtx)

/** Persists small UI preferences (column visibility, sidebar state). Never business data. */
export function usePref<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem('mt.pref.' + key); return s ? JSON.parse(s) : initial } catch { return initial }
  })
  useEffect(() => { localStorage.setItem('mt.pref.' + key, JSON.stringify(v)) }, [key, v])
  return [v, setV] as const
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
