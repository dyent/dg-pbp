import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../contexts/ToastContext'
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY } from '../../ext/characters/ui'
import { RollDialog, type RollRequest } from '../../ext/rolls/RollDialog'
import { useCampaignRoom } from '../../ext/systems/campaignSystemContext'
import type { SheetOwner } from '../../ext/sheetPdf/pdfForm'
import { ExportPdfButton, ImportPdfButton } from '../../ext/sheetPdf/SheetPdfButtons'
import { ImportedNotes } from '../../ext/sheetPdf/ImportedNotes'
import { BookStatsButton } from '../../ext/npcStats/BookStatsButton'
import { cprNpcFromBook } from '../../ext/npcStats/npcStatsApi'
import { CPR_PDF } from './cprPdf'
import { cprSummary, rollCpr, type CprRollTarget } from './rollApi'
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
  /** Name and aliases for the official PDF's name boxes. */
  who?: SheetOwner
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/**
 * A character's Cyberpunk RED sheet (PC) or stat block (NPC): view, create,
 * edit, remove. Same flow as the Delta Green CharacterSheet.
 */
export function CprCharacterSheet({ channelId, characterId, kind, canEdit, isGM, onEditingChange, who }: CprCharacterSheetProps) {
  const { row, loading, error, reload, create, save, remove, setValue } = useCprSheet(characterId, channelId)
  const { addToast } = useToast()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const noun = kind === 'pc' ? 'sheet' : 'stat block'
  const roomId = useCampaignRoom()
  const [rolling, setRolling] = useState<CprRollTarget | null>(null)
  // A sheet read from a PDF (or an NPC block made from book stats), open in the editor until saved or cancelled.
  const [imported, setImported] = useState<{ sheet: CprData; notes: string[]; source?: 'book' } | null>(null)
  const owner = who ?? { name: '', aliases: [] }

  useEffect(() => {
    onEditingChange?.(editing || imported !== null)
  }, [editing, imported, onEditingChange])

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

  async function saveImported(next: CprData) {
    const ok = await run(() => (row ? save(next) : create(next)), row ? 'Sheet saved.' : 'Stat block added.')
    if (ok) setImported(null)
  }

  if (imported) {
    return (
      <div className="space-y-3">
        <ImportedNotes notes={imported.notes} replacing={row !== null} source={imported.source} />
        {imported.sheet.format === 'cpr' ? (
          <CprSheetEditor sheet={imported.sheet} saving={busy} onCancel={() => setImported(null)} onSave={saveImported} />
        ) : (
          <CprNpcEditor sheet={imported.sheet} saving={busy} onCancel={() => setImported(null)} onSave={saveImported} />
        )}
      </div>
    )
  }

  const importButton =
    canEdit &&
    (kind === 'pc' ? (
      <ImportPdfButton adapter={CPR_PDF} disabled={busy} ai={isGM ? { channelId, characterId } : undefined} onImported={(sheet, notes) => setImported({ sheet, notes })} />
    ) : (
      isGM && <BookStatsButton channelId={channelId} characterId={characterId} disabled={busy} onRead={answer => setImported({ ...cprNpcFromBook(answer), source: 'book' })} />
    ))

  if (!row) {
    if (!canEdit) return <p className="text-sm text-surface-500 dark:text-surface-400">No {noun} yet.</p>
    return (
      <div className="space-y-2">
        <p className="text-sm text-surface-600 dark:text-surface-400">
          {kind === 'pc'
            ? 'No Cyberpunk RED sheet yet. It starts with every skill listed, the basic skills at level 2.'
            : 'No stats yet. Not every NPC needs them; add a short stat block when one does.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={() => void run(() => create(kind === 'pc' ? newCprSheet() : newCprNpc()), kind === 'pc' ? 'Sheet created.' : 'Stat block added.')}
          >
            {kind === 'pc' ? 'Create Cyberpunk RED sheet' : 'Add stats'}
          </button>
          {importButton}
        </div>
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

  const luckLeft = sheet.format === 'cpr' ? sheet.luck.current ?? 0 : undefined
  const rollRequest = (target: CprRollTarget): RollRequest => {
    const check = target.kind === 'skill' || target.kind === 'stat'
    return {
      title: target.kind === 'damage' ? `${target.label} damage` : target.label,
      modifier:
        target.kind === 'damage'
          ? { kind: 'none' }
          : target.kind === 'death_save'
            ? { kind: 'range', min: 0, max: 20, label: 'Death Save penalty' }
            : { kind: 'range', min: -20, max: 20 },
      dv: check,
      luckLeft: check ? luckLeft : undefined,
      hint:
        target.kind === 'death_save'
          ? 'Succeeds when d10 + penalty is under BODY; a 10 always fails.'
          : target.kind === 'damage'
            ? 'Two or more 6s are a critical injury.'
            : 'd10 + STAT + skill. A 10 adds another d10; a 1 takes one away.',
      roll: async choice => {
        const result = await rollCpr(characterId, target, choice, roomId)
        // Spent Luck comes off the sheet: show it.
        if (choice.luck > 0) reload()
        return cprSummary(target, result)
      },
    }
  }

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
        <div className="flex flex-wrap justify-end gap-2">
          {(kind === 'pc' ? sheet.format === 'cpr' : sheet.format === 'cpr_npc') && importButton}
          {sheet.format === 'cpr' && <ExportPdfButton adapter={CPR_PDF} sheet={sheet} who={owner} />}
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
        <CprSheetView sheet={sheet} calc={row.calc} onQuick={quick} onRoll={canEdit ? setRolling : undefined} />
      ) : (
        <CprNpcView block={sheet} calc={row.calc} onQuick={quick} onRoll={canEdit ? setRolling : undefined} />
      )}
      {rolling && <RollDialog isGM={isGM} onClose={() => setRolling(null)} request={rollRequest(rolling)} />}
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
