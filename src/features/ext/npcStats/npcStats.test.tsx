// cspell:words cyberware Cyberarm
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import { supabase } from '../../../lib/supabase'
import { useAiStatus } from '../ai/useAiStatus'
import { BookStatsButton } from './BookStatsButton'
import { cprNpcFromBook, dgNpcFromBook, hasBookStats, readBookStats } from './npcStatsApi'

vi.mock('../../../lib/supabase', () => ({ supabase: { from: vi.fn(), functions: { invoke: vi.fn() } } }))
vi.mock('../ai/useAiStatus', () => ({ useAiStatus: vi.fn() }))

/** ext_character_fields query answering with `rows`. */
function mockFields(rows: unknown[] | null, error: unknown = null) {
  const builder: Record<string, unknown> = {}
  for (const m of ['select', 'eq']) builder[m] = vi.fn(() => builder)
  builder.limit = vi.fn(() => Promise.resolve({ data: rows, error }))
  vi.mocked(supabase.from).mockReturnValue(builder as never)
}

const allowed = (allowedToUse: boolean) =>
  vi.mocked(useAiStatus).mockReturnValue({
    status: { allowed: allowedToUse, isServerAdmin: allowedToUse, monthSpentUsd: 0.5, monthlyCapUsd: 10 },
    error: false,
    reload: vi.fn(),
  })

describe('npcStatsApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('knows whether an NPC has book stats', async () => {
    mockFields([{ body: 'STR 12' }])
    expect(await hasBookStats('c1')).toBe(true)
    expect(supabase.from).toHaveBeenCalledWith('ext_character_fields')
    mockFields([{ body: '  ' }])
    expect(await hasBookStats('c1')).toBe(false)
    mockFields(null)
    expect(await hasBookStats('c1')).toBe(false)
    mockFields(null, { message: 'no' })
    await expect(hasBookStats('c1')).rejects.toThrow('no')
  })

  it('asks the server function and reads its answer', async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: { answer: { hp: 5 }, costUsd: 0.0004 }, error: null } as never)
    expect(await readBookStats('ch1', 'c1')).toEqual({ answer: { hp: 5 }, costUsd: 0.0004 })
    expect(supabase.functions.invoke).toHaveBeenCalledWith('ext-ai-npc-stats', { body: { channelId: 'ch1', characterId: 'c1' } })
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: { answer: { hp: 5 } }, error: null } as never)
    expect((await readBookStats('ch1', 'c1')).costUsd).toBe(0)
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: null, error: null } as never)
    await expect(readBookStats('ch1', 'c1')).rejects.toThrow('No statistics came back.')
    const context = new Response(JSON.stringify({ code: 'cap_reached', message: 'Cap reached.' }), { status: 402 })
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: null, error: { context } } as never)
    await expect(readBookStats('ch1', 'c1')).rejects.toThrow('Cap reached.')
  })

  it('makes a Delta Green block, keeping book maxima only when they differ', () => {
    const { sheet, notes } = dgNpcFromBook({
      stats: { str: { score: 10, feature: 'Wiry' }, con: { score: 12, feature: '' }, pow: { score: 9, feature: '' }, dex: 'x' },
      hp: 11,
      wp: 12,
      san: 40,
      armor: 'Vest (3)',
      skills: 'Firearms 50%',
      attacks: 'Pistol 50%, 1d10',
      other: 'Cultist',
      notes: ['WP looks odd.', 4],
    })
    expect(sheet.stats.str).toEqual({ score: 10, feature: 'Wiry' })
    expect(sheet.stats.dex).toEqual({ score: null, feature: '' })
    expect(sheet.hp.maxOverride).toBeNull() // (10 + 12) / 2 = 11, same as the book
    expect(sheet.wp.maxOverride).toBe(12) // POW 9, the book says 12
    expect(sheet).toMatchObject({ format: 'npc', san: { current: 40 }, armor: 'Vest (3)', skills: 'Firearms 50%', attacks: 'Pistol 50%, 1d10', notes: 'Cultist' })
    expect(notes).toEqual(['WP looks odd.'])
    expect(dgNpcFromBook({}).sheet.stats.str.score).toBeNull()
  })

  it('makes a Cyberpunk RED block', () => {
    const { sheet, notes } = cprNpcFromBook({ stats: { body: 6, will: 4 }, hp: 35, headSp: 7, bodySp: null, cyberware: 'Cyberarm', other: 'Boss', notes: 'x' })
    expect(sheet.hp.maxOverride).toBeNull()
    expect(sheet.armor.head).toMatchObject({ sp: 7, spMax: 7 })
    expect(sheet.armor.body).toMatchObject({ sp: null, spMax: null })
    expect(sheet).toMatchObject({ format: 'cpr_npc', cyberware: 'Cyberarm', notes: 'Boss' })
    expect(notes).toEqual([])
    expect(cprNpcFromBook({ stats: null }).sheet.stats.ref).toBeNull()
  })
})

describe('BookStatsButton', () => {
  beforeEach(() => vi.clearAllMocks())

  const renderButton = (onRead = vi.fn()) => {
    render(
      <ToastProvider>
        <BookStatsButton channelId="ch1" characterId="c1" onRead={onRead} />
      </ToastProvider>,
    )
    return onRead
  }

  it('is hidden without AI access, or when the NPC has no book stats', async () => {
    allowed(false)
    mockFields([{ body: 'STR 12' }])
    const { unmount } = render(
      <ToastProvider>
        <BookStatsButton channelId="ch1" characterId="c1" onRead={vi.fn()} />
      </ToastProvider>,
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
    unmount()
    allowed(true)
    mockFields([])
    renderButton()
    await waitFor(() => expect(supabase.from).toHaveBeenCalled())
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('hides itself when the check fails', async () => {
    allowed(true)
    mockFields(null, { message: 'offline' })
    renderButton()
    await waitFor(() => expect(supabase.from).toHaveBeenCalled())
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('asks first, then reads and hands the answer over', async () => {
    allowed(true)
    mockFields([{ body: 'STR 12' }])
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: { answer: { hp: 5 }, costUsd: 0.0004 }, error: null } as never)
    const onRead = renderButton()
    fireEvent.click(await screen.findByRole('button', { name: 'From book stats' }))
    expect(screen.getByText(/spent this month: \$0.50 of \$10.00/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Make stat block' })).not.toBeInTheDocument()
    expect(supabase.functions.invoke).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'From book stats' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make stat block' }))
    await waitFor(() => expect(onRead).toHaveBeenCalledWith({ hp: 5 }))
    expect(await screen.findByText('Stat block read (cost $0.0004). Check it, then Save.')).toBeInTheDocument()
  })

  it('says why a read failed', async () => {
    allowed(true)
    mockFields([{ body: 'STR 12' }])
    const context = new Response(JSON.stringify({ code: 'unreadable', message: 'No statistics could be read from that text.' }), { status: 422 })
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: null, error: { context } } as never)
    const onRead = renderButton()
    fireEvent.click(await screen.findByRole('button', { name: 'From book stats' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make stat block' }))
    expect(await screen.findByText('No statistics could be read from that text.')).toBeInTheDocument()
    expect(onRead).not.toHaveBeenCalled()
  })
})
