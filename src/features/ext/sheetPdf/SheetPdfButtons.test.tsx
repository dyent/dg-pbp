// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import type { SheetPdfAdapter } from './pdfForm'

vi.mock('./pdfForm', async importOriginal => ({ ...(await importOriginal<typeof import('./pdfForm')>()), readFormValues: vi.fn(), fillForm: vi.fn(), readFieldGuide: vi.fn() }))
vi.mock('./templateApi', async importOriginal => ({ ...(await importOriginal<typeof import('./templateApi')>()), downloadTemplate: vi.fn(), uploadTemplate: vi.fn() }))
vi.mock('../../../hooks/useIsServerAdmin', () => ({ useIsServerAdmin: vi.fn() }))
vi.mock('../ai/aiApi', async importOriginal => ({ ...(await importOriginal<typeof import('../ai/aiApi')>()), getAiStatus: vi.fn() }))
vi.mock('./scanPdf', async importOriginal => ({ ...(await importOriginal<typeof import('./scanPdf')>()), photosToPdf: vi.fn() }))
vi.mock('./sheetReadApi', () => ({ startSheetRead: vi.fn(), waitForSheetRead: vi.fn() }))

import { ExportPdfButton, ImportPdfButton, looksLike } from './SheetPdfButtons'
import { fillForm, readFieldGuide, readFormValues } from './pdfForm'
import { getAiStatus } from '../ai/aiApi'
import { photosToPdf } from './scanPdf'
import { startSheetRead, waitForSheetRead } from './sheetReadApi'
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


describe('ImportPdfButton with AI (scans and photos)', () => {
  const ai = { channelId: 'ch1', characterId: 'c1' }
  const status = (allowed: boolean) => ({ allowed, isServerAdmin: allowed, monthSpentUsd: 0.5, monthlyCapUsd: 5 })
  const photo = (name = 'front.jpg', size = 10) => {
    const file = new File(['x'], name, { type: 'image/jpeg' })
    Object.defineProperty(file, 'size', { value: size })
    return file
  }
  const setup = () => {
    const onImported = vi.fn()
    render(
      <ToastProvider>
        <ImportPdfButton adapter={adapter} onImported={onImported} ai={ai} />
      </ToastProvider>,
    )
    return onImported
  }
  const chooseMany = (files: File[]) => fireEvent.change(screen.getByLabelText('PDF to import'), { target: { files } })

  beforeEach(() => {
    vi.mocked(getAiStatus).mockResolvedValue(status(true))
    vi.mocked(downloadTemplate).mockResolvedValue(new Uint8Array([9]))
    vi.mocked(readFieldGuide).mockResolvedValue([{ name: 'A', tick: false, page: 1, x: 1, y: 1 }])
    vi.mocked(photosToPdf).mockResolvedValue(new Uint8Array([7]))
    vi.mocked(startSheetRead).mockResolvedValue('r1')
    vi.mocked(waitForSheetRead).mockResolvedValue({ values: { A: 'Reyes' }, notes: ['STR could be 13.'], costUsd: 0.04 })
  })

  it('offers the server admin an AI read of photos, and opens the answer for checking', async () => {
    const onImported = setup()
    expect(screen.getByLabelText('PDF to import')).toHaveAttribute('accept', expect.stringContaining('image/jpeg'))
    const files = [photo('front.jpg'), photo('back.png')]
    chooseMany(files)
    expect(await screen.findByText(/Photos have no form boxes to read/)).toHaveTextContent('spent this month: $0.50 of $5.00')
    expect(startSheetRead).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Read with AI' }))
    await waitFor(() => expect(onImported).toHaveBeenCalled())
    expect(getAiStatus).toHaveBeenCalledWith('ch1')
    expect(photosToPdf).toHaveBeenCalledWith(files)
    expect(startSheetRead).toHaveBeenCalledWith({ channelId: 'ch1', characterId: 'c1', system: 'delta_green', pdf: new Uint8Array([7]), fields: [{ name: 'A', tick: false, page: 1, x: 1, y: 1 }] })
    expect(waitForSheetRead).toHaveBeenCalledWith('r1')
    expect(onImported).toHaveBeenCalledWith({ name: 'Reyes' }, [
      'Read by AI from photos (cost $0.04). Check every entry against the paper sheet before saving.',
      'STR could be 13.',
      'check it',
    ])
  })

  it('offers it for a scanned PDF too, and Cancel spends nothing', async () => {
    vi.mocked(readFormValues).mockResolvedValue({})
    const onImported = setup()
    choose('PDF to import', pdf())
    expect(await screen.findByText(/This PDF has no form boxes to read/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Read with AI' })).not.toBeInTheDocument()
    choose('PDF to import', pdf())
    fireEvent.click(await screen.findByRole('button', { name: 'Read with AI' }))
    await waitFor(() => expect(onImported).toHaveBeenCalledWith({ name: 'Reyes' }, expect.arrayContaining([expect.stringMatching(/^Read by AI from a scan/)])))
    expect(photosToPdf).not.toHaveBeenCalled()
    expect(vi.mocked(startSheetRead).mock.calls[0][0].pdf).toEqual(new Uint8Array(4))
  })

  it('tells everyone else that scans and photos need the fillable sheet', async () => {
    vi.mocked(getAiStatus).mockResolvedValue(status(false))
    setup()
    chooseMany([photo()])
    expect(await screen.findByText(/Photos can't be imported/)).toBeInTheDocument()
    vi.mocked(getAiStatus).mockRejectedValue(new Error('offline'))
    vi.mocked(readFormValues).mockResolvedValue({})
    choose('PDF to import', pdf())
    expect(await screen.findByText(/has no form fields to read/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Read with AI' })).not.toBeInTheDocument()
  })

  it('checks the files chosen', async () => {
    setup()
    chooseMany([photo(), pdf()])
    expect(await screen.findByText('Choose one PDF, or photos only.')).toBeInTheDocument()
    chooseMany([pdf(), pdf()])
    expect(await screen.findAllByText('Choose one PDF, or photos only.')).toHaveLength(2)
    chooseMany(Array.from({ length: 7 }, () => photo()))
    expect(await screen.findByText('Choose at most 6 photos.')).toBeInTheDocument()
    chooseMany([photo('big.jpg', 31 * 1024 * 1024)])
    expect(await screen.findByText('One of those photos is too big (30 MB maximum).')).toBeInTheDocument()
    expect(getAiStatus).not.toHaveBeenCalled()
  })

  it('needs the blank sheet, and reports problems', async () => {
    const onImported = setup()
    const run = async () => {
      chooseMany([photo()])
      fireEvent.click(await screen.findByRole('button', { name: 'Read with AI' }))
    }
    vi.mocked(downloadTemplate).mockResolvedValueOnce(null)
    await run()
    expect(await screen.findByText(/Upload the blank Delta Green sheet first/)).toBeInTheDocument()
    vi.mocked(photosToPdf).mockResolvedValueOnce(new Uint8Array(21 * 1024 * 1024))
    await run()
    expect(await screen.findByText(/too big to send/)).toBeInTheDocument()
    vi.mocked(waitForSheetRead).mockRejectedValueOnce(new Error('Claude declined to read this sheet.'))
    await run()
    expect(await screen.findByText('Claude declined to read this sheet.')).toBeInTheDocument()
    vi.mocked(startSheetRead).mockRejectedValueOnce('odd')
    await run()
    expect(await screen.findByText('The AI read failed.')).toBeInTheDocument()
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
