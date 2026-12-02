import { useEffect, useId, useState } from 'react'
import { useToast } from '../../../contexts/ToastContext'
import { useAuth } from '../../auth/useAuth'
import { useCharacterList } from '../characters/useCharacterList'
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from '../characters/ui'
import {
  addInitiativeEntry,
  endInitiative,
  getInitiativeDice,
  initiativeRule,
  moveInitiativeEntry,
  nextInitiativeTurn,
  removeInitiativeEntry,
  rollInitiative,
  setInitiativeDice,
  updateInitiativeEntry,
  type InitiativeEntry,
} from './initiativeApi'
import { useInitiative } from './useInitiative'
import { useRollInitiative } from './useRollInitiative'

const SMALL = '!px-2 !py-1 !text-xs'
const NARROW = INPUT.replace('w-full', '')
const ICON =
  'inline-flex h-6 w-6 items-center justify-center rounded text-xs text-surface-500 hover:bg-surface-200 hover:text-primary-700 disabled:opacity-30 dark:hover:bg-surface-700 dark:hover:text-primary-300'

interface InitiativeBarProps {
  channelId: string
  roomId: string | null
  system: string | null
  isGM: boolean
  isArchived: boolean
}

/**
 * Fork hook point (FORK-EXT in ChannelView): the room's initiative order,
 * shown at the top of the room while initiative is running there.
 */
export function InitiativeBar({ channelId, roomId, system, isGM, isArchived }: InitiativeBarProps) {
  const { initiative, reload } = useInitiative(channelId, roomId)
  const { addToast } = useToast()
  const { roll, dialog, busy: rolling } = useRollInitiative(channelId, roomId, system)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [confirmEnd, setConfirmEnd] = useState(false)

  if (!initiative) return dialog
  const canRun = isGM && !isArchived

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
      reload()
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'That didn\'t work.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Initiative" className="border-b border-surface-200 bg-amber-50/60 px-4 py-2 text-sm dark:border-surface-700 dark:bg-surface-800 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-surface-600 dark:text-surface-300">
          Initiative{initiative.round > 0 ? ` · Round ${initiative.round}` : ''}
        </h2>
        {!isArchived && (
          <button type="button" className={`${BTN_PRIMARY} ${SMALL}`} disabled={rolling} onClick={() => void roll()}>
            Roll initiative
          </button>
        )}
        {canRun && (
          <>
            <button type="button" className={`${BTN_SECONDARY} ${SMALL}`} disabled={busy || initiative.entries.length === 0} onClick={() => void act(() => nextInitiativeTurn(channelId, roomId))}>
              {initiative.currentEntryId ? 'Next turn' : 'Start turns'}
            </button>
            <button type="button" className={`${BTN_SECONDARY} ${SMALL}`} aria-expanded={adding} onClick={() => setAdding(a => !a)}>
              Add
            </button>
            <button type="button" className={`${BTN_SECONDARY} ${SMALL}`} aria-pressed={editing} disabled={initiative.entries.length === 0} onClick={() => setEditing(e => !e)}>
              {editing ? 'Done' : 'Edit order'}
            </button>
            <button
              type="button"
              className={`${BTN_DANGER} ${SMALL}`}
              disabled={busy}
              onClick={() => (confirmEnd ? void act(() => endInitiative(channelId, roomId)) : setConfirmEnd(true))}
              onBlur={() => setConfirmEnd(false)}
            >
              {confirmEnd ? 'Click again to end' : 'End'}
            </button>
          </>
        )}
      </div>

      {initiative.entries.length === 0 ? (
        <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">Nobody is in the order yet.</p>
      ) : (
        <ol className="mt-2 flex flex-wrap gap-1.5" aria-label="Initiative order">
          {initiative.entries.map((entry, i) => (
            <EntryChip
              key={entry.id}
              entry={entry}
              current={entry.id === initiative.currentEntryId}
              editing={canRun && editing}
              first={i === 0}
              last={i === initiative.entries.length - 1}
              busy={busy}
              act={act}
            />
          ))}
        </ol>
      )}

      {canRun && adding && <AddForm channelId={channelId} roomId={roomId} system={system} onDone={reload} />}
      {dialog}
    </section>
  )
}

