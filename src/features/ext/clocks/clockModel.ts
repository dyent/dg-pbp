// Clocks (DECISIONS.md #57): a circle of 4, 6 or 8 segments the GM fills in
// (counting up) or empties (counting down). The pictures are the owner's
// hand-drawn set in public/ext-clocks/, one per number of filled segments.

export type ClockStyle = 'even' | 'split'
export type ClockDirection = 'up' | 'down'
export type ClockVisibility = 'gm' | 'players'

export interface Clock {
  id: string
  channelId: string
  name: string
  notes: string
  style: ClockStyle
  segments: 4 | 6 | 8
  /** Segments shaded now. */
  filled: number
  direction: ClockDirection
  visibility: ClockVisibility
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface ClockDraft {
  name: string
  notes: string
  style: ClockStyle
  segments: 4 | 6 | 8
  direction: ClockDirection
  visibility: ClockVisibility
}

/** The sizes the GM can pick, with the pictures that exist for them. */
export const CLOCK_SHAPES: { label: string; style: ClockStyle; segments: 4 | 6 | 8 }[] = [
  { label: '4 segments', style: 'even', segments: 4 },
  { label: '6 segments', style: 'even', segments: 6 },
  { label: '6 segments: three quarters and three slices', style: 'split', segments: 6 },
  { label: '8 segments', style: 'even', segments: 8 },
]

export const emptyDraft = (): ClockDraft => ({ name: '', notes: '', style: 'even', segments: 6, direction: 'up', visibility: 'gm' })

/** The picture for a clock with this many segments shaded. */
export function clockImage(style: ClockStyle, segments: number, filled: number): string {
  const shaded = Math.min(Math.max(Math.round(filled), 0), segments)
  return `/ext-clocks/${style}-${segments}-${shaded}.png`
}

/** A new clock starts empty when counting up and full when counting down. */
export const startingFill = (draft: Pick<ClockDraft, 'direction' | 'segments'>) => (draft.direction === 'down' ? draft.segments : 0)

/** Moves the clock one step on (true) or back (false), within its segments. */
export function stepClock(clock: Pick<Clock, 'filled' | 'segments' | 'direction'>, forward: boolean): number {
  const delta = (clock.direction === 'up') === forward ? 1 : -1
  return Math.min(Math.max(clock.filled + delta, 0), clock.segments)
}

/** Has the clock reached its end (full when counting up, empty when counting down)? */
export const isComplete = (clock: Pick<Clock, 'filled' | 'segments' | 'direction'>) =>
  clock.direction === 'up' ? clock.filled >= clock.segments : clock.filled <= 0

/** "3 of 6" when counting up, "4 left of 6" when counting down. */
export function clockProgress(clock: Pick<Clock, 'filled' | 'segments' | 'direction'>): string {
  return clock.direction === 'up' ? `${clock.filled} of ${clock.segments}` : `${clock.filled} left of ${clock.segments}`
}

/** Problem with a draft, or null when it can be saved. */
export function validateClock(draft: ClockDraft): string | null {
  if (!draft.name.trim()) return 'Give the clock a name.'
  if (draft.name.trim().length > 100) return 'The name is too long (100 characters maximum).'
  if (draft.notes.length > 1000) return 'The notes are too long (1000 characters maximum).'
  if (draft.style === 'split' && draft.segments !== 6) return 'The split clock has 6 segments.'
  return null
}

// ---------------------------------------------------------------------------
// Chat links: "[Clock: name](clock:<id>)" is drawn as the live clock
// ---------------------------------------------------------------------------

export const CLOCK_HREF = 'clock:'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isClockHref = (href: string | undefined): boolean => !!href && href.startsWith(CLOCK_HREF)

export function clockIdFromHref(href: string): string | null {
  const id = href.slice(CLOCK_HREF.length)
  return UUID.test(id) ? id : null
}

/** The chat text that shows a clock. */
export function clockChatText(clock: Pick<Clock, 'id' | 'name'>): string {
  const name = clock.name.replace(/[[\]\n]/g, ' ').trim()
  return `[Clock: ${name}](${CLOCK_HREF}${clock.id})`
}
