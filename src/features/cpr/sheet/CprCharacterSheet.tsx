import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../contexts/ToastContext'
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY } from '../../ext/characters/ui'
import { CprNpcEditor, CprSheetEditor } from './CprSheetEditor'
import { CprNpcView, CprSheetView, type QuickChange } from './CprSheetView'
import { newCprNpc, newCprSheet, parseCpr, type CprData } from './cprModel'
import { useCprSheet } from './useCprSheet'

interface CprCharacterSheetProps {
  channelId: string
  characterId: string
  kind: 'pc' | 'npc'
  /** May this viewer edit (GM, or the owner of an in-play PC; never archived)? */
  canEdit: boolean
  isGM: boolean
  onEditingChange?: (editing: boolean) => void
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/**
 * A character's Cyberpunk RED sheet (PC) or stat block (NPC): view, create,
 * edit, remove. Same flow as the Delta Green CharacterSheet.
 */
export function CprCharacterSheet({ channelId, characterId, kind, canEdit, isGM, onEditingChange }: CprCharacterSheetProps) {
  const { row, loading, error, reload, create, save, remove, setValue } = useCprSheet(characterId, channelId)
  const { addToast } = useToast()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const noun = kind === 'pc' ? 'sheet' : 'stat block'

  useEffect(() => {
    onEditingChange?.(editing)
  }, [editing, onEditingChange])

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true)
    try {
      await action()
      addToast(success, 'success')
      reload()
      return true
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Something went wrong.', 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-3" aria-label="Loading sheet">
        <div className="h-4 w-3/4 rounded bg-surface-200 dark:bg-surface-700" />
        <div className="h-4 w-1/2 rounded bg-surface-200 dark:bg-surface-700" />
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert" className="flex items-center justify-between rounded bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
        <span>Couldn't load the {noun}.</span>
        <button type="button" onClick={reload} className={BTN_SECONDARY}>
          Retry
        </button>
      </div>
    )
  }

  if (!row) {
    if (!canEdit) return <p className="text-sm text-surface-500 dark:text-surface-400">No {noun} yet.</p>
    return (
      <div className="space-y-2">
        <p className="text-sm text-surface-600 dark:text-surface-400">
          {kind === 'pc'
            ? 'No Cyberpunk RED sheet yet. It starts with every skill listed, the basic skills at level 2.'
            : 'No stats yet. Not every NPC needs them; add a short stat block when one does.'}
        </p>
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={busy}
          onClick={() => void run(() => create(kind === 'pc' ? newCprSheet() : newCprNpc()), kind === 'pc' ? 'Sheet created.' : 'Stat block added.')}
        >
          {kind === 'pc' ? 'Create Cyberpunk RED sheet' : 'Add stats'}
        </button>
      </div>
    )
  }

  const sheet = parseCpr(row.data, kind === 'pc' ? 'cpr' : 'cpr_npc')

  // Quick changes: no success message (they'd pile up); on failure say why
  // and reload the saved values.
  const quick: QuickChange | undefined = canEdit
    ? (key, value) => {
        setValue(key, value).catch((err: unknown) => {
          addToast(err instanceof Error ? err.message : 'Could not save the change.', 'error')
          reload()
        })
      }
    : undefined

  const handleSave = async (next: CprData) => {
    const ok = await run(() => save(next), 'Sheet saved.')
    if (ok) setEditing(false)
  }

  if (editing) {
    return sheet.format === 'cpr' ? (
      <CprSheetEditor sheet={sheet} saving={busy} onCancel={() => setEditing(false)} onSave={s => void handleSave(s)} />
    ) : (
      <CprNpcEditor sheet={sheet} saving={busy} onCancel={() => setEditing(false)} onSave={s => void handleSave(s)} />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-surface-500 dark:text-surface-400">
          {kind === 'npc' && isGM && 'GM only. '}
          {row.updatedAt && <>Last saved {dateFormat.format(new Date(row.updatedAt))}.</>}
        </p>
        <div className="flex gap-2">
          {canEdit && (
            <button type="button" className={BTN_PRIMARY} onClick={() => setEditing(true)}>
              Edit {noun}
            </button>
          )}
          {canEdit && isGM && (
            <button type="button" className={BTN_DANGER} onClick={() => setConfirmRemove(true)}>
              Remove
            </button>
          )}
        </div>
      </div>
      {sheet.format === 'cpr' ? (
        <CprSheetView sheet={sheet} calc={row.calc} onQuick={quick} />
      ) : (
        <CprNpcView block={sheet} calc={row.calc} onQuick={quick} />
      )}
      {confirmRemove && (
        <ConfirmDialog
          title={`Remove this ${noun}?`}
          description="Everything on it is deleted. The history keeps a note that it was removed."
          confirmLabel="Remove"
          onConfirm={async () => {
            setConfirmRemove(false)
            await run(remove, `The ${noun} was removed.`)
          }}
          onClose={() => setConfirmRemove(false)}
        />
      )}
    </div>
  )
}