function EntryChip({ entry, current, editing, first, last, busy, act }: {
  entry: InitiativeEntry
  current: boolean
  editing: boolean
  first: boolean
  last: boolean
  busy: boolean
  act: (fn: () => Promise<unknown>) => Promise<void>
}) {
  const [form, setForm] = useState<{ name: string; value: string } | null>(null)
  const base = 'inline-flex items-center gap-1.5 rounded-md border px-2 py-1'
  const style = current
    ? 'border-primary-500 bg-primary-100 font-semibold text-primary-900 ring-2 ring-primary-400 dark:bg-primary-900 dark:text-primary-100'
    : 'border-surface-200 bg-white text-surface-800 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200'

  if (form) {
    const value = Number(form.value)
    const ok = form.name.trim() !== '' && /^-?\d{1,3}$/.test(form.value.trim())
    return (
      <li className={`${base} ${style}`}>
        <input aria-label="Name" className={`${NARROW} w-28 !py-0.5`} value={form.name} maxLength={80} onChange={e => setForm({ ...form, name: e.target.value })} />
        <input aria-label="Number" inputMode="numeric" className={`${NARROW} w-14 !py-0.5`} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} />
        <button type="button" className={`${BTN_PRIMARY} ${SMALL}`} disabled={!ok || busy} onClick={() => void act(() => updateInitiativeEntry(entry.id, form.name.trim(), value)).then(() => setForm(null))}>
          Save
        </button>
        <button type="button" className={`${BTN_SECONDARY} ${SMALL}`} onClick={() => setForm(null)}>
          Cancel
        </button>
      </li>
    )
  }

  return (
    <li className={`${base} ${style}`} aria-current={current ? 'step' : undefined} title={entry.detail ?? 'Set number'}>
      <span className="min-w-[1.5rem] text-center font-bold tabular-nums">{entry.value}</span>
      <span>{entry.name}</span>
      {editing && (
        <span className="ml-1 inline-flex items-center">
          <button type="button" className={ICON} aria-label={`Move ${entry.name} up`} disabled={first || busy} onClick={() => void act(() => moveInitiativeEntry(entry.id, -1))}>
            ↑
          </button>
          <button type="button" className={ICON} aria-label={`Move ${entry.name} down`} disabled={last || busy} onClick={() => void act(() => moveInitiativeEntry(entry.id, 1))}>
            ↓
          </button>
          <button type="button" className={ICON} aria-label={`Change ${entry.name}`} disabled={busy} onClick={() => setForm({ name: entry.name, value: String(entry.value) })}>
            ✎
          </button>
          <button type="button" className={ICON} aria-label={`Remove ${entry.name}`} disabled={busy} onClick={() => void act(() => removeInitiativeEntry(entry.id))}>
            ✕
          </button>
        </span>
      )}
    </li>
  )
}

