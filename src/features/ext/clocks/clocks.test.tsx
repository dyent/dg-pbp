import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import { supabase } from '../../../lib/supabase'
import { addClock, deleteClock, listClocks, updateClock } from './clockApi'
import { ClockChip } from './ClockFace'
import {
  clockChatText,
  clockIdFromHref,
  clockImage,
  clockProgress,
  isClockHref,
  isComplete,
  startingFill,
  stepClock,
  validateClock,
  emptyDraft,
  type Clock,
} from './clockModel'
import { ClocksEntry } from './ClocksEntry'
import { ClocksProvider } from './clocksContext'

vi.mock('../../../lib/supabase', () => ({ supabase: { from: vi.fn(), channel: vi.fn() } }))

const ID = '11111111-2222-3333-4444-555555555555'

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ID, channel_id: 'ch1', name: 'The ritual', notes: 'Chanting at midnight', style: 'even', segments: 6, filled: 2,
    direction: 'up', visibility: 'players', sort_order: 0, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z', ...overrides,
  }
}

/** A query builder that records calls and answers with `result`. */
function mockFrom(result: { data?: unknown; error?: unknown } = {}) {
  const calls: { method: string; args: unknown[] }[] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'order']) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args })
      return builder
    })
  }
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: result.data ?? null, error: result.error ?? null }).then(resolve)
  vi.mocked(supabase.from).mockImplementation(((table: string) => {
    calls.push({ method: 'from', args: [table] })
    return builder
  }) as never)
  return calls
}

function mockRealtime() {
  const handlers: Array<() => void> = []
  const channel = {
    on: vi.fn().mockImplementation((_e: string, _f: unknown, cb: () => void) => {
      handlers.push(cb)
      return channel
    }),
    subscribe: vi.fn().mockImplementation((cb: (status: string) => void) => {
      cb('SUBSCRIBED')
      return channel
    }),
    unsubscribe: vi.fn(),
  }
  vi.mocked(supabase.channel).mockReturnValue(channel as never)
  return handlers
}

const clock = (overrides: Partial<Clock> = {}): Clock => ({
  id: ID, channelId: 'ch1', name: 'The ritual', notes: '', style: 'even', segments: 6, filled: 2, direction: 'up',
  visibility: 'players', sortOrder: 0, createdAt: '', updatedAt: '', ...overrides,
})

describe('clockModel', () => {
  it('picks the picture for the filled segments', () => {
    expect(clockImage('even', 6, 2)).toBe('/ext-clocks/even-6-2.png')
    expect(clockImage('split', 6, 9)).toBe('/ext-clocks/split-6-6.png')
    expect(clockImage('even', 4, -1)).toBe('/ext-clocks/even-4-0.png')
  })

  it('counts up and down', () => {
    expect(startingFill({ direction: 'up', segments: 8 })).toBe(0)
    expect(startingFill({ direction: 'down', segments: 8 })).toBe(8)
    expect(stepClock(clock(), true)).toBe(3)
    expect(stepClock(clock({ filled: 6 }), true)).toBe(6)
    expect(stepClock(clock({ direction: 'down', filled: 4 }), true)).toBe(3)
    expect(stepClock(clock({ direction: 'down', filled: 6 }), false)).toBe(6)
    expect(stepClock(clock({ filled: 0 }), false)).toBe(0)
    expect(clockProgress(clock())).toBe('2 of 6')
    expect(clockProgress(clock({ direction: 'down', filled: 4 }))).toBe('4 left of 6')
    expect(isComplete(clock({ filled: 6 }))).toBe(true)
    expect(isComplete(clock({ direction: 'down', filled: 0 }))).toBe(true)
    expect(isComplete(clock())).toBe(false)
  })

  it('checks a new clock', () => {
    expect(validateClock(emptyDraft())).toBe('Give the clock a name.')
    expect(validateClock({ ...emptyDraft(), name: 'x'.repeat(101) })).toBe('The name is too long (100 characters maximum).')
    expect(validateClock({ ...emptyDraft(), name: 'A', notes: 'x'.repeat(1001) })).toBe('The notes are too long (1000 characters maximum).')
    expect(validateClock({ ...emptyDraft(), name: 'A', style: 'split', segments: 4 })).toBe('The split clock has 6 segments.')
    expect(validateClock({ ...emptyDraft(), name: 'A' })).toBeNull()
  })

  it('writes and reads chat links', () => {
    expect(clockChatText({ id: ID, name: 'The [old] ritual' })).toBe(`[Clock: The  old  ritual](clock:${ID})`)
    expect(isClockHref(`clock:${ID}`)).toBe(true)
    expect(isClockHref('roll:dg:SAN:0')).toBe(false)
    expect(isClockHref(undefined)).toBe(false)
    expect(clockIdFromHref(`clock:${ID}`)).toBe(ID)
    expect(clockIdFromHref('clock:nope')).toBeNull()
  })
})

