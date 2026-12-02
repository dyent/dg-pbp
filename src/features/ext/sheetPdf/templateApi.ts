// The blank official sheets (DECISIONS.md #60): one private file per game
// system. Signed-in users download them; only the server admin uploads
// (the storage rules in 20261202120000_ext_sheet_templates.sql decide).
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'

export const TEMPLATE_BUCKET = 'ext-sheet-templates'
export type TemplateSystem = 'delta_green' | 'cyberpunk_red'
export const templatePath = (system: TemplateSystem) => `${system}.pdf`
export const TEMPLATE_MAX_BYTES = 10 * 1024 * 1024

/** The blank sheet, or null when none has been uploaded yet. */
export async function downloadTemplate(system: TemplateSystem): Promise<Uint8Array | null> {
  const { data, error } = await supabase.storage.from(TEMPLATE_BUCKET).download(templatePath(system))
  if (error) {
    const status = (error as { status?: number; statusCode?: string | number }).status ?? Number((error as { statusCode?: string | number }).statusCode)
    if (status === 400 || status === 404 || /not found/i.test(error.message)) return null
    throw toError(error)
  }
  return new Uint8Array(await data.arrayBuffer())
}

/** Server admin: upload (or replace) the blank sheet for a game system. */
export async function uploadTemplate(system: TemplateSystem, file: Blob): Promise<void> {
  const { error } = await supabase.storage
    .from(TEMPLATE_BUCKET)
    .upload(templatePath(system), file, { contentType: 'application/pdf', upsert: true })
  if (error) throw toError(error)
}
