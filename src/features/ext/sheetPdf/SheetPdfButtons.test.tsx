// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import type { SheetPdfAdapter } from './pdfForm'

vi.mock('./pdfForm', async importOriginal => ({ ...(await importOriginal<typeof import('./pdfForm')>()), readFormValues: vi.fn(), fillForm: vi.fn() }))
vi.mock('./templateApi', async importOriginal => ({ ...(await importOriginal<typeof import('./templateApi')>()), downloadTemplate: vi.fn(), uploadTemplate: vi.fn() }))
vi.mock('../../../hooks/useIsServerAdmin', () => ({ useIsServerAdmin: vi.fn() }))

import { ExportPdfButton, ImportPdfButton, looksLike } from './SheetPdfButtons'
import { fillForm, readFormValues } from './pdfForm'
import { downloadTemplate, uploadTemplate } from './templateApi'
import { useIsServerAdmin } from '../../../hooks/useIsServerAdmin'

type Sheet = { name: string }
const adapter: SheetPdfAdapter<Sheet> = {
  system: 'delta_green',
  systemName: 'Delta Green',
  fingerprint: ['A', 'B'],
  read: v => ({ sheet: { name: String(v.A) }, notes: ['check it'] }),
  write: (sheet, who) => ({ values: { A: sheet.name, B: who.name }, notes: [] }),
}

const pdf = (size = 10) => {
  const file = new File(['%PDF'], 'sheet.pdf', { type: 'application/pdf' })
  Object.defineProperty(file, 'size', { value: size })
  Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(new ArrayBuffer(4)) })
  return file
}

const choose = (label: string, file: File) => fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: false } as ReturnType<typeof useIsServerAdmin>)
})

describe('ImportPdfButton', () => {
  const setup = () => {
    const onImported = vi.fn()
    render(
      <ToastProvider>
        <ImportPdfButton adapter={adapter} onImported={onImported} />
      </ToastProvider>,
    )
    return onImported
  }

  it('reads a filled official sheet and hands it over with its notes', async () => {
    vi.mocked(readFormValues).mockResolvedValue({ A: 'Reyes', B: '' })
    const onImported = setup()
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Import PDF' }))
    expect(click).toHaveBeenCalled()
    click.mockRestore()
    choose('PDF to import', pdf())
    await waitFor(() => expect(onImported).toHaveBeenCalledWith({ name: 'Reyes' }, ['check it']))
  })

  it('explains PDFs it cannot use', async () => {
    const onImported = setup()
    vi.mocked(readFormValues).mockResolvedValueOnce({})
    choose('PDF to import', pdf())
    expect(await screen.findByText(/has no form fields to read/)).toBeInTheDocument()
    vi.mocked(readFormValues).mockResolvedValueOnce({ A: 'x' })
    choose('PDF to import', pdf())
    expect(await screen.findByText("This doesn't look like the official Delta Green fillable sheet.")).toBeInTheDocument()
    vi.mocked(readFormValues).mockRejectedValueOnce(new Error('broken'))
    choose('PDF to import', pdf())
    expect(await screen.findByText("Couldn't read that PDF.")).toBeInTheDocument()
    choose('PDF to import', pdf(30 * 1024 * 1024))
    expect(await screen.findByText('That PDF is too big (20 MB maximum).')).toBeInTheDocument()
    expect(onImported).not.toHaveBeenCalled()
  })
})

