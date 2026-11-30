import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../../../contexts/ToastContext'
import { useEscapeToClose } from '../../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../../hooks/useFocusTrap'
import { BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from '../characters/ui'

export interface RollChoice {
  modifier: number
  dv: number | null
  luck: number
  secret: boolean
}

export interface RollRequest {
  /** E.g. "Firearms 40%" or "Handgun (REF 7 + 6 = 13)". */
  title: string
  /** Delta Green: fixed steps (−40 … +40). Cyberpunk RED: a number in a range. */
  modifier: { kind: 'steps'; steps: number[] } | { kind: 'range'; min: number; max: number; label?: string } | { kind: 'none' }
  /** Offer an optional Difficulty Value (Cyberpunk RED checks). */
  dv?: boolean
  /** Luck points that may be spent (Cyberpunk RED checks); omitted = no Luck. */
  luckLeft?: number | null
  /** Short note under the title, e.g. "A failed roll ticks the skill's box." */
  hint?: string
  /** Starting values, e.g. from a chat shortcut ("DV 15 Handgun check"). */
  initial?: { modifier?: number; dv?: number | null }
  /** Rolls; resolves to a one-line summary for the toast. */
  roll: (choice: RollChoice) => Promise<string>
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
/** Keeps a typed modifier to an optional sign (+, - or −) and up to two digits. */
export const cleanSigned = (raw: string) => raw.replace(/[^\d+\-−]/g, '').replace(/^([+\-−]?)\D*(\d{0,2}).*$/, '$1$2')
/** "+2", "−3", "4" → 2, -3, 4; anything else → NaN. */
export const parseSigned = (text: string) => (/^[+\-−]?\d{1,2}$/.test(text) ? Number(text.replace('−', '-').replace('+', '')) : Number.NaN)
// The shared input style is full width; these boxes take the width they're given.
const NARROW_INPUT = INPUT.replace('w-full', '')
const STEP_BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-md border border-surface-300 text-base text-surface-700 hover:bg-surface-100 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-40 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700'

/**
 * The small window opened by a roll button on a sheet: modifier, optional DV
 * and Luck, a secret-roll box for the GM, then Roll. The roll itself happens
 * in the database and is posted in the chat.
 */
export function RollDialog({ request, isGM, onClose }: { request: RollRequest; isGM: boolean; onClose: () => void }) {
  const { addToast } = useToast()
  const panelRef = useRef<HTMLDivElement>(null)
  const ids = useId()
  const [modifier, setModifier] = useState(request.modifier.kind === 'range' ? signed(request.initial?.modifier ?? 0) : String(request.initial?.modifier ?? 0))
  const [dv, setDv] = useState(request.initial?.dv != null ? String(request.initial.dv) : '')
  const [luck, setLuck] = useState('0')
  const [secret, setSecret] = useState(false)
  const [busy, setBusy] = useState(false)
  useEscapeToClose(() => !busy && onClose())
  useFocusTrap(panelRef)

  const mod = request.modifier
  const modValue = mod.kind === 'range' ? parseSigned(modifier) : Number(modifier)
  const dvValue = dv.trim() === '' ? null : Number(dv)
  const luckValue = Number(luck || '0')
  const luckMax = request.luckLeft ?? 0
  const problem =
    mod.kind === 'range' && (!Number.isInteger(modValue) || modValue < mod.min || modValue > mod.max)
      ? `The ${mod.label?.toLowerCase() ?? 'modifier'} must be between ${mod.min} and ${mod.max}.`
      : dvValue !== null && (!Number.isInteger(dvValue) || dvValue < 1 || dvValue > 99)
        ? 'The DV must be between 1 and 99.'
        : request.luckLeft !== undefined && (!Number.isInteger(luckValue) || luckValue < 0 || luckValue > luckMax)
          ? `You can spend 0 to ${luckMax} Luck.`
          : null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (problem) return
    setBusy(true)
    try {
      const summary = await request.roll({
        modifier: mod.kind === 'none' ? 0 : modValue,
        dv: request.dv ? dvValue : null,
        luck: request.luckLeft !== undefined ? luckValue : 0,
        secret: isGM && secret,
      })
      addToast(summary, 'success')
      onClose()
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'The roll failed.', 'error')
      setBusy(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`}>
      <div className="fixed inset-0 bg-surface-600 bg-opacity-75 dark:bg-surface-900 dark:bg-opacity-80" aria-hidden="true" onClick={() => !busy && onClose()} />
      <div ref={panelRef} className="relative w-full max-w-sm rounded-lg bg-white p-5 shadow-xl dark:bg-surface-800">
        <h3 id={`${ids}-title`} className="text-lg font-bold text-surface-900 dark:text-surface-100">
          Roll {request.title}
        </h3>
        {request.hint && <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">{request.hint}</p>}
        <form onSubmit={e => void submit(e)} className="mt-4 space-y-3">
          {mod.kind === 'steps' && (
            <div>
              <label htmlFor={`${ids}-mod`} className={LABEL}>Modifier</label>
              <select id={`${ids}-mod`} value={modifier} onChange={e => setModifier(e.target.value)} className={`${INPUT} mt-1`}>
                {mod.steps.map(s => (
                  <option key={s} value={s}>{s === 0 ? 'None' : `${signed(s)}%`}</option>
                ))}
              </select>
            </div>
          )}
          {mod.kind === 'range' && (
            <div>
              <label htmlFor={`${ids}-mod`} className={LABEL}>{mod.label ?? 'Modifier'}</label>
              <div className="mt-1 flex items-center gap-1">
                <button type="button" className={STEP_BUTTON} aria-label={`Lower the ${(mod.label ?? 'modifier').toLowerCase()}`} disabled={!Number.isInteger(modValue) || modValue <= mod.min} onClick={() => setModifier(signed(Math.max(modValue - 1, mod.min)))}>
                  −
                </button>
                <input
                  id={`${ids}-mod`}
                  inputMode="numeric"
                  value={modifier}
                  onChange={e => setModifier(cleanSigned(e.target.value))}
                  onBlur={() => Number.isInteger(modValue) && setModifier(signed(modValue))}
                  className={`${NARROW_INPUT} w-16 text-center`}
                />
                <button type="button" className={STEP_BUTTON} aria-label={`Raise the ${(mod.label ?? 'modifier').toLowerCase()}`} disabled={!Number.isInteger(modValue) || modValue >= mod.max} onClick={() => setModifier(signed(Math.min(modValue + 1, mod.max)))}>
                  +
                </button>
              </div>
              <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">
                {mod.min < 0 ? 'Added to the roll: use − for a penalty, e.g. −2.' : 'Added to the d10 roll.'}
              </p>
            </div>
          )}
          {request.dv && (
            <div>
              <label htmlFor={`${ids}-dv`} className={LABEL}>DV (optional)</label>
              <input id={`${ids}-dv`} inputMode="numeric" placeholder="e.g. 15" value={dv} onChange={e => setDv(e.target.value.replace(/\D/g, '').slice(0, 2))} className={`${NARROW_INPUT} mt-1 w-24`} />
            </div>
          )}
          {request.luckLeft !== undefined && (
            <div>
              <label htmlFor={`${ids}-luck`} className={LABEL}>Spend Luck ({luckMax} left)</label>
              <input id={`${ids}-luck`} inputMode="numeric" value={luck} disabled={luckMax === 0} onChange={e => setLuck(e.target.value.replace(/\D/g, '').slice(0, 2))} className={`${NARROW_INPUT} mt-1 w-24`} />
            </div>
          )}
          {isGM && (
            <label className="flex items-center gap-2 text-sm text-surface-700 dark:text-surface-300">
              <input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)} />
              Secret roll (only you see it)
            </label>
          )}
          {problem && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{problem}</p>}
          <p className="text-xs text-surface-500 dark:text-surface-400">The result is posted in the room you're in.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className={BTN_PRIMARY} disabled={busy || problem !== null}>
              {busy ? 'Rolling…' : 'Roll'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}

/** A small "roll this" button, shown next to values on a sheet that can be rolled. */
export function RollButton({ label, onClick, className = '' }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Roll ${label}`}
      title={`Roll ${label}`}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-primary-600 hover:bg-primary-50 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:text-primary-400 dark:hover:bg-primary-900/40 ${className}`}
    >
      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="3" strokeWidth={2} />
        <circle cx="9" cy="8.5" r="1.4" fill="currentColor" />
        <circle cx="9" cy="12" r="1.4" fill="currentColor" />
        <circle cx="9" cy="15.5" r="1.4" fill="currentColor" />
        <circle cx="15" cy="8.5" r="1.4" fill="currentColor" />
        <circle cx="15" cy="12" r="1.4" fill="currentColor" />
        <circle cx="15" cy="15.5" r="1.4" fill="currentColor" />
      </svg>
    </button>
  )
}
