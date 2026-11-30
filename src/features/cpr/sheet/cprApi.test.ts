import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../../lib/supabase'
import * as api from './cprApi'
import { newCprSheet } from './cprModel'
import { useCprSheet, withQuickValue } from './useCprSheet'

vi.mock('../../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }))

function mockFrom(result: { error?: unknown } = {}) {
  const calls: { method: string; args: unknown[] }[] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['insert', 'update', 'delete', 'eq']) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args })
      return builder
    })
  }
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: result.error ?? null }).then(resolve)
  vi.mocked(supabase.from).mockImplementation(((table: string) => {
    calls.push({ method: 'from', args: [table] })
    return builder
  }) as never)
  return calls
}

const readRow = {
  character_id: 'c1',
  data: { format: 'cpr' },
  updated_at: '2026-11-30T10:00:00Z',
  updated_by: 'u1',
  hp_max_calc: 45,
  seriously_wounded_calc: 23,
  death_save_calc: 6,
  humanity_max_calc: 50,
}

describe('cprApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads a sheet with the database-calculated values', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [readRow], error: null } as never)
    const row = await api.getCprSheet('c1')
    expect(supabase.rpc).toHaveBeenCalledWith('cpr_get_sheet', { p_character_id: 'c1' })
    expect(row).toEqual({
      characterId: 'c1',
      data: { format: 'cpr' },
      calc: { hpMax: 45, seriouslyWounded: 23, deathSave: 6, humanityMax: 50 },
      updatedAt: '2026-11-30T10:00:00Z',
      updatedBy: 'u1',
    })
  })

  it('returns null when there is no sheet, and fills gaps in a row', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [], error: null } as never)
    expect(await api.getCprSheet('c1')).toBeNull()
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never)
    expect(await api.getCprSheet('c1')).toBeNull()
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [{ ...readRow, character_id: null, updated_at: null }], error: null } as never)
    expect(await api.getCprSheet('c9')).toMatchObject({ characterId: 'c9', updatedAt: '' })
  })

  it('reports read errors', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'down' } } as never)
    await expect(api.getCprSheet('c1')).rejects.toThrow('down')
  })

  it('creates, saves and removes sheets', async () => {
    const sheet = newCprSheet()
    let calls = mockFrom()
    await api.createCprSheet('c1', 'ch1', sheet)
    expect(calls).toEqual([
      { method: 'from', args: ['cpr_character_sheets'] },
      { method: 'insert', args: [{ character_id: 'c1', channel_id: 'ch1', data: sheet }] },
    ])
    calls = mockFrom()
    await api.saveCprSheet('c1', sheet)
    expect(calls.slice(1)).toEqual([
      { method: 'update', args: [{ data: sheet }] },
      { method: 'eq', args: ['character_id', 'c1'] },
    ])
    calls = mockFrom()
    await api.deleteCprSheet('c1')
    expect(calls.map(c => c.method)).toEqual(['from', 'delete', 'eq'])
    mockFrom({ error: { message: 'nope' } })
    await expect(api.saveCprSheet('c1', sheet)).rejects.toThrow('nope')
  })

  it('changes one quick value', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never)
    await api.setCprValue('c1', 'body_sp', 7)
    expect(supabase.rpc).toHaveBeenCalledWith('cpr_set_value', { p_character_id: 'c1', p_key: 'body_sp', p_value: 7 })
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'no' } } as never)
    await expect(api.setCprValue('c1', 'hp', 1)).rejects.toThrow('no')
  })
})

describe('withQuickValue', () => {
  it('replaces just one value, like the database function', () => {
    expect(withQuickValue({ hp: { current: 5, maxOverride: 40 }, eddies: 9 }, 'hp', 3)).toEqual({ hp: { current: 3, maxOverride: 40 }, eddies: 9 })
    expect(withQuickValue({}, 'luck', 2)).toEqual({ luck: { current: 2 } })
    expect(withQuickValue(null, 'head_sp', 4)).toEqual({ armor: { head: { sp: 4 } } })
    expect(withQuickValue({ armor: { body: { name: 'Jack', sp: 11 }, notes: 'x' } }, 'body_sp', 10)).toEqual({
      armor: { body: { name: 'Jack', sp: 10 }, notes: 'x' },
    })
  })
})

describe('useCprSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads, reloads and saves quick values straight away', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [readRow], error: null } as never)
    const { result } = renderHook(() => useCprSheet('c1', 'ch1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.row?.calc.hpMax).toBe(45)
    await act(async () => {
      await result.current.setValue('hp', 20)
    })
    expect(result.current.row?.data).toEqual({ format: 'cpr', hp: { current: 20 } })
    expect(supabase.rpc).toHaveBeenLastCalledWith('cpr_set_value', { p_character_id: 'c1', p_key: 'hp', p_value: 20 })
    act(() => result.current.reload())
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledTimes(3))
  })

  it('reports a load failure', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'down' } } as never)
    const { result } = renderHook(() => useCprSheet('c1', 'ch1'))
    await waitFor(() => expect(result.current.error?.message).toBe('down'))
    spy.mockRestore()
  })

  it('passes writes through to the database calls', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [], error: null } as never)
    const calls = mockFrom()
    const { result } = renderHook(() => useCprSheet('c1', 'ch1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await result.current.create(newCprSheet())
    await result.current.save(newCprSheet())
    await result.current.remove()
    expect(calls.filter(c => c.method !== 'from' && c.method !== 'eq').map(c => c.method)).toEqual(['insert', 'update', 'delete'])
  })
})
