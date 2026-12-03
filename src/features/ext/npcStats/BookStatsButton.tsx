import { useEffect, useState } from 'react'
import { useToast } from '../../../contexts/ToastContext'
import { formatUsd } from '../ai/aiApi'
import { useAiStatus } from '../ai/useAiStatus'
import { BTN_PRIMARY, BTN_SECONDARY } from '../characters/ui'
import { hasBookStats, readBookStats } from './npcStatsApi'

interface BookStatsButtonProps {
  channelId: string
  characterId: string
  disabled?: boolean
  /** The checked answer, to open in the sheet editor (nothing is saved yet). */
  onRead: (answer: Record<string, unknown>) => void
}

/**
 * "Make stat block from book stats" on an NPC (DECISIONS.md #63). Shown only
 * to the server admin, in campaigns they GM, when adventure import left the
 * NPC's printed statistics in its profile. Asks before spending anything.
 */
export function BookStatsButton({ channelId, characterId, disabled, onRead }: BookStatsButtonProps) {
  const { status, reload } = useAiStatus(channelId)
  const { addToast } = useToast()
  const [available, setAvailable] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!status?.allowed) return
    let mounted = true
    hasBookStats(characterId)
      .then(has => mounted && setAvailable(has))
      .catch(() => mounted && setAvailable(false))
    return () => {
      mounted = false
    }
  }, [characterId, status?.allowed])

  if (!status?.allowed || !available) return null

  const read = async () => {
    setBusy(true)
    try {
      const { answer, costUsd } = await readBookStats(channelId, characterId)
      addToast(`Stat block read (cost ${formatUsd(costUsd)}). Check it, then Save.`, 'success')
      setAsking(false)
      onRead(answer)
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not read the statistics.', 'error')
    } finally {
      setBusy(false)
      reload()
    }
  }

  return (
    <>
      <button type="button" className={BTN_SECONDARY} disabled={disabled || busy} aria-expanded={asking} onClick={() => setAsking(a => !a)}>
        From book stats
      </button>
      {asking && (
        <div role="group" aria-label="Make stat block from book stats" className="w-full rounded border border-primary-200 bg-primary-50 p-3 text-sm text-surface-800 dark:border-primary-800 dark:bg-primary-900/30 dark:text-surface-200">
          <p>
            Claude can turn this NPC&apos;s <em>Statistics (from the book)</em> into a stat block, usually for well under a cent (spent this month:{' '}
            {formatUsd(status.monthSpentUsd)} of {formatUsd(status.monthlyCapUsd)}). It opens in the editor; nothing is saved until you check it and press
            Save.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void read()}>
              {busy ? 'Reading…' : 'Make stat block'}
            </button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  )
}
