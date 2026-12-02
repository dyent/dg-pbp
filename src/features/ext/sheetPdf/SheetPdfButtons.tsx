// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
import { useRef, useState } from 'react'
import { useToast } from '../../../contexts/ToastContext'
import { useIsServerAdmin } from '../../../hooks/useIsServerAdmin'
import { BTN_PRIMARY, BTN_SECONDARY } from '../characters/ui'
import { type FormValues, type SheetOwner, type SheetPdfAdapter, fillForm, readFormValues } from './pdfForm'
import { TEMPLATE_MAX_BYTES, downloadTemplate, uploadTemplate } from './templateApi'

const IMPORT_MAX_BYTES = 20 * 1024 * 1024

/** Does a PDF's form look like this system's official sheet? */
export const looksLike = (values: FormValues, fingerprint: string[]) => fingerprint.every(name => name in values)

async function readPdf(file: File): Promise<FormValues> {
  return readFormValues(new Uint8Array(await file.arrayBuffer()))
}

/**
 * "Import PDF": reads a filled-in official sheet's form fields. The caller
 * opens the result in the sheet editor; nothing is saved until Save there.
 */
export function ImportPdfButton<S>({ adapter, onImported, disabled }: { adapter: SheetPdfAdapter<S>; onImported: (sheet: S, notes: string[]) => void; disabled?: boolean }) {
  const { addToast } = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const handle = async (file: File) => {
    if (file.size > IMPORT_MAX_BYTES) {
      addToast('That PDF is too big (20 MB maximum).', 'error')
      return
    }
    setBusy(true)
    try {
      const values = await readPdf(file)
      if (Object.keys(values).length === 0) {
        addToast('This PDF has no form fields to read. Import works with the official fillable sheet, filled in on a computer.', 'error')
        return
      }
      if (!looksLike(values, adapter.fingerprint)) {
        addToast(`This doesn't look like the official ${adapter.systemName} fillable sheet.`, 'error')
        return
      }
      const { sheet, notes } = adapter.read(values)
      onImported(sheet, notes)
    } catch {
      addToast("Couldn't read that PDF.", 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={BTN_SECONDARY} disabled={disabled || busy} onClick={() => input.current?.click()} title={`Fill this sheet from a filled-in official ${adapter.systemName} PDF`}>
        {busy ? 'Reading…' : 'Import PDF'}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only" tabIndex={-1}
        aria-label="PDF to import"
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void handle(file)
        }}
      />
    </>
  )
}

const fileName = (name: string, systemName: string) => `${(name.trim() || 'Character').replace(/[\\/:*?"<>|]+/g, '').slice(0, 80)} - ${systemName}.pdf`

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * "Export PDF": fills a copy of the blank official sheet (still editable) and
 * downloads it. Without a blank sheet on the server, the server admin is
 * offered an upload; everyone else is told to ask.
 */
export function ExportPdfButton<S>({ adapter, sheet, who }: { adapter: SheetPdfAdapter<S>; sheet: S; who: SheetOwner }) {
  const { addToast } = useToast()
  const { isServerAdmin } = useIsServerAdmin()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(false)

  const exportWith = async (template: Uint8Array) => {
    const { values, notes } = adapter.write(sheet, who)
    const { bytes, replaced } = await fillForm(template, values, adapter.splits)
    download(bytes, fileName(who.name, adapter.systemName))
    const extra = [...notes, ...(replaced ? ['Some characters the PDF font can\'t show became "?".'] : [])]
    addToast(extra.length ? `Exported. ${extra.join(' ')}` : 'Exported.', extra.length ? 'info' : 'success')
  }

  const run = async () => {
    setBusy(true)
    try {
      const template = await downloadTemplate(adapter.system)
      if (!template) {
        setMissing(true)
        return
      }
      await exportWith(template)
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Export failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const upload = async (file: File) => {
    if (file.size > TEMPLATE_MAX_BYTES) {
      addToast('That PDF is too big (10 MB maximum).', 'error')
      return
    }
    setBusy(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const values = await readFormValues(bytes)
      if (!looksLike(values, adapter.fingerprint)) {
        addToast(`That isn't the blank official ${adapter.systemName} fillable sheet.`, 'error')
        return
      }
      await uploadTemplate(adapter.system, file)
      setMissing(false)
      await exportWith(bytes)
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Upload failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void run()} title={`Download as the official ${adapter.systemName} sheet (editable PDF)`}>
        {busy ? 'Preparing…' : 'Export PDF'}
      </button>
      {missing && (
        <div role="status" className="basis-full rounded border border-surface-200 bg-surface-50 p-3 text-sm text-surface-700 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-300">
          {isServerAdmin ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>
                No blank {adapter.systemName} sheet on the server yet. Upload the official fillable PDF once; every campaign uses it. It's kept
                private.
              </span>
              <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => input.current?.click()}>
                Upload blank sheet
              </button>
              <input
                ref={input}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only" tabIndex={-1}
                aria-label="Blank sheet to upload"
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void upload(file)
                }}
              />
            </div>
          ) : (
            <span>PDF export isn't set up yet: the server admin needs to upload the blank {adapter.systemName} sheet.</span>
          )}
        </div>
      )}
    </>
  )
}
