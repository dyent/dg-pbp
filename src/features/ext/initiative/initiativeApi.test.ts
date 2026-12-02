import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../../lib/supabase'
import {
  addInitiativeEntry,
  endInitiative,
  getInitiative,
  getInitiativeDice,
  initiativeRule,
  moveInitiativeEntry,
  nextInitiativeTurn,
  removeInitiativeEntry,
  rollInitiative,
  setInitiativeDice,
  startInitiative,
  updateInitiativeEntry,
} from './initiativeApi'

vi.mock('../../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }))

/** A query builder that records calls and answers `maybeSingle` with `result`. */
function mockFrom(result: { data?: unknown; error?: unknown }) {
  const calls: { method: string; args: unknown[] }[] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'is']) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args })
      return builder
    })
  }
  builder.maybeSingle = () => Promise.resolve({ data: result.data ?? null, error: result.error ?? null })
  vi.mocked(supabase.from).mockImplementation(((table: string) => {
    calls.push({ method: 'from', args: [table] })
    return builder
  }) as never)
  return calls
}

const rpcReturns = (data: unknown, error: unknown = null) => vi.mocked(supabase.rpc).mockResolvedValue({ data, error } as never)

describe('initiativeApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the room\'s tracker with its entries in order', async () => {
    const calls = mockFrom({
      data: {
        id: 'i1', round: 2, current_entry_id: 'e2',
        ext_initiative_entries: [
          { id: 'e2', character_id: null, name: 'Goon', value: 9, detail: null, sort_order: 1 },
          { id: 'e1', character_id: 'c1', name: 'Vex', value: 14, detail: '1d10 8 + REF 6', sort_order: 0 },
        ],
      },
    })
    const result = await getInitiative('ch1', 'room1')
    expect(result).toEqual({
      id: 'i1', round: 2, currentEntryId: 'e2',
      entries: [
        { id: 'e1', characterId: 'c1', name: 'Vex', value: 14, detail: '1d10 8 + REF 6' },
        { id: 'e2', characterId: null, name: 'Goon', value: 9, detail: null },
      ],
    })
    expect(calls).toContainEqual({ method: 'from', args: ['ext_initiative'] })
    expect(calls).toContainEqual({ method: 'eq', args: ['sub_channel_id', 'room1'] })
  })

  it('uses the main room when no room is open, and returns null when not running', async () => {
    const calls = mockFrom({ data: null })
    expect(await getInitiative('ch1', null)).toBeNull()
    expect(calls).toContainEqual({ method: 'is', args: ['sub_channel_id', null] })
    mockFrom({ data: { id: 'i1', round: 0, current_entry_id: null, ext_initiative_entries: null } })
    expect((await getInitiative('ch1', null))?.entries).toEqual([])
    mockFrom({ error: { message: 'boom' } })
    await expect(getInitiative('ch1', null)).rejects.toThrow('boom')
  })

  it('rolls for a character or a name and reads the result', async () => {
    rpcReturns({ value: 13, detail: '1d10 7 + REF 6' })
    expect(await rollInitiative('ch1', 'room1', { characterId: 'c1' }, 2)).toEqual({ value: 13, detail: '1d10 7 + REF 6' })
    expect(supabase.rpc).toHaveBeenCalledWith('ext_roll_initiative', { p_channel_id: 'ch1', p_sub_channel_id: 'room1', p_character_id: 'c1', p_name: null, p_bonus: 2 })
    rpcReturns(null)
    expect(await rollInitiative('ch1', null, { name: 'Goon' })).toEqual({ value: 0, detail: '' })
    expect(supabase.rpc).toHaveBeenLastCalledWith('ext_roll_initiative', { p_channel_id: 'ch1', p_sub_channel_id: null, p_character_id: null, p_name: 'Goon', p_bonus: 0 })
    rpcReturns(null, { message: 'Only the GM can do that.' })
    await expect(rollInitiative('ch1', null, { name: 'Goon' })).rejects.toThrow('Only the GM can do that.')
  })

  it('sends the GM\'s changes to the database functions', async () => {
    rpcReturns(null)
    await startInitiative('ch1', null)
    await addInitiativeEntry('ch1', 'room1', 'Goon', 12)
    await updateInitiativeEntry('e1', 'Goon 2', 8)
    await moveInitiativeEntry('e1', -1)
    await removeInitiativeEntry('e1')
    await nextInitiativeTurn('ch1', null)
    await endInitiative('ch1', null)
    await setInitiativeDice('ch1', '2d6')
    expect(vi.mocked(supabase.rpc).mock.calls).toEqual([
      ['ext_start_initiative', { p_channel_id: 'ch1', p_sub_channel_id: null }],
      ['ext_add_initiative_entry', { p_channel_id: 'ch1', p_sub_channel_id: 'room1', p_name: 'Goon', p_value: 12, p_character_id: null }],
      ['ext_update_initiative_entry', { p_entry_id: 'e1', p_name: 'Goon 2', p_value: 8 }],
      ['ext_move_initiative_entry', { p_entry_id: 'e1', p_direction: -1 }],
      ['ext_remove_initiative_entry', { p_entry_id: 'e1' }],
      ['ext_next_initiative_turn', { p_channel_id: 'ch1', p_sub_channel_id: null }],
      ['ext_end_initiative', { p_channel_id: 'ch1', p_sub_channel_id: null }],
      ['ext_set_initiative_dice', { p_channel_id: 'ch1', p_dice: '2d6' }],
    ])
  })

  it('reads the campaign\'s dice (1d20 by default) and describes each game\'s rule', async () => {
    mockFrom({ data: { dice: '2d6' } })
    expect(await getInitiativeDice('ch1')).toBe('2d6')
    mockFrom({ data: null })
    expect(await getInitiativeDice('ch1')).toBe('1d20')
    mockFrom({ error: { message: 'no' } })
    await expect(getInitiativeDice('ch1')).rejects.toThrow('no')
    expect(initiativeRule('cyberpunk_red', '1d20')).toBe('1d10 + REF')
    expect(initiativeRule('delta_green', '1d20')).toBe('DEX (no roll)')
    expect(initiativeRule('none', '2d6')).toBe('2d6')
  })
})
