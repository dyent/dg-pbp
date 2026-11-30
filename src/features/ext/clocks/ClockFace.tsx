import { useEffect, type ReactNode } from 'react'
import { BADGE } from '../characters/ui'
import { clockIdFromHref, clockImage, clockProgress, isComplete, type Clock } from './clockModel'
import { useClocks } from './clocksContext'

/**
 * The hand-drawn clock picture. The drawings are dark lines on a transparent
 * background, so they sit on a light disc to stay readable in dark mode.
 */
export function ClockFace({ clock, size = 'h-24 w-24' }: { clock: Pick<Clock, 'name' | 'style' | 'segments' | 'filled' | 'direction'>; size?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white p-1 ring-1 ring-surface-200 dark:ring-surface-600 ${size}`}>
      <img
        src={clockImage(clock.style, clock.segments, clock.filled)}
        alt={`${clock.name}: ${clockProgress(clock)}`}
        className="h-full w-full object-contain"
        draggable={false}
      />
    </span>
  )
}

export function CompleteBadge() {
  return <span className={`${BADGE} bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200`}>Complete</span>
}

/**
 * A clock posted in the chat ("[Clock: name](clock:<id>)"), drawn live. Viewers
 * who can't see the clock (a GM-only clock, for players) get the plain text.
 */
export function ClockChip({ href, children }: { href: string; children: ReactNode }) {
  const clocks = useClocks()
  const id = clockIdFromHref(href)
  const need = clocks?.need
  useEffect(() => {
    if (id && need) need()
  }, [id, need])
  const clock = id ? clocks?.clocks.find(c => c.id === id) : undefined
  if (!clock) return <span>{children}</span>
  return (
    <span className="my-1 inline-flex max-w-full items-center gap-3 rounded-lg border border-surface-200 bg-white p-2 align-middle shadow-sm dark:border-surface-700 dark:bg-surface-800">
      <ClockFace clock={clock} size="h-16 w-16" />
      <span className="min-w-0">
        <span className="block font-semibold text-surface-900 dark:text-surface-100">{clock.name}</span>
        <span className="block text-sm text-surface-600 dark:text-surface-300">
          {clockProgress(clock)} {isComplete(clock) && <CompleteBadge />}
        </span>
      </span>
    </span>
  )
}
