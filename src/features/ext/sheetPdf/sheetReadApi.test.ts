// cspell:words sheetscan
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = { upload: vi.fn(), remove: vi.fn() }
const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() }
vi.mock('../../../lib/supabase', () => ({
  supabase: { from: vi.fn(() => query), functions: { invoke: vi.fn() }, storage: { from: vi.fn(() => storage) } },
}))

import { supabase } from '../../../lib/supabase'
import { startSheetRead, waitForSheetRead } from './sheetReadApi'

const CHANNEL = '11111111-2222-3333-4444-555555555555'
const fields = [{ name: 'STR', tick: false, page: 1, x: 10, y: 20 }]

beforeEach(() => {
  vi.clearAllMocks()
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  storage.remove.mockResolvedValue({ data: null, error: null })
})

describe('startSheetRead', () => {
  it('uploads the scan and starts the read', async () => {
    storage.upload.mockResolvedValueOnce({ data: {}, error: null })
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({ data: { readId: 'r1' }, error: null } as never)
    const id = await startSheetRead({ channelId: CHANNEL, characterId: 'c1', system: 'delta_green', pdf: new Uint8Array([1]), fields })
    expect(id).toBe('r1')
    const path = storage.upload.mock.calls[0][0] as string
    expect(path).toMatch(new RegExp(`^${CHANNEL}/sheetscan-[0-9a-f-]{36}\\.pdf$`))
    expect(supabase.storage.from).toHaveBeenCalledWith('ext-sources')
    expect(supabase.functions.invoke).toHaveBeenCalledWith('ext-ai-sheet', {
      body: { channelId: CHANNEL, characterId: 'c1', system: 'delta_green', scanPath: path, fields },
    })
  })

  it('removes the upload when the server says no, and reports upload errors', async () => {
    storage.upload.mockResolvedValueOnce({ data: {}, error: null })
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'cap_reached', message: 'Cap reached.' }), { status: 402 }) },
    } as never)
    await expect(startSheetRead({ channelId: CHANNEL, characterId: 'c1', system: 'delta_green', pdf: new Uint8Array([1]), fields })).rejects.toThrow('Cap reached.')
    expect(storage.remove).toHaveBeenCalled()

    storage.upload.mockResolvedValueOnce({ data: {}, error: null })
    vi.mocked(supabase.functions.invoke).mockResolvedValueOnce({ data: {}, error: null } as never)
    await expect(startSheetRead({ channelId: CHANNEL, characterId: 'c1', system: 'delta_green', pdf: new Uint8Array([1]), fields })).rejects.toThrow('The read did not start.')

    storage.upload.mockResolvedValueOnce({ data: null, error: { message: 'Storage full' } })
    await expect(startSheetRead({ channelId: CHANNEL, characterId: 'c1', system: 'delta_green', pdf: new Uint8Array([1]), fields })).rejects.toThrow('Storage full')
  })
})

describe('waitForSheetRead', () => {
  it('waits until the read is done and returns its values', async () => {
    query.maybeSingle
      .mockResolvedValueOnce({ data: { status: 'running' }, error: null })
      .mockResolvedValueOnce({ data: { status: 'done', result: { values: { STR: '12' }, notes: ['n', 3] }, cost_usd: '0.04' }, error: null })
    expect(await waitForSheetRead('r1', 1)).toEqual({ values: { STR: '12' }, notes: ['n'], costUsd: 0.04 })
    expect(supabase.from).toHaveBeenCalledWith('ext_sheet_reads')
    expect(query.eq).toHaveBeenCalledWith('id', 'r1')
  })

  it('copes with an empty result', async () => {
    query.maybeSingle.mockResolvedValueOnce({ data: { status: 'done', result: null, cost_usd: null }, error: null })
    expect(await waitForSheetRead('r1', 1)).toEqual({ values: {}, notes: [], costUsd: 0 })
  })

  it('reports failures, missing reads, errors and timeouts', async () => {
    query.maybeSingle.mockResolvedValueOnce({ data: { status: 'failed', error: 'Claude declined.' }, error: null })
    await expect(waitForSheetRead('r1', 1)).rejects.toThrow('Claude declined.')
    query.maybeSingle.mockResolvedValueOnce({ data: { status: 'failed', error: null }, error: null })
    await expect(waitForSheetRead('r1', 1)).rejects.toThrow('The read failed.')
    query.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(waitForSheetRead('r1', 1)).rejects.toThrow('The read was not found.')
    query.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'Network down' } })
    await expect(waitForSheetRead('r1', 1)).rejects.toThrow('Network down')
    query.maybeSingle.mockResolvedValue({ data: { status: 'running' }, error: null })
    await expect(waitForSheetRead('r1', 1, 0)).rejects.toThrow('taking too long')
  })
})
