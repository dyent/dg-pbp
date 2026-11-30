import { useCallback, useEffect, useMemo, useState } from 'react'
import { toError } from '../../../lib/errors'
import { createCprSheet, deleteCprSheet, getCprSheet, saveCprSheet, setCprValue, type CprRow, type QuickKey } from './cprApi'
import type { CprData } from './cprModel'

type Obj = Record<string, unknown>
const asObj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})

/** The stored sheet data with one quick value replaced (mirror of cpr_set_value). */
export function withQuickValue(data: unknown, key: QuickKey, value: number | null): unknown {
  const obj = asObj(data)
  if (key === 'head_sp' || key === 'body_sp') {
    const part = key === 'head_sp' ? 'head' : 'body'
    const armor = asObj(obj.armor)
    return { ...obj, armor: { ...armor, [part]: { ...asObj(armor[part]), sp: value } } }
  }
  return { ...obj, [key]: { ...asObj(obj[key]), current: value } }
}

/** One character's Cyberpunk RED sheet (or null when it has none yet), plus its writes. */
export function useCprSheet(characterId: string, channelId: string) {
  const [row, setRow] = useState<CprRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let mounted = true
    void (async () => {
      try {
        const next = await getCprSheet(characterId)
        if (!mounted) return
        setRow(next)
        setError(null)
      } catch (err) {
        if (!mounted) return
        console.error('Failed to load character sheet:', err)
        setError(toError(err))
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    return () => {
      mounted = false
    }
  }, [characterId, reloadToken])

  const reload = useCallback(() => setReloadToken(t => t + 1), [])

  const actions = useMemo(
    () => ({
      create: (sheet: CprData) => createCprSheet(characterId, channelId, sheet),
      save: (sheet: CprData) => saveCprSheet(characterId, sheet),
      remove: () => deleteCprSheet(characterId),
      /** Quick change from the view: shown straight away, then saved. */
      setValue: async (key: QuickKey, value: number | null) => {
        setRow(r => (r ? { ...r, data: withQuickValue(r.data, key, value) } : r))
        await setCprValue(characterId, key, value)
      },
    }),
    [characterId, channelId],
  )

  return { row, loading, error, reload, ...actions }
}
