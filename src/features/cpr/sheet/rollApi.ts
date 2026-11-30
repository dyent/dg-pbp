// Cyberpunk RED sheet rolls: the database (cpr_roll) reads the numbers from
// the saved sheet, rolls and posts the result in the chat.
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'
import type { StatKey } from './cprModel'

export type CprRollTarget =
  | { kind: 'skill'; key: string; stat: StatKey; label: string }
  | { kind: 'stat'; stat: StatKey; label: string }
  | { kind: 'damage'; weapon: number; label: string }
  | { kind: 'death_save'; label: string }

export interface CprRollChoice {
  modifier: number
  dv: number | null
  luck: number
  secret: boolean
}

export interface CprRollResult {
  total: number
  success: boolean | null
}

export async function rollCpr(characterId: string, target: CprRollTarget, choice: CprRollChoice, roomId: string | null): Promise<CprRollResult> {
  const { data, error } = await supabase.rpc('cpr_roll', {
    p_character_id: characterId,
    p_kind: target.kind,
    p_key: target.kind === 'skill' ? target.key : target.kind === 'damage' ? String(target.weapon) : undefined,
    p_stat: target.kind === 'skill' || target.kind === 'stat' ? target.stat : undefined,
    p_label: target.label,
    p_modifier: choice.modifier,
    // The generated types mark these as required; the function accepts NULL.
    p_dv: choice.dv as number,
    p_luck: choice.luck,
    p_secret: choice.secret,
    p_sub_channel_id: roomId ?? undefined,
  })
  if (error) throw toError(error)
  const o = (data ?? {}) as Record<string, unknown>
  return { total: Number(o.total), success: typeof o.success === 'boolean' ? o.success : null }
}

/** One line for the toast. */
export function cprSummary(target: CprRollTarget, r: CprRollResult): string {
  if (target.kind === 'damage') return `${r.total} damage.`
  if (target.kind === 'death_save') return r.success ? 'Death Save: survives.' : 'Death Save: fails.'
  return `Total ${r.total}${r.success === null ? '' : r.success ? ': Success' : ': Failure'}.`
}
