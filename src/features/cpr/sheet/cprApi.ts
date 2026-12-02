// Database calls for Cyberpunk RED sheets. Access rules, validation, the change
// log and the rules maths live in the database (cpr_character_sheets migration).
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'
import type { Json } from '../../../types/database'
import type { CprData } from './cprModel'

export interface CprCalc {
  hpMax: number | null
  seriouslyWounded: number | null
  deathSave: number | null
  humanityMax: number | null
}

export interface CprRow {
  characterId: string
  data: unknown
  calc: CprCalc
  updatedAt: string
  updatedBy: string | null
}

interface ReadRow {
  character_id: string | null
  data: unknown
  updated_at: string | null
  updated_by: string | null
  hp_max_calc: number | null
  seriously_wounded_calc: number | null
  death_save_calc: number | null
  humanity_max_calc: number | null
}

function fail(err: unknown): never {
  throw toError(err)
}

/** The sheet with the database's calculated values, or null when there is none (or it can't be seen). */
export async function getCprSheet(characterId: string): Promise<CprRow | null> {
  const { data, error } = await supabase.rpc('cpr_get_sheet', { p_character_id: characterId })
  if (error) fail(error)
  const row = ((data ?? []) as ReadRow[])[0]
  if (!row) return null
  return {
    characterId: row.character_id ?? characterId,
    data: row.data,
    calc: {
      hpMax: row.hp_max_calc,
      seriouslyWounded: row.seriously_wounded_calc,
      deathSave: row.death_save_calc,
      humanityMax: row.humanity_max_calc,
    },
    updatedAt: row.updated_at ?? '',
    updatedBy: row.updated_by,
  }
}

export async function createCprSheet(characterId: string, channelId: string, sheet: CprData): Promise<void> {
  const { error } = await supabase
    .from('cpr_character_sheets')
    .insert({ character_id: characterId, channel_id: channelId, data: sheet as unknown as Json })
  if (error) fail(error)
}

export async function saveCprSheet(characterId: string, sheet: CprData): Promise<void> {
  const { error } = await supabase
    .from('cpr_character_sheets')
    .update({ data: sheet as unknown as Json })
    .eq('character_id', characterId)
  if (error) fail(error)
}

export type QuickKey = 'hp' | 'luck' | 'humanity' | 'humanity_max_reduction' | 'head_sp' | 'body_sp'

/** Changes one current value (logged like any other sheet change). */
export async function setCprValue(characterId: string, key: QuickKey, value: number | null): Promise<void> {
  const { error } = await supabase.rpc('cpr_set_value', {
    p_character_id: characterId,
    p_key: key,
    // The generated types mark this as required; the function accepts NULL (clears the value).
    p_value: value as number,
  })
  if (error) fail(error)
}

export async function deleteCprSheet(characterId: string): Promise<void> {
  const { error } = await supabase.from('cpr_character_sheets').delete().eq('character_id', characterId)
  if (error) fail(error)
}