describe('clockApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists, adds, changes and removes clocks', async () => {
    mockFrom({ data: [row(), row({ id: 'x', style: 'split', segments: 4, direction: 'down', visibility: 'gm' })] })
    const list = await listClocks('ch1')
    expect(list[0]).toMatchObject({ id: ID, name: 'The ritual', segments: 6, style: 'even', direction: 'up', visibility: 'players' })
    expect(list[1]).toMatchObject({ style: 'split', segments: 4, direction: 'down', visibility: 'gm' })
    let calls = mockFrom()
    await addClock('ch1', { ...emptyDraft(), name: '  Alarm ', direction: 'down' }, 6)
    expect(calls[1]).toEqual({ method: 'insert', args: [expect.objectContaining({ channel_id: 'ch1', name: 'Alarm', direction: 'down', filled: 6 })] })
    calls = mockFrom()
    await updateClock(ID, { filled: 3 })
    expect(calls.slice(1)).toEqual([{ method: 'update', args: [{ filled: 3 }] }, { method: 'eq', args: ['id', ID] }])
    calls = mockFrom()
    await deleteClock(ID)
    expect(calls.map(c => c.method)).toEqual(['from', 'delete', 'eq'])
    mockFrom({ error: { message: 'nope' } })
    await expect(listClocks('ch1')).rejects.toThrow('nope')
    await expect(addClock('ch1', { ...emptyDraft(), name: 'A' }, 0)).rejects.toThrow('nope')
    await expect(updateClock(ID, {})).rejects.toThrow('nope')
    await expect(deleteClock(ID)).rejects.toThrow('nope')
  })
})

function renderEntry(props: Partial<React.ComponentProps<typeof ClocksEntry>> = {}) {
  render(
    <ToastProvider>
      <ClocksProvider channelId="ch1">
        <ClocksEntry channelId="ch1" isGM isArchived={false} className="item" {...props} />
        <ClockChip href={`clock:${ID}`}>Clock: The ritual</ClockChip>
      </ClocksProvider>
    </ToastProvider>,
  )
}

