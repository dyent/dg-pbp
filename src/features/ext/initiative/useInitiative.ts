import { useCallback, useEffect, useId, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { subscribeWithRetry } from '../../../lib/realtime'
import { getInitiative, type Initiative } from './initiativeApi'

/** The room's initiative tracker, kept up to date live (null while not running). */
export function useInitiative(channelId: string, roomId: string | null) {
  const [initiative, setInitiative] = useState<Initiative | null>(null)
  const [token, setToken] = useState(0)
  const instanceId = useId()
  const reload = useCallback(() => setToken(t => t + 1), [])

  useEffect(() => {
    let mounted = true
    getInitiative(channelId, roomId)
      .then(i => mounted && setInitiative(i))
      .catch(err => console.error('Failed to load initiative:', err))
    return () => {
      mounted = false
    }
  }, [channelId, roomId, token])

  useEffect(() => {
    const name = `channel:${channelId}:initiative:${instanceId}`
    const filter = `channel_id=eq.${channelId}`
    const realtimeChannel = supabase
      .channel(name)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ext_initiative', filter }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ext_initiative_entries', filter }, reload)
    return subscribeWithRetry(realtimeChannel, name)
  }, [channelId, instanceId, reload])

  return { initiative, reload }
}
