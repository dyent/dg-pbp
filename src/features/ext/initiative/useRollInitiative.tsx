import { useState, type ReactNode } from 'react'
import { useToast } from '../../../contexts/ToastContext'
import { useAuth } from '../../auth/useAuth'
import { useAuthorLookup } from '../authorship/authorshipContext'
import { RollDialog, type RollRequest } from '../rolls/RollDialog'
import { rollInitiative } from './initiativeApi'

const summary = (name: string, r: { value: number; detail: string }) => `${name}: initiative ${r.value} (${r.detail}).`

/**
 * "Roll initiative" with the character the user is posting as. Cyberpunk RED
 * and other games open a small window for a bonus (e.g. Combat Awareness);
 * Delta Green just takes DEX. Returns the opener and the window to render.
 */
export function useRollInitiative(channelId: string, roomId: string | null, system: string | null): { roll: () => Promise<void>; dialog: ReactNode; busy: boolean } {
  const { user } = useAuth()
  const authorAt = useAuthorLookup()
  const { addToast } = useToast()
  const [request, setRequest] = useState<RollRequest | null>(null)
  const [busy, setBusy] = useState(false)

  const roll = async () => {
    const me = user?.id ? authorAt(user.id, new Date().toISOString()) : null
    if (!me?.characterId) {
      addToast('Initiative is rolled for the character you are posting as, and you aren\'t playing one right now.', 'error')
      return
    }
    const characterId = me.characterId
    if (system === 'delta_green') {
      setBusy(true)
      try {
        addToast(summary(me.name, await rollInitiative(channelId, roomId, { characterId })), 'success')
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Could not roll initiative.', 'error')
      } finally {
        setBusy(false)
      }
      return
    }
    setRequest({
      title: `Initiative: ${me.name}`,
      modifier: { kind: 'range', min: -20, max: 20, label: 'Bonus' },
      hint: system === 'cyberpunk_red' ? '1d10 + REF from the sheet, plus any bonus (e.g. Combat Awareness).' : 'Add any bonus your character has.',
      roll: async choice => summary(me.name, await rollInitiative(channelId, roomId, { characterId }, choice.modifier)),
    })
  }

  const dialog = request ? <RollDialog request={request} isGM={false} onClose={() => setRequest(null)} /> : null
  return { roll, dialog, busy }
}