describe('ExportPdfButton', () => {
  let downloads: { name: string; href: string }[]
  beforeEach(() => {
    downloads = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ name: this.download, href: this.href })
    })
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
  })

  const setup = () =>
    render(
      <ToastProvider>
        <ExportPdfButton adapter={adapter} sheet={{ name: 'Reyes' }} who={{ name: 'Agent: Reyes', aliases: [] }} />
      </ToastProvider>,
    )

  it('fills the blank sheet and downloads it', async () => {
    vi.mocked(downloadTemplate).mockResolvedValue(new Uint8Array([1]))
    vi.mocked(fillForm).mockResolvedValue({ bytes: new Uint8Array([2]), replaced: false })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    expect(await screen.findByText('Exported.')).toBeInTheDocument()
    expect(fillForm).toHaveBeenCalledWith(new Uint8Array([1]), { A: 'Reyes', B: 'Agent: Reyes' }, undefined)
    expect(downloads).toEqual([{ name: 'Agent Reyes - Delta Green.pdf', href: 'blob:x' }])
  })

  it('says what did not fit or could not be shown', async () => {
    vi.mocked(downloadTemplate).mockResolvedValue(new Uint8Array([1]))
    vi.mocked(fillForm).mockResolvedValue({ bytes: new Uint8Array([2]), replaced: true })
    render(
      <ToastProvider>
        <ExportPdfButton adapter={{ ...adapter, write: () => ({ values: {}, notes: ['Too many Bonds.'] }) }} sheet={{ name: '' }} who={{ name: ' ', aliases: [] }} />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    expect(await screen.findByText(/Exported\. Too many Bonds\. Some characters/)).toBeInTheDocument()
    expect(downloads[0].name).toBe('Character - Delta Green.pdf')
  })

  it('tells players when no blank sheet has been uploaded', async () => {
    vi.mocked(downloadTemplate).mockResolvedValue(null)
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    expect(await screen.findByText(/the server admin needs to upload the blank Delta Green sheet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload blank sheet' })).not.toBeInTheDocument()
  })

  it('lets the server admin upload the blank sheet, checking it first', async () => {
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: true } as ReturnType<typeof useIsServerAdmin>)
    vi.mocked(downloadTemplate).mockResolvedValue(null)
    vi.mocked(fillForm).mockResolvedValue({ bytes: new Uint8Array([2]), replaced: false })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    expect(await screen.findByRole('button', { name: 'Upload blank sheet' })).toBeInTheDocument()

    vi.mocked(readFormValues).mockResolvedValueOnce({ A: '' })
    choose('Blank sheet to upload', pdf())
    expect(await screen.findByText("That isn't the blank official Delta Green fillable sheet.")).toBeInTheDocument()
    choose('Blank sheet to upload', pdf(11 * 1024 * 1024))
    expect(await screen.findByText('That PDF is too big (10 MB maximum).')).toBeInTheDocument()
    expect(uploadTemplate).not.toHaveBeenCalled()

    vi.mocked(readFormValues).mockResolvedValueOnce({ A: '', B: '' })
    const file = pdf()
    choose('Blank sheet to upload', file)
    await waitFor(() => expect(uploadTemplate).toHaveBeenCalledWith('delta_green', file))
    expect(await screen.findByText('Exported.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload blank sheet' })).not.toBeInTheDocument()
  })

  it('reports failures', async () => {
    vi.mocked(downloadTemplate).mockRejectedValueOnce(new Error('Network down'))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    expect(await screen.findByText('Network down')).toBeInTheDocument()
  })

  it('reports a failed upload', async () => {
    vi.mocked(useIsServerAdmin).mockReturnValue({ isServerAdmin: true } as ReturnType<typeof useIsServerAdmin>)
    vi.mocked(downloadTemplate).mockResolvedValue(null)
    vi.mocked(readFormValues).mockResolvedValueOnce({ A: '', B: '' })
    vi.mocked(uploadTemplate).mockRejectedValueOnce(new Error('Not allowed'))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    await screen.findByRole('button', { name: 'Upload blank sheet' })
    choose('Blank sheet to upload', pdf())
    expect(await screen.findByText('Not allowed')).toBeInTheDocument()
  })
})

describe('looksLike', () => {
  it('needs every fingerprint field', () => {
    expect(looksLike({ A: '', B: true }, ['A', 'B'])).toBe(true)
    expect(looksLike({ A: '' }, ['A', 'B'])).toBe(false)
  })
})
