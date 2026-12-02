// cspell:words sheetscan
// AI reading of scanned or photographed sheets (DECISIONS.md #61): upload the
// scan, ask the 'ext-ai-sheet' server function to read it, then wait for the
// answer in ext_sheet_reads. Server admin, in campaigns they GM, only.
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'
import { AiCallError, functionError } from '../ai/aiApi'
import type { FieldGuideEntry, FormValues } from './pdfForm'
import type { TemplateSystem } from './templateApi'

const SOURCES_BUCKET = 'ext-sources'
const POLL_MS = 3000
const GIVE_UP_MS = 6 * 60_000

export interface StartSheetRead {
  channelId: string
  characterId: string
  system: TemplateSystem
  pdf: Uint8Array
  fields: FieldGuideEntry[]
}

/** Uploads the scan and starts the read; returns its id. */
export async function startSheetRead({ channelId, characterId, system, pdf, fields }: StartSheetRead): Promise<string> {
  const scanPath = `${channelId}/sheetscan-${crypto.randomUUID()}.pdf`
  const { error: uploadError } = await supabase.storage
    .from(SOURCES_BUCKET)
    .upload(scanPath, new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false })
  if (uploadError) throw toError(uploadError)

  const { data, error } = await supabase.functions.invoke('ext-ai-sheet', { body: { channelId, characterId, system, scanPath, fields } })
  if (error) {
    await supabase.storage.from(SOURCES_BUCKET).remove([scanPath]).catch(() => undefined)
    throw await functionError(error)
  }
  const readId = (data as { readId?: unknown } | null)?.readId
  if (typeof readId !== 'string') throw new AiCallError('The read did not start.', 'error')
  return readId
}

export interface SheetReadResult {
  values: FormValues
  notes: string[]
  costUsd: number
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Waits until the read is done (or failed, or takes far too long). */
export async function waitForSheetRead(readId: string, pollMs = POLL_MS, giveUpMs = GIVE_UP_MS): Promise<SheetReadResult> {
  const until = Date.now() + giveUpMs
  for (;;) {
    const { data, error } = await supabase.from('ext_sheet_reads').select('status, result, error, cost_usd').eq('id', readId).maybeSingle()
    if (error) throw toError(error)
    if (!data) throw new AiCallError('The read was not found.', 'error')
    if (data.status === 'failed') throw new AiCallError(data.error ?? 'The read failed.', 'failed')
    if (data.status === 'done') {
      const result = (data.result ?? {}) as { values?: unknown; notes?: unknown }
      const values = result.values && typeof result.values === 'object' ? (result.values as FormValues) : {}
      const notes = Array.isArray(result.notes) ? result.notes.filter((n): n is string => typeof n === 'string') : []
      return { values, notes, costUsd: Number(data.cost_usd ?? 0) }
    }
    if (Date.now() >= until) throw new AiCallError('The read is taking too long. Try again later.', 'timeout')
    await sleep(pollMs)
  }
}
