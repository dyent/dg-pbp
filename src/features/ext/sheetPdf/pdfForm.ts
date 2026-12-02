// cspell:words acro Annot Annots Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
// Reading and filling fillable PDF character sheets (DECISIONS.md #60).
// Works on plain field-name → value maps so each game system's mapping
// (dg/sheet/dgPdf.ts, cpr/sheet/cprPdf.ts) stays testable without PDFs.
// pdf-lib is loaded on first use only.

/** A form's values: text for text boxes, true/false for tick boxes. */
export type FormValues = Record<string, string | boolean>

/**
 * One widget of a field that the official sheet wrongly shares with another
 * box (e.g. Cyberpunk RED's "Dance Total" also sits in the Pilot Sea Vehicle
 * row). Export moves it into a field of its own so the two can differ.
 */
export interface FieldSplit {
  field: string
  /** Bottom edge of the widget to move, in PDF points (±2). */
  y: number
  newName: string
}

/** Who the sheet belongs to (the name boxes aren't part of our sheet data). */
export interface SheetOwner {
  name: string
  aliases: string[]
}

/** How one game system's sheet maps to its official PDF. */
export interface SheetPdfAdapter<S> {
  system: 'delta_green' | 'cyberpunk_red'
  systemName: string
  /** Field names the official sheet has (to recognise it). */
  fingerprint: string[]
  read: (values: FormValues) => { sheet: S; notes: string[] }
  write: (sheet: S, who: SheetOwner) => { values: FormValues; notes: string[] }
  splits?: FieldSplit[]
}

export interface FillResult {
  bytes: Uint8Array
  /** Characters the PDF's font can't show, replaced with "?". */
  replaced: boolean
}

/** All form values in a PDF. An empty map means it isn't a fillable sheet. */
export async function readFormValues(bytes: ArrayBuffer | Uint8Array): Promise<FormValues> {
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown } = await import('pdf-lib')
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const values: FormValues = {}
  for (const field of doc.getForm().getFields()) {
    const name = field.getName()
    if (field instanceof PDFTextField) {
      // Some official sheets flag boxes as rich text, which pdf-lib won't read; plain text is what we want.
      if (field.isRichFormatted()) field.disableRichFormatting()
      values[name] = field.getText() ?? ''
    }
    else if (field instanceof PDFCheckBox) values[name] = field.isChecked()
    else if (field instanceof PDFDropdown) values[name] = field.getSelected().join(', ')
  }
  return values
}

/** One form box of a blank sheet, for the AI reader (#61): x and y are percent from the page's top-left. */
export interface FieldGuideEntry {
  name: string
  tick: boolean
  page: number
  x: number
  y: number
}

/** Every text and tick box of a blank sheet, with where its first box sits. */
export async function readFieldGuide(bytes: ArrayBuffer | Uint8Array): Promise<FieldGuideEntry[]> {
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown } = await import('pdf-lib')
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const pages = doc.getPages()
  const guide: FieldGuideEntry[] = []
  for (const field of doc.getForm().getFields()) {
    if (!(field instanceof PDFTextField || field instanceof PDFCheckBox || field instanceof PDFDropdown)) continue
    const widget = field.acroField.getWidgets()[0]
    let index = -1
    if (widget) {
      const pageRef = widget.P()
      if (pageRef) index = pages.findIndex(p => p.ref === pageRef)
      if (index < 0) {
        const ref = doc.context.getObjectRef(widget.dict)
        index = pages.findIndex(p => (ref ? p.node.Annots()?.asArray().includes(ref) : false) ?? false)
      }
    }
    index = Math.max(0, index)
    const page = pages[index]
    const rect = widget?.getRectangle()
    const { width, height } = page?.getSize() ?? { width: 1, height: 1 }
    guide.push({
      name: field.getName(),
      tick: field instanceof PDFCheckBox,
      page: index + 1,
      x: rect ? Math.round((rect.x / width) * 100) : 0,
      y: rect ? Math.round(((height - rect.y - rect.height) / height) * 100) : 0,
    })
  }
  return guide
}

/** The names of a PDF's form fields (to check an uploaded blank sheet). */
export async function readFieldNames(bytes: ArrayBuffer | Uint8Array): Promise<string[]> {
  return Object.keys(await readFormValues(bytes))
}

/**
 * Fills a copy of a blank sheet. The result stays editable (not flattened).
 * Unknown field names are skipped, so a slightly different printing still works.
 */