/** GM: add a character (rolled from its sheet, or a set number) or any name. */
function AddForm({ channelId, roomId, system, onDone }: { channelId: string; roomId: string | null; system: string | null; onDone: () => void }) {
  const { user } = useAuth()
  const { addToast } = useToast()
  const ids = useId()
  const { characters } = useCharacterList(channelId, true, user?.id)
  const [characterId, setCharacterId] = useState('')
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [dice, setDice] = useState<string | null>(null)
  const ownRule = system === 'cyberpunk_red' || system === 'delta_green'

  useEffect(() => {
    if (ownRule) return
    let mounted = true
    getInitiativeDice(channelId)
      .then(d => mounted && setDice(d))
      .catch(() => mounted && setDice('1d20'))
    return () => {
      mounted = false
    }
  }, [channelId, ownRule])

  const character = characters.find(c => c.id === characterId)
  const label = character?.name ?? name.trim()
  const numberOk = /^-?\d{1,3}$/.test(value.trim())
  const canRoll = character ? true : name.trim() !== '' && system !== 'delta_green'

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await fn()
      addToast(done, 'success')
      setName('')
      setValue('')
      setCharacterId('')
      onDone()
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'That didn\'t work.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2 rounded-md border border-surface-200 bg-white p-2 dark:border-surface-700 dark:bg-surface-900">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={`${ids}-who`} className={LABEL}>Character</label>
          <select id={`${ids}-who`} className={`${NARROW} mt-1 w-44`} value={characterId} onChange={e => setCharacterId(e.target.value)}>
            <option value="">Just a name…</option>
            {characters.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.kind === 'npc' ? ' (NPC)' : ''}
              </option>
            ))}
          </select>
        </div>
        {!character && (
          <div>
            <label htmlFor={`${ids}-name`} className={LABEL}>Name</label>
            <input id={`${ids}-name`} className={`${NARROW} mt-1 w-36`} value={name} maxLength={80} placeholder="e.g. Goon 2" onChange={e => setName(e.target.value)} />
          </div>
        )}
        <div>
          <label htmlFor={`${ids}-value`} className={LABEL}>Number</label>
          <input id={`${ids}-value`} inputMode="numeric" className={`${NARROW} mt-1 w-16`} value={value} onChange={e => setValue(e.target.value)} />
        </div>
        <button
          type="button"
          className={`${BTN_SECONDARY} ${SMALL}`}
          disabled={busy || !label || !numberOk}
          onClick={() => void run(() => addInitiativeEntry(channelId, roomId, label, Number(value), character?.id ?? null), `Added ${label}.`)}
        >
          Add with number
        </button>
        <button
          type="button"
          className={`${BTN_PRIMARY} ${SMALL}`}
          disabled={busy || !canRoll}
          title={system === 'delta_green' && !character ? 'Delta Green uses DEX: pick a character, or add a set number' : undefined}
          onClick={() =>
            void run(async () => {
              const r = await rollInitiative(channelId, roomId, character ? { characterId: character.id } : { name: name.trim() })
              return r
            }, system === 'delta_green' ? `Added ${label} by DEX.` : `Rolled for ${label}.`)
          }
        >
          {system === 'delta_green' ? 'Add by DEX' : 'Roll'}
        </button>
      </div>
      <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">
        Rolls use {initiativeRule(system, dice ?? '1d20')}
        {character ? ' from the sheet' : ''}.
        {!ownRule && dice !== null && <DiceSetting channelId={channelId} dice={dice} onSaved={setDice} />}
      </p>
    </div>
  )
}

/** Other games: the GM picks the campaign's initiative dice. */
function DiceSetting({ channelId, dice, onSaved }: { channelId: string; dice: string; onSaved: (d: string) => void }) {
  const { addToast } = useToast()
  const [draft, setDraft] = useState<string | null>(null)
  if (draft === null) {
    return (
      <button type="button" className="ml-1 underline hover:text-primary-700" onClick={() => setDraft(dice)}>
        Change dice
      </button>
    )
  }
  return (
    <span className="ml-2 inline-flex items-center gap-1">
      <input aria-label="Initiative dice" className={`${NARROW} w-20 !py-0.5`} value={draft} onChange={e => setDraft(e.target.value)} />
      <button
        type="button"
        className={`${BTN_PRIMARY} ${SMALL}`}
        onClick={() =>
          void setInitiativeDice(channelId, draft)
            .then(() => {
              onSaved(draft.trim().toLowerCase())
              setDraft(null)
            })
            .catch(err => addToast(err instanceof Error ? err.message : 'Could not save.', 'error'))
        }
      >
        Save
      </button>
    </span>
  )
}
