import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../contexts/ToastContext'
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY } from '../../ext/characters/ui'
import { RollDialog } from '../../ext/rolls/RollDialog'
import { useCampaignRoom } from '../../ext/systems/campaignSystemContext'
import type { SheetOwner } from '../../ext/sheetPdf/pdfForm'
import { ExportPdfButton, ImportPdfButton } from '../../ext/sheetPdf/SheetPdfButtons'
import { ImportedNotes } from '../../ext/sheetPdf/ImportedNotes'
import { BookStatsButton } from '../../ext/npcStats/BookStatsButton'
import { dgNpcFromBook } from '../../ext/npcStats/npcStatsApi'
import { DG_PDF } from './dgPdf'
import { DG_MODIFIERS, dgSummary, rollDg, type DgRollTarget } from './rollApi'
import { NpcBlockEditor, SheetEditor } from './SheetEditor'
import { NpcBlockView, SheetView, type PoolChange } from './SheetView'
import { newAgentSheet, newNpcBlock, parseSheet, type SheetData } from './sheetModel'
import { useSheet } from './useSheet'

interface CharacterSheetProps {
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
 * A character's Delta Green sheet (PC) or stat block (NPC): view, create, edit,
 * remove. PCs that became NPCs keep their full sheet.
 */
export function CharacterSheet({ channelId, characterId, kind, canEdit, isGM, onEditingChange, who }: CharacterSheetProps) {
  const { row, loading, error, reload, create, save, remove, setPool } = useSheet(characterId, channelId)
  const { addToast } = useToast()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  // A tick-box change shown straight away, until the saved sheet comes back.
  const [ticked, setTicked] = useState<{ data: unknown; sheet: SheetData } | null>(null)
  const noun = kind === 'pc' ? 'sheet' : 'stat block'
  const roomId = useCampaignRoom()
  const [rolling, setRolling] = useState<DgRollTarget | null>(null)
  // A sheet read from a PDF (or an NPC block made from book stats), open in the editor until saved or cancelled.
  const [imported, setImported] = useState<{ sheet: SheetData; notes: string[]; source?: 'book' } | null>(null)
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

  async function saveImported(next: SheetData) {
    const ok = await run(() => (row ? save(next) : create(next)), row ? 'Sheet saved.' : 'Stat block added.')
    if (ok) setImported(null)
  }

  if (imported) {
    return (
      <div className="space-y-3">
        <ImportedNotes notes={imported.notes} replacing={row !== null} source={imported.source} />
        {imported.sheet.format === 'agent' ? (
          <SheetEditor sheet={imported.sheet} saving={busy} onCancel={() => setImported(null)} onSave={saveImported} />
        ) : (
          <NpcBlockEditor sheet={imported.sheet} saving={busy} onCancel={() => setImported(null)} onSave={saveImported} />
        )}
      </div>
    )
  }

  const importButton =
    canEdit &&
    (kind === 'pc' ? (
      <ImportPdfButton adapter={DG_PDF} disabled={busy} ai={isGM ? { channelId, characterId } : undefined} onImported={(sheet, notes) => setImported({ sheet, notes })} />
    ) : (
      isGM && <BookStatsButton channelId={channelId} characterId={characterId} disabled={busy} onRead={answer => setImported({ ...dgNpcFromBook(answer), source: 'book' })} />
    ))

  if (!row) {
    if (!canEdit) return <p className="text-sm text-surface-500 dark:text-surface-400">No {noun} yet.</p>
    return (
      <div className="space-y-2">
        <p className="text-sm text-surface-600 dark:text-surface-400">
          {kind === 'pc'
            ? 'No Delta Green sheet yet. It starts with every skill at its base value.'
            : 'No stats yet. Not every NPC needs them; add a short stat block when one does.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={() => void run(() => create(kind === 'pc' ? newAgentSheet() : newNpcBlock()), kind === 'pc' ? 'Sheet created.' : 'Stat block added.')}
          >
            {kind === 'pc' ? 'Create Delta Green sheet' : 'Add stats'}
          </button>
          {importButton}
        </div>
      </div>
    )
  }

  // The optimistic copy only applies to the row it was made from.
  const sheet = ticked && ticked.data === row.data ? ticked.sheet : parseSheet(row.data, kind === 'pc' ? 'agent' : 'npc')

  // Tick boxes (failed skills, SAN-loss incidents, first aid) save straight
  // from the view, like the quick HP/WP/SAN changes.
  const tickChange = canEdit
    ? (next: SheetData) => {
        setTicked({ data: row.data, sheet: next })
        save(next)
          .then(reload)
          .catch((err: unknown) => {
            addToast(err instanceof Error ? err.message : 'Could not save the change.', 'error')
            setTicked(null)
            reload()
          })
      }
    : undefined

  // Quick HP/WP/SAN changes: no success message (they'd pile up); on failure
  // say why and reload the saved values.
  const poolChange: PoolChange | undefined = canEdit
    ? (pool, value) => {
        setPool(pool, value).catch((err: unknown) => {
          addToast(err instanceof Error ? err.message : 'Could not save the change.', 'error')
          reload()
        })
      }
    : undefined

  const handleSave = async (next: SheetData) => {
    const ok = await run(() => save(next), 'Sheet saved.')
    if (ok) setEditing(false)
  }

  if (editing) {
    return sheet.format === 'agent' ? (
      <SheetEditor sheet={sheet} saving={busy} onCancel={() => setEditing(false)} onSave={s => void handleSave(s)} />
    ) : (
      <NpcBlockEditor sheet={sheet} saving={busy} onCancel={() => setEditing(false)} onSave={s => void handleSave(s)} />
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
          {(kind === 'pc' ? sheet.format === 'agent' : sheet.format === 'npc') && importButton}
          {sheet.format === 'agent' && <ExportPdfButton adapter={DG_PDF} sheet={sheet} who={owner} />}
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
      {sheet.format === 'agent' ? (
        <SheetView sheet={sheet} calc={row.calc} onPoolChange={poolChange} onTick={tickChange} onRoll={canEdit ? setRolling : undefined} />
      ) : (
        <NpcBlockView block={sheet} calc={row.calc} onPoolChange={poolChange} onRoll={canEdit ? setRolling : undefined} />
      )}
      {rolling && (
        <RollDialog
          isGM={isGM}
          onClose={() => setRolling(null)}
          request={{
            title: `${rolling.label} ${rolling.base}%`,
            modifier: { kind: 'steps', steps: DG_MODIFIERS },
            hint: rolling.kind === 'skill' ? 'A failed roll ticks the box beside the skill, for the improvement roll.' : undefined,
            roll: async choice => {
              const result = await rollDg(characterId, rolling, choice.modifier, choice.secret, roomId)
              // A failed skill roll ticked its box: show it.
              if (rolling.kind === 'skill' && result.roll > result.target) reload()
              return dgSummary(result)
            },
          }}
        />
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