export async function fillForm(template: ArrayBuffer | Uint8Array, values: FormValues, splits: FieldSplit[] = []): Promise<FillResult> {
  const { PDFDocument, PDFTextField, PDFCheckBox, StandardFonts } = await import('pdf-lib')
  const doc = await PDFDocument.load(template, { ignoreEncryption: true })
  const form = doc.getForm()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = doc.getPages()

  for (const split of splits) {
    const field = form.getFieldMaybe(split.field)
    if (!(field instanceof PDFTextField)) continue
    const widgets = field.acroField.getWidgets()
    const idx = widgets.findIndex(w => Math.abs(w.getRectangle().y - split.y) <= 2)
    const kids = field.acroField.Kids()
    if (idx < 0 || !kids || widgets.length < 2) continue
    const widget = widgets[idx]
    const page = pages.find(p => p.ref === widget.P())
    if (!page) continue
    const ref = kids.get(idx)
    field.acroField.removeWidget(idx)
    page.node.removeAnnot(ref as Parameters<typeof page.node.removeAnnot>[0])
    const { x, y, width, height } = widget.getRectangle()
    const copy = form.createTextField(split.newName)
    copy.addToPage(page, { x, y, width, height, borderWidth: 0, backgroundColor: undefined, borderColor: undefined, font })
    const da = field.acroField.getDefaultAppearance()
    if (da) copy.acroField.setDefaultAppearance(da)
    copy.setAlignment(field.getAlignment())
  }

  for (const field of form.getFields()) {
    if (field instanceof PDFTextField && field.isRichFormatted()) field.disableRichFormatting()
  }

  let replaced = false
  const safe = (s: string) =>
    Array.from(s)
      .map(ch => {
        if (ch === '\n' || ch === '\r') return ch
        try {
          font.encodeText(ch)
          return ch
        } catch {
          replaced = true
          return '?'
        }
      })
      .join('')

  for (const [name, value] of Object.entries(values)) {
    const field = form.getFieldMaybe(name)
    if (field instanceof PDFTextField) {
      const text = typeof value === 'string' ? safe(value) : ''
      const max = field.getMaxLength()
      const fitted = max !== undefined ? text.slice(0, max) : text
      field.setText(fitted)
      shrinkToFit(field, fitted, font)
    } else if (field instanceof PDFCheckBox) {
      if (value === true) field.check()
      else field.uncheck()
    }
  }
  form.updateFieldAppearances(font)
  return { bytes: await doc.save(), replaced }
}

type TextField = import('pdf-lib').PDFTextField
type Font = import('pdf-lib').PDFFont

/** One-line boxes with a fixed text size: make long text smaller so it isn't cut off. */
function shrinkToFit(field: TextField, text: string, font: Font) {
  if (!text || field.isMultiline()) return
  const size = Number(/([\d.]+)\s+Tf/.exec(field.acroField.getDefaultAppearance() ?? '')?.[1] ?? 0)
  if (!size) return // 0 = the PDF viewer sizes it automatically
  const width = Math.min(...field.acroField.getWidgets().map(w => w.getRectangle().width)) - 4
  const needed = font.widthOfTextAtSize(text, size)
  if (needed > width) field.setFontSize(Math.max(4, Math.floor((size * width) / needed * 10) / 10))
}

// ---------------------------------------------------------------------------
// Small helpers the mappings share
// ---------------------------------------------------------------------------

/** Trimmed text of a field ('' when missing or a tick box). */
export const textOf = (v: FormValues, name: string): string => {
  const raw = v[name]
  return typeof raw === 'string' ? raw.trim() : ''
}

/** First whole number in a field ("45%" → 45), or null. */
export const numOf = (v: FormValues, name: string): number | null => {
  const m = /-?\d+/.exec(textOf(v, name).replace(/,/g, ''))
  return m ? Number(m[0]) : null
}

export const tickedOf = (v: FormValues, name: string): boolean => v[name] === true

export const numText = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n))

/**
 * Splits "Heading: text" blocks out of a notes box. Lines starting with one of
 * the headings (case-insensitive) start a block that runs to the next heading.
 * Returns the text before the first heading as `rest`.
 */
export function splitHeadings(text: string, headings: string[]): { rest: string; blocks: Record<string, string> } {
  const blocks: Record<string, string> = {}
  const rest: string[] = []
  let current: string | null = null
  const lower = headings.map(h => h.toLowerCase())
  for (const line of text.split(/\r?\n/)) {
    const hit = lower.findIndex(h => line.toLowerCase().startsWith(`${h}:`))
    if (hit >= 0) {
      current = headings[hit]
      const first = line.slice(headings[hit].length + 1).trim()
      blocks[current] = blocks[current] ? `${blocks[current]}\n${first}` : first
    } else if (current) {
      blocks[current] = `${blocks[current]}\n${line}`
    } else {
      rest.push(line)
    }
  }
  for (const k of Object.keys(blocks)) blocks[k] = blocks[k].trim()
  return { rest: rest.join('\n').trim(), blocks }
}

/** Joins "Heading: text" blocks after a notes text, skipping empty ones. */
export function joinHeadings(rest: string, blocks: [string, string][]): string {
  const parts = [rest.trim(), ...blocks.filter(([, t]) => t.trim()).map(([h, t]) => `${h}: ${t.trim()}`)]
  return parts.filter(Boolean).join('\n\n')
}
