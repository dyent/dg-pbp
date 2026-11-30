// Delta Green sheet rolls: the database (dg_roll) reads the value from the
// saved sheet, rolls d100 and posts the result in the chat.
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'

export type DgRollKind = 'skill' | 'stat' | 'san' | 'luck'

export interface DgRollTarget {
  kind: DgRollKind
  /** Skill id or statistic key; none for SAN and Luck. */
  key: string | null
  label: string
  /** The number shown on the sheet (the database uses its own copy). */
  base: number
}

export interface DgRollResult {
  roll: number
  target: number
  result: string
}

export const DG_MODIFIERS = [-40, -20, 0, 20, 40]

export async function rollDg(
  characterId: string,
  target: DgRollTarget,
  modifier: number,
  secret: boolean,
  roomId: string | null,
): Promise<DgRollResult> {
  const { data, error } = await supabase.rpc('dg_roll', {
    p_character_id: characterId,
    p_kind: target.kind,
    p_key: target.key ?? undefined,
    p_label: target.label,
    p_modifier: modifier,
    p_secret: secret,
    p_sub_channel_id: roomId ?? undefined,
  })
  if (error) throw toError(error)
  const o = (data ?? {}) as Record<string, unknown>
  return { roll: Number(o.roll), target: Number(o.target), result: String(o.result ?? '') }
}

/** "Rolled 37 against 40%: Success." */
export const dgSummary = (r: DgRollResult) => `Rolled ${r.roll === 100 ? '00' : String(r.roll).padStart(2, '0')} against ${r.target}%: ${r.result}.`
