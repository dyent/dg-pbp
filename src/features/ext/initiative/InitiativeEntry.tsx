import { useState } from 'react'
import { useToast } from '../../../contexts/ToastContext'
import { startInitiative } from './initiativeApi'

/**
 * Fork hook point (FORK-EXT in ChannelView): the GM's "Initiative" item in the
 * campaign sidebar. Starts initiative in the open room; the tracker then
 * appears at the top of that room.
 */
export function InitiativeEntry({ channelId, roomId, className, onStarted }: { channelId: string; roomId: string | null; className: string; onStarted?: () => void }) {
  const { addToast } = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      title="Start initiative in the room that's open"
      onClick={() => {
        setBusy(true)
        startInitiative(channelId, roomId)
          .then(() => {
            addToast('Initiative is running in this room. Add NPCs with Add, or post "Roll initiative" for the players.', 'success')
            onStarted?.()
          })
          .catch(err => addToast(err instanceof Error ? err.message : 'Could not start initiative.', 'error'))
          .finally(() => setBusy(false))
      }}
    >
      Initiative
    </button>
  )
}
