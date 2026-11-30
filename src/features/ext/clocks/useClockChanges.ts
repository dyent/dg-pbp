import { useEffect, useId } from 'react'
import { supabase } from '../../../lib/supabase'
import { subscribeWithRetry } from '../../../lib/realtime'

/** Calls `onChange` whenever one of the campaign's clocks is added, ticked or removed. */
export function useClockChanges(channelId: string, enabled: boolean, onChange: () => void) {
  // Unique per hook instance (see usePostingIdentities).
  const instanceId = useId()
  useEffect(() => {
    if (!enabled) return
    const name = `channel:${channelId}:clocks:${instanceId}`
    const realtimeChannel = supabase
      .channel(name)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ext_clocks', filter: `channel_id=eq.${channelId}` }, onChange)
    return subscribeWithRetry(realtimeChannel, name)
  }, [channelId, enabled, instanceId, onChange])
}
