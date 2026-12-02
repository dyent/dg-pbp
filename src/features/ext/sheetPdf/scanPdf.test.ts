// cspell:words recognises
import { PDFDocument } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isImage, photosToPdf } from './scanPdf'

// A JPEG header (start, 1×1 RGB frame, end): all pdf-lib reads, standing in for the canvas output.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9])

function fakeBrowser(width: number, height: number, blob: Blob | null = new Blob([JPEG])) {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.resolve({ width, height, close })))
  const ctx = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => ctx), toBlob: (cb: (b: Blob | null) => void) => cb(blob) }
  const create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'canvas' ? canvas : create(tag))) as typeof document.createElement)
  return { canvas, ctx, close }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('scanPdf', () => {
  it('recognises photos by type or name', () => {
    expect(isImage(new File([''], 'a.bin', { type: 'image/jpeg' }))).toBe(true)
    expect(isImage(new File([''], 'sheet.PNG'))).toBe(true)
    expect(isImage(new File([''], 'sheet.pdf', { type: 'application/pdf' }))).toBe(false)
  })

  it('shrinks big photos and puts each on its own page', async () => {
    const { canvas, ctx, close } = fakeBrowser(4800, 3600)
    const bytes = await photosToPdf([new File([''], '1.jpg'), new File([''], '2.jpg')])
    expect(canvas.width).toBe(2400)
    expect(canvas.height).toBe(1800)
    expect(ctx.drawImage).toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(2)
    const doc = await PDFDocument.load(new Uint8Array(bytes))
    expect(doc.getPageCount()).toBe(2)
    expect(doc.getPage(0).getSize()).toEqual({ width: 2400, height: 1800 })
  })

  it('keeps small photos as they are', async () => {
    const { canvas } = fakeBrowser(800, 1000)
    await photosToPdf([new File([''], '1.png')])
    expect([canvas.width, canvas.height]).toEqual([800, 1000])
  })

  it('says so when the browser cannot prepare photos', async () => {
    fakeBrowser(10, 10, null)
    await expect(photosToPdf([new File([''], '1.jpg')])).rejects.toThrow('cannot prepare photos')
    const { canvas } = fakeBrowser(10, 10)
    canvas.getContext.mockReturnValue(null as never)
    await expect(photosToPdf([new File([''], '1.jpg')])).rejects.toThrow('cannot prepare photos')
  })
})
