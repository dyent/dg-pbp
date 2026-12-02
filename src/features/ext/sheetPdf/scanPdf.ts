// Photos of a paper sheet → one PDF (a page per photo) for the AI reader
// (DECISIONS.md #61). Photos are shrunk first: phone pictures are far larger
// than Claude needs, and smaller uploads are cheaper and faster.

const MAX_SIDE = 2400
const QUALITY = 0.85

export const isImage = (file: File) => /^image\/(jpeg|png)$/.test(file.type) || /\.(jpe?g|png)$/i.test(file.name)

/** One photo as JPEG bytes, longest side at most 2400 pixels. */
async function shrink(file: File): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot prepare photos.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
  if (!blob) throw new Error('This browser cannot prepare photos.')
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
}

/** The photos, in the order given, as pages of one PDF. */
export async function photosToPdf(files: File[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  for (const file of files) {
    const { bytes, width, height } = await shrink(file)
    const image = await doc.embedJpg(bytes)
    doc.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height })
  }
  return doc.save()
}
