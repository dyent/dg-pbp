// cspell:words sheetscan
// AI reading of scanned or photographed character sheets (DECISIONS.md #61):
// the request we send Claude, the answer format and the checks on what comes
// back. Pure: no imports and no IO, so it runs under vitest as well as in Deno.
//
// The browser sends a "field guide" made from the blank official sheet the
// server admin uploaded for PDF export (#60): every form box's name, whether it
// is a tick box, and where it sits. Claude answers with box names and values,
// exactly as if it had filled in the fillable PDF, so the app's existing
// PDF-import mapping turns the answer into a sheet.

export const SHEET_SYSTEMS = { delta_green: 'Delta Green', cyberpunk_red: 'Cyberpunk RED' } as const
export type SheetSystem = keyof typeof SHEET_SYSTEMS

/** Uploads larger than this are refused (Claude accepts up to 32 MB per request). */
export const MAX_SCAN_BYTES = 20 * 1024 * 1024
const MAX_GUIDE_FIELDS = 1500
const MAX_NAME_LENGTH = 100
const MAX_VALUE_LENGTH = 4000

/** One form box of the blank official sheet; x and y are percent from the page's top-left. */
export interface GuideField {
  name: string
  tick: boolean
  page: number
  x: number
  y: number
}

export const SHEET_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['fields', 'notes'],
  properties: {
    fields: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'value'],
        properties: { name: { type: 'string' }, value: { type: 'string' } },
      },
    },
    notes: { type: 'array', items: { type: 'string' } },
  },
} as const

export const SHEET_SYSTEM_PROMPT = `You read a filled-in tabletop role-playing game character sheet from a scan or photos and copy it into the fillable version of the same official sheet.

You are given the scan and a list of the fillable sheet's form boxes: each box's name, whether it is a tick box, and where it sits on the official sheet (page, and percent from the left and from the top). The scan may be crooked, cropped, photographed at an angle or in a different order; match boxes by their printed labels and layout, not by exact position.

Rules:
- Answer only with boxes from the list, using their names exactly.
- Copy what is written, as written. Do not calculate, correct, complete or invent anything. Leave out boxes that are blank on the scan.
- Text boxes: the text written in that box. Numbers as digits only (e.g. "45", not "45%").
- Tick boxes: "yes" when ticked, crossed or filled in. Leave out unticked ones.
- Where several boxes together hold one list (skills, bonds, weapons, gear), keep each entry on its own row, in the order written.
- If handwriting is unclear, give your best reading and add a short note naming the box and what it might be. Also note anything written on the sheet that no box can hold.
- Notes are for the game master, in plain English, one short sentence each. No notes if everything was clear.`

/** Checks the browser's field guide; returns the clean list, or a problem to report. */
export function readGuide(input: unknown): { guide: GuideField[] } | { problem: string } {
  if (!Array.isArray(input) || input.length === 0) return { problem: 'The blank sheet\'s boxes were not sent.' }
  if (input.length > MAX_GUIDE_FIELDS) return { problem: 'The blank sheet has too many boxes.' }
  const guide: GuideField[] = []
  const seen = new Set<string>()
  for (const raw of input) {
    const f = raw as Partial<GuideField> | null
    const name = typeof f?.name === 'string' ? f.name : ''
    if (!name || name.length > MAX_NAME_LENGTH || seen.has(name)) return { problem: 'The blank sheet\'s box list is not valid.' }
    seen.add(name)
    const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0)
    guide.push({ name, tick: f?.tick === true, page: Math.max(1, num(f?.page, 99)), x: num(f?.x, 100), y: num(f?.y, 100) })
  }
  return { guide }
}

/** The user message: which sheet, and its boxes in reading order. */
export function buildSheetText(system: SheetSystem, guide: GuideField[]): string {
  const sorted = [...guide].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
  const lines = sorted.map(f => `${f.name}\t${f.tick ? 'tick' : 'text'}\tp${f.page} x${f.x} y${f.y}`)
  return [
    `This is the official ${SHEET_SYSTEMS[system]} character sheet, filled in by hand or printed and scanned.`,
    'Boxes of the fillable sheet (name, type, page and position):',
    lines.join('\n'),
  ].join('\n\n')
}

/** Claude's answer as form values, keeping only known boxes. */
export function normaliseSheetAnswer(answer: unknown, guide: GuideField[]): { values: Record<string, string | boolean>; notes: string[] } {
  const byName = new Map(guide.map(f => [f.name, f]))
  const values: Record<string, string | boolean> = {}
  const a = (answer ?? {}) as { fields?: unknown; notes?: unknown }
  for (const raw of Array.isArray(a.fields) ? a.fields : []) {
    const item = raw as { name?: unknown; value?: unknown } | null
    const field = typeof item?.name === 'string' ? byName.get(item.name) : undefined
    const value = typeof item?.value === 'string' ? item.value.trim() : ''
    if (!field || !value) continue
    values[field.name] = field.tick ? /^(yes|true|x|ticked|checked|1)$/i.test(value) : value.slice(0, MAX_VALUE_LENGTH)
  }
  const notes = (Array.isArray(a.notes) ? a.notes : [])
    .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    .map(n => n.trim().slice(0, 300))
    .slice(0, 30)
  return { values, notes }
}

export const isSheetSystem = (v: unknown): v is SheetSystem => typeof v === 'string' && v in SHEET_SYSTEMS

/** Where the browser uploads a scan: '<channel>/sheetscan-<uuid>.pdf'. */
export function scanPathIsValid(path: unknown, channelId: string): path is string {
  return typeof path === 'string' && new RegExp(`^${channelId}/sheetscan-[0-9a-f-]{36}\\.pdf$`, 'i').test(path)
}