describe('Clocks panel and chat clocks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRealtime()
  })

  it('draws a posted clock live, and loads nothing until a clock is needed', async () => {
    const handlers = mockRealtime()
    mockFrom({ data: [row()] })
    render(
      <ClocksProvider channelId="ch1">
        <ClockChip href={`clock:${ID}`}>Clock: The ritual</ClockChip>
        <ClockChip href="clock:bad">Clock: Broken</ClockChip>
      </ClocksProvider>,
    )
    expect(await screen.findByAltText('The ritual: 2 of 6')).toHaveAttribute('src', '/ext-clocks/even-6-2.png')
    expect(screen.getByText('Clock: Broken')).toBeInTheDocument()
    mockFrom({ data: [row({ filled: 6 })] })
    act(() => handlers[0]())
    expect(await screen.findByAltText('The ritual: 6 of 6')).toBeInTheDocument()
    expect(screen.getByText('Complete')).toBeInTheDocument()
  })

  it('shows plain text for a clock the viewer cannot see', async () => {
    mockFrom({ data: [] })
    render(
      <ClocksProvider channelId="ch1">
        <ClockChip href={`clock:${ID}`}>Clock: Secret</ClockChip>
      </ClocksProvider>,
    )
    await waitFor(() => expect(supabase.from).toHaveBeenCalled())
    expect(screen.getByText('Clock: Secret')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('lets the GM add, tick, step back, edit, post and remove clocks', async () => {
    mockFrom({ data: [] })
    const onPostToChat = vi.fn().mockResolvedValue(undefined)
    renderEntry({ onPostToChat })
    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }))
    expect(await screen.findByText(/No clocks yet/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ New clock' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add clock' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Give the clock a name.')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Alarm raised' } })
    fireEvent.change(screen.getByLabelText('Segments'), { target: { value: 'split-6' } })
    fireEvent.change(screen.getByLabelText('Counts'), { target: { value: 'down' } })
    fireEvent.change(screen.getByLabelText('Who sees it'), { target: { value: 'players' } })
    fireEvent.change(screen.getByLabelText('Notes (optional)'), { target: { value: 'Guards' } })
    let calls = mockFrom({ data: [row()] })
    fireEvent.click(screen.getByRole('button', { name: 'Add clock' }))
    await waitFor(() =>
      expect(calls.find(c => c.method === 'insert')?.args[0]).toMatchObject({
        name: 'Alarm raised', style: 'split', segments: 6, direction: 'down', visibility: 'players', notes: 'Guards', filled: 6,
      }),
    )
    const card = await screen.findByRole('listitem', { name: 'The ritual' })
    expect(within(card).getByText('Everyone')).toBeInTheDocument()

    calls = mockFrom({ data: [row()] })
    fireEvent.click(within(card).getByRole('button', { name: 'Tick The ritual' }))
    expect(within(card).getByText('3 of 6')).toBeInTheDocument()
    await waitFor(() => expect(calls).toContainEqual({ method: 'update', args: [{ filled: 3 }] }))
    fireEvent.click(within(card).getByRole('button', { name: 'Step The ritual back' }))
    await waitFor(() => expect(calls).toContainEqual({ method: 'update', args: [{ filled: 2 }] }))

    fireEvent.click(within(card).getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByLabelText('Segments'), { target: { value: 'even-4' } })
    fireEvent.change(screen.getByLabelText('Who sees it'), { target: { value: 'gm' } })
    calls = mockFrom({ data: [row()] })
    fireEvent.click(screen.getByRole('button', { name: 'Save clock' }))
    await waitFor(() =>
      expect(calls.find(c => c.method === 'update')?.args[0]).toMatchObject({ segments: 4, style: 'even', visibility: 'gm', filled: 2 }),
    )
    expect(await screen.findByText('Clock saved.')).toBeInTheDocument()

    const card2 = await screen.findByRole('listitem', { name: 'The ritual' })
    fireEvent.click(within(card2).getByRole('button', { name: 'Post in chat' }))
    await waitFor(() => expect(onPostToChat).toHaveBeenCalledWith(`[Clock: The ritual](clock:${ID})`))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }))
    const card3 = await screen.findByRole('listitem', { name: 'The ritual' })
    fireEvent.click(within(card3).getByRole('button', { name: 'Remove' }))
    calls = mockFrom({ data: [] })
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove The ritual?' })).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(calls.map(c => c.method)).toContain('delete'))
    expect(await screen.findByText('Clock removed.')).toBeInTheDocument()
  })

  it('reports failures and lets the GM retry', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFrom({ error: { message: 'down' } })
    renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }))
    expect(await screen.findByText("Couldn't load the clocks.")).toBeInTheDocument()
    mockFrom({ data: [row()] })
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    const card = await screen.findByRole('listitem', { name: 'The ritual' })
    mockFrom({ data: [row()], error: { message: 'locked' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Tick The ritual' }))
    expect(await screen.findByText('locked')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('shows players shared clocks without controls, kept up to date live', async () => {
    const handlers = mockRealtime()
    mockFrom({ data: [] })
    renderEntry({ isGM: false })
    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }))
    expect(await screen.findByText('No clocks have been shared with you yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ New clock' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close clocks' }))
    // The GM shares a clock: the live update reloads the list.
    mockFrom({ data: [row({ filled: 0, direction: 'down' })] })
    act(() => handlers[0]())
    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }))
    await waitFor(() => expect(screen.getAllByAltText('The ritual: 0 left of 6').length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: /Tick/ })).not.toBeInTheDocument()
  })
})
