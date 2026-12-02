import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = { download: vi.fn(), upload: vi.fn() }
vi.mock('../../../lib/supabase', () => ({ supabase: { storage: { from: vi.fn(() => storage) } } }))

import { supabase } from '../../../lib/supabase'
import { TEMPLATE_BUCKET, downloadTemplate, templatePath, uploadTemplate } from './templateApi'

beforeEach(() => vi.clearAllMocks())

describe('templateApi', () => {
  it('downloads the blank sheet for a game system', async () => {
    storage.download.mockResolvedValue({ data: new Blob([new Uint8Array([1, 2])]), error: null })
    expect(await downloadTemplate('delta_green')).toEqual(new Uint8Array([1, 2]))
    expect(supabase.storage.from).toHaveBeenCalledWith(TEMPLATE_BUCKET)
    expect(storage.download).toHaveBeenCalledWith('delta_green.pdf')
  })

  it('returns null when none has been uploaded, and throws other errors', async () => {
    storage.download.mockResolvedValueOnce({ data: null, error: { message: 'Object not found' } })
    expect(await downloadTemplate('cyberpunk_red')).toBeNull()
    storage.download.mockResolvedValueOnce({ data: null, error: { message: 'x', status: 400 } })
    expect(await downloadTemplate('cyberpunk_red')).toBeNull()
    storage.download.mockResolvedValueOnce({ data: null, error: { message: 'x', statusCode: '404' } })
    expect(await downloadTemplate('cyberpunk_red')).toBeNull()
    storage.download.mockResolvedValueOnce({ data: null, error: { message: 'Server exploded', status: 500 } })
    await expect(downloadTemplate('cyberpunk_red')).rejects.toThrow('Server exploded')
  })

  it('uploads (or replaces) a blank sheet', async () => {
    storage.upload.mockResolvedValueOnce({ data: {}, error: null })
    const file = new Blob(['%PDF'])
    await uploadTemplate('cyberpunk_red', file)
    expect(storage.upload).toHaveBeenCalledWith('cyberpunk_red.pdf', file, { contentType: 'application/pdf', upsert: true })
    storage.upload.mockResolvedValueOnce({ data: null, error: { message: 'new row violates row-level security policy' } })
    await expect(uploadTemplate('delta_green', file)).rejects.toThrow()
    expect(templatePath('delta_green')).toBe('delta_green.pdf')
  })
})
