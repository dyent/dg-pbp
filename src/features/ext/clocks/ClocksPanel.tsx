import { useEffect, useId, useRef, useState } from 'react'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../contexts/ToastContext'
import { useEscapeToClose } from '../../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../../hooks/useFocusTrap'
import { BADGE, BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from '../characters/ui'
import { addClock, deleteClock, updateClock } from './clockApi'
import { ClockFace, CompleteBadge } from './ClockFace'
import {
  CLOCK_SHAPES,
  clockChatText,
  clockProgress,
  emptyDraft,
  isComplete,
  startingFill,
  stepClock,
  validateClock,
  type Clock,
  type ClockDraft,
} from './clockModel'
import { useClocks } from './clocksContext'

interface ClocksPanelProps {
  isGM: boolean
  isArchived: boolean
  channelId: string
  /** Posts a line in the chat's open room; absent when the viewer can't. */
  onPostToChat?: (text: string) => Promise<unknown>
  onClose: () => void
}

const shapeKey = (d: Pick<ClockDraft, 'style' | 'segments'>) => `${d.style}-${d.segments}`

function ClockForm({ initial, submitLabel, onSubmit, onCancel }: {
  initial: ClockDraft
  submitLabel: string
  onSubmit: (draft: ClockDraft) => Promise<boolean>
  onCancel: () => void
}) {
  const ids = useId()
  const [draft, setDraft] = useState(initial)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof ClockDraft>(key: K, value: ClockDraft[K]) => setDraft(d => ({ ...d, [key]: value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const issue = validateClock(draft)
    setProblem(issue)
    if (issue) return
    setBusy(true)
    const ok = await onSubmit(draft)
    setBusy(false)
    if (ok) onCancel()
  }

  return (
    <form onSubmit={e => void submit(e)} aria-label={submitLabel} className="space-y-3 rounded-md border border-surface-200 p-3 dark:border-surface-700">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${ids}-name`} className={LABEL}>Name</label>
          <input id={`${ids}-name`} value={draft.name} maxLength={100} placeholder="e.g. The ritual is completed" onChange={e => set('name', e.target.value)} className={`${INPUT} mt-1`} />
        </div>
        <div>
          <label htmlFor={`${ids}-shape`} className={LABEL}>Segments</label>
          <select
            id={`${ids}-shape`}
            value={shapeKey(draft)}
            onChange={e => {
              const shape = CLOCK_SHAPES.find(s => shapeKey(s) === e.target.value) ?? CLOCK_SHAPES[1]
              setDraft(d => ({ ...d, style: shape.style, segments: shape.segments }))
            }}
            className={`${INPUT} mt-1`}
          >
            {CLOCK_SHAPES.map(s => (
              <option key={shapeKey(s)} value={shapeKey(s)}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-dir`} className={LABEL}>Counts</label>
          <select id={`${ids}-dir`} value={draft.direction} onChange={e => set('direction', e.target.value === 'down' ? 'down' : 'up')} className={`${INPUT} mt-1`}>
            <option value="up">Up: fills in towards something happening</option>
            <option value="down">Down: starts full and runs out</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-vis`} className={LABEL}>Who sees it</label>
          <select id={`${ids}-vis`} value={draft.visibility} onChange={e => set('visibility', e.target.value === 'players' ? 'players' : 'gm')} className={`${INPUT} mt-1`}>
            <option value="gm">GM only</option>
            <option value="players">Everyone</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={`${ids}-notes`} className={LABEL}>Notes (optional)</label>
        <textarea id={`${ids}-notes`} rows={2} value={draft.notes} maxLength={1000} onChange={e => set('notes', e.target.value)} className={`${INPUT} mt-1`} />
      </div>
      {problem && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  )
}

function ClockCard({ clock, canManage, onPostToChat }: { clock: Clock; canManage: boolean; onPostToChat?: (text: string) => Promise<unknown> }) {
  const clocks = useClocks()
  const { addToast } = useToast()
  const [editing, setEditing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const fail = (err: unknown, fallback: string) => addToast(err instanceof Error ? err.message : fallback, 'error')

  const step = (forward: boolean) => {
    const filled = stepClock(clock, forward)
    if (filled === clock.filled) return
    clocks?.patch(clock.id, { filled })
    updateClock(clock.id, { filled }).catch(err => {
      fail(err, 'Could not change the clock.')
      clocks?.reload()
    })
  }

  const save = async (draft: ClockDraft) => {
    try {
      // A smaller clock keeps as much of its progress as fits.
      const filled = Math.min(clock.filled, draft.segments)
      await updateClock(clock.id, { ...draft, name: draft.name.trim(), filled })
      clocks?.reload()
      addToast('Clock saved.', 'success')
      return true
    } catch (err) {
      fail(err, 'Could not save the clock.')
      return false
    }
  }

  const post = async () => {
    if (!onPostToChat) return
    try {
      await onPostToChat(clockChatText(clock))
      addToast(clock.visibility === 'gm' ? 'Posted. Players see only the name until you share the clock.' : 'Clock posted in the chat.', 'success')
    } catch (err) {
      fail(err, 'Could not post the clock.')
    }
  }

  if (editing) {
    return (
      <li>
        <ClockForm
          initial={{ name: clock.name, notes: clock.notes, style: clock.style, segments: clock.segments, direction: clock.direction, visibility: clock.visibility }}
          submitLabel="Save clock"
          onSubmit={save}
          onCancel={() => setEditing(false)}
        />
      </li>
    )
  }

  const done = isComplete(clock)
  return (
    <li className="flex gap-3 rounded-md border border-surface-200 p-3 dark:border-surface-700" aria-label={clock.name}>
      <ClockFace clock={clock} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold text-surface-900 dark:text-surface-100">{clock.name}</p>
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-surface-600 dark:text-surface-300">
          {clockProgress(clock)}
          {done && <CompleteBadge />}
          {canManage && (
            <span className={`${BADGE} ${clock.visibility === 'gm' ? 'bg-surface-100 dark:bg-surface-700' : 'bg-primary-100 text-primary-800 dark:bg-primary-900/40 dark:text-primary-200'}`}>
              {clock.visibility === 'gm' ? 'GM only' : 'Everyone'}
            </span>
          )}
        </p>
        {clock.notes && <p className="whitespace-pre-wrap text-sm text-surface-700 dark:text-surface-300">{clock.notes}</p>}
        {canManage && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={BTN_SECONDARY} onClick={() => step(false)} disabled={clock.filled === (clock.direction === 'up' ? 0 : clock.segments)} aria-label={`Step ${clock.name} back`}>
              ← Back
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={() => step(true)} disabled={done} aria-label={`Tick ${clock.name}`}>
              Tick
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setEditing(true)}>Edit</button>
            {onPostToChat && (
              <button type="button" className={BTN_SECONDARY} onClick={() => void post()}>Post in chat</button>
            )}
            <button type="button" className={BTN_DANGER} onClick={() => setConfirmRemove(true)}>Remove</button>
          </div>
        )}
      </div>
      {confirmRemove && (
        <ConfirmDialog
          title={`Remove ${clock.name}?`}
          description="The clock is deleted. Posts that showed it keep only its name."
          confirmLabel="Remove"
          onConfirm={async () => {
            setConfirmRemove(false)
            try {
              await deleteClock(clock.id)
              clocks?.reload()
              addToast('Clock removed.', 'success')
            } catch (err) {
              fail(err, 'Could not remove the clock.')
            }
          }}
          onClose={() => setConfirmRemove(false)}
        />
      )}
    </li>
  )
}

/** The campaign's clocks: the GM creates and ticks them; players see shared ones. */
export function ClocksPanel({ isGM, isArchived, channelId, onPostToChat, onClose }: ClocksPanelProps) {
  const clocks = useClocks()
  const { addToast } = useToast()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [adding, setAdding] = useState(false)
  const canManage = isGM && !isArchived
  const need = clocks?.need

  useEffect(() => {
    need?.()
  }, [need])
  useEscapeToClose(() => {
    if (!adding) onClose()
  })
  useFocusTrap(dialogRef)

  const add = async (draft: ClockDraft) => {
    try {
      await addClock(channelId, draft, startingFill(draft))
      clocks?.reload()
      addToast('Clock added.', 'success')
      return true
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not add the clock.', 'error')
      return false
    }
  }

  const list = clocks?.clocks ?? []
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-surface-600 bg-opacity-75 sm:items-center dark:bg-surface-900 dark:bg-opacity-80">
      <div className="fixed inset-0" aria-hidden="true" onClick={() => !adding && onClose()} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ext-clocks-title"
        className="relative flex h-full w-full flex-col bg-white shadow-xl sm:h-[85vh] sm:max-w-3xl sm:rounded-lg dark:bg-surface-800"
      >
        <div className="flex items-center justify-between gap-2 border-b border-surface-100 px-4 py-3 dark:border-surface-700">
          <h2 id="ext-clocks-title" className="text-lg font-bold text-surface-900 dark:text-surface-100">Clocks</h2>
          <div className="flex items-center gap-2">
            {canManage && !adding && (
              <button type="button" className={BTN_PRIMARY} onClick={() => setAdding(true)}>+ New clock</button>
            )}
            <button type="button" onClick={onClose} className="p-1 text-surface-400 hover:text-surface-600 dark:hover:text-surface-200" aria-label="Close clocks">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {adding && <ClockForm initial={emptyDraft()} submitLabel="Add clock" onSubmit={add} onCancel={() => setAdding(false)} />}
          {clocks?.error ? (
            <div role="alert" className="flex items-center justify-between rounded bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
              <span>Couldn't load the clocks.</span>
              <button type="button" onClick={clocks.reload} className={BTN_SECONDARY}>Retry</button>
            </div>
          ) : !clocks || clocks.loading ? (
            <div className="h-24 animate-pulse rounded bg-surface-200 dark:bg-surface-700" aria-label="Loading clocks" />
          ) : list.length === 0 ? (
            <p className="py-8 text-center text-sm text-surface-500 dark:text-surface-400">
              {canManage
                ? 'No clocks yet. A clock tracks progress towards something (a ritual, an alarm, a deadline): add one and tick it as things happen.'
                : 'No clocks have been shared with you yet.'}
            </p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {list.map(c => (
                <ClockCard key={c.id} clock={c} canManage={canManage} onPostToChat={onPostToChat} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
