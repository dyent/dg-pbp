// cspell:words cyberware
// NPC stat blocks from book statistics (DECISIONS.md #63): asks the
// 'ext-ai-npc-stats' server function to turn an NPC's "Statistics (from the
// book)" field into the campaign's stat block. Server admin, in campaigns they
// GM, only. The answer opens in the sheet editor; only Save there writes it.
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'
import { cprDerived, newCprNpc, type CprNpc, STAT_KEYS as CPR_STATS } from '../../cpr/sheet/cprModel'
import { derivedAttributes, newNpcBlock, type NpcBlock, STAT_KEYS as DG_STATS } from '../../dg/sheet/sheetModel'
import { AiCallError, functionError } from '../ai/aiApi'

/** The profile field adventure import writes an NPC's printed statistics to. */
export const BOOK_STATS_LABEL = 'Statistics (from the book)'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null)
const notesOf = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is string => typeof n === 'string') : [])

/** Whether this NPC has printed statistics to read (GM only can see the field). */
export async function hasBookStats(characterId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('ext_character_fields')
    .select('body')
    .eq('character_id', characterId)
    .eq('label', BOOK_STATS_LABEL)
    .limit(1)
  if (error) throw toError(error)
  return (data ?? []).some(row => typeof row.body === 'string' && row.body.trim() !== '')
}

export interface BookStatsRead {
  /** The server's checked answer, as plain fields (see npcStatsLogic.ts). */
  answer: Obj
  costUsd: number
}

/** One cheap AI call; nothing is stored. */
export async function readBookStats(channelId: string, characterId: string): Promise<BookStatsRead> {
  const { data, error } = await supabase.functions.invoke('ext-ai-npc-stats', { body: { channelId, characterId } })
  if (error) throw await functionError(error)
  const body = (data ?? {}) as { answer?: unknown; costUsd?: unknown }
  if (!isObj(body.answer)) throw new AiCallError('No statistics came back.', 'error')
  return { answer: body.answer, costUsd: typeof body.costUsd === 'number' ? body.costUsd : 0 }
}

/** A maximum only when the book's differs from the sheet's own calculation. */
const override = (book: number | null, calculated: number | null) => (book !== null && book !== calculated ? book : null)

/** Delta Green: the answer as an NPC stat block, plus notes for the GM. */
export function dgNpcFromBook(answer: Obj): { sheet: NpcBlock; notes: string[] } {
  const sheet = newNpcBlock()
  const stats = isObj(answer.stats) ? answer.stats : {}
  for (const k of DG_STATS) {
    const s = isObj(stats[k]) ? (stats[k] as Obj) : {}
    sheet.stats[k] = { score: num(s.score), feature: text(s.feature) }
  }
  const d = derivedAttributes(sheet.stats.str.score, sheet.stats.con.score, sheet.stats.pow.score, null)
  sheet.hp.maxOverride = override(num(answer.hp), d.hpMax)
  sheet.wp.maxOverride = override(num(answer.wp), d.wpMax)
  sheet.san.current = num(answer.san)
  sheet.armor = text(answer.armor)
  sheet.skills = text(answer.skills)
  sheet.attacks = text(answer.attacks)
  sheet.notes = text(answer.other)
  return { sheet, notes: notesOf(answer.notes) }
}

/** Cyberpunk RED: the answer as an NPC stat block, plus notes for the GM. */
export function cprNpcFromBook(answer: Obj): { sheet: CprNpc; notes: string[] } {
  const sheet = newCprNpc()
  const stats = isObj(answer.stats) ? answer.stats : {}
  for (const k of CPR_STATS) sheet.stats[k] = num(stats[k])
  sheet.hp.maxOverride = override(num(answer.hp), cprDerived(sheet.stats.body, sheet.stats.will, sheet.stats.emp).hpMax)
  const headSp = num(answer.headSp)
  const bodySp = num(answer.bodySp)
  sheet.armor.head = { ...sheet.armor.head, sp: headSp, spMax: headSp }
  sheet.armor.body = { ...sheet.armor.body, sp: bodySp, spMax: bodySp }
  sheet.armor.notes = text(answer.armor)
  sheet.skills = text(answer.skills)
  sheet.weapons = text(answer.weapons)
  sheet.cyberware = text(answer.cyberware)
  sheet.notes = text(answer.other)
  return { sheet, notes: notesOf(answer.notes) }
}
