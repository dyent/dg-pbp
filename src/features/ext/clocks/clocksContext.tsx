import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { listClocks } from './clockApi'
import type { Clock } from './clockModel'
import { useClockChanges } from './useClockChanges'

export interface ClocksValue {
  clocks: Clock[]
  loading: boolean
  error: Error | null
  /** Starts loading (and live updates) the first time a clock is needed. */
  need: () => void
  reload: () => void
  /** Shows a change straight away, before the database confirms it. */
  patch: (id: string, changes: Partial<Clock>) => void
}

const ClocksContext = createContext<ClocksValue | null>(null)

/** The campaign's clocks the viewer can see, or null outside a campaign. */
export function useClocks(): ClocksValue | null {
  return useContext(ClocksContext)
}

/**
 * Holds a campaign's clocks for the Clocks panel and the clocks posted in the
 * chat. Nothing loads until something asks for clocks (`need`), so campaigns
 * that don't use them make no extra requests.
 */
export function ClocksProvider({ channelId, children }: { channelId: string; children: ReactNode }) {
  const [wanted, setWanted] = useState(false)
  const [clocks, setClocks] = useState<Clock[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const need = useCallback(() => setWanted(true), [])
  const reload = useCallback(() => setReloadToken(t => t + 1), [])
  const patch = useCallback((id: string, changes: Partial<Clock>) => {
    setClocks(list => list.map(c => (c.id === id ? { ...c, ...changes } : c)))
  }, [])

  useEffect(() => {
    if (!wanted) return
    let mounted = true
    listClocks(channelId)
      .then(list => {
        if (!mounted) return
        setClocks(list)
        setError(null)
      })
      .catch(err => {
        if (!mounted) return
        console.error('Failed to load clocks:', err)
        setError(err instanceof Error ? err : new Error(String(err)))
      })
      .finally(() => mounted && setLoaded(true))
    return () => {
      mounted = false
    }
  }, [wanted, channelId, reloadToken])

  useClockChanges(channelId, wanted, reload)

  // Loading until the first answer arrives; later reloads keep the list on screen.
  const value = useMemo(() => ({ clocks, loading: !loaded, error, need, reload, patch }), [clocks, loaded, error, need, reload, patch])
  return <ClocksContext.Provider value={value}>{children}</ClocksContext.Provider>
}
