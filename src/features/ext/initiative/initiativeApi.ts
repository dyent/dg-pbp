// Initiative tracker (DECISIONS.md #62): one per room while in use. Reads go
// through row-level security (whoever sees the room); every change is a
// database function (players roll for their own characters, the GM runs it).
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'

export interface InitiativeEntry {
  id: string
  characterId: string | null
  name: string
  value: number
  /** How the number came about ("1d10 7 + REF 6"); null for set numbers. */
  detail: string | null
}

export interface Initiative {
  id: string
  round: number
  currentEntryId: string | null
  /** In order, first to act first. */
  entries: InitiativeEntry[]
}

interface InitiativeRow {
  id: string
  round: number
  current_entry_id: string | null
  ext_initiative_entries: { id: string; character_id: string | null; name: string; value: number; detail: string | null; sort_order: number }[]
}

/** The room's tracker (main room: roomId null), or null when initiative isn't running there. */
export async function getInitiative(channelId: string, roomId: string | null): Promise<Initiative | null> {
  let query = supabase
    .from('ext_initiative')
    .select('id, round, current_entry_id, ext_initiative_entries!ext_initiative_entries_initiative_id_fkey(id, character_id, name, value, detail, sort_order)')
    .eq('channel_id', channelId)
  query = roomId ? query.eq('sub_channel_id', roomId) : query.is('sub_channel_id', null)
  const { data, error } = await query.maybeSingle()
  if (error) throw toError(error)
  if (!data) return null
  const row = data as unknown as InitiativeRow
  return {
    id: row.id,
    round: row.round,
    currentEntryId: row.current_entry_id,
    entries: [...(row.ext_initiative_entries ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(e => ({ id: e.id, characterId: e.character_id, name: e.name, value: e.value, detail: e.detail })),
  }
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never)
  if (error) throw toError(error)
  return data as T
}

export const startInitiative = (channelId: string, roomId: string | null) =>
  call<string>('ext_start_initiative', { p_channel_id: channelId, p_sub_channel_id: roomId })

export interface RollResult {
  value: number
  detail: string
}

/** Rolls for a character (from its sheet) or, GM only, a bare name. Starts the tracker if needed. */
export async function rollInitiative(
  channelId: string,
  roomId: string | null,
  who: { characterId: string } | { name: string },
  bonus = 0,
): Promise<RollResult> {
  const data = await call<{ value?: unknown; detail?: unknown }>('ext_roll_initiative', {
    p_channel_id: channelId,
    p_sub_channel_id: roomId,
    p_character_id: 'characterId' in who ? who.characterId : null,
    p_name: 'name' in who ? who.name : null,
    p_bonus: bonus,
  })
  return { value: Number(data?.value ?? 0), detail: String(data?.detail ?? '') }
}

/** GM: a name (optionally a character) with a set number. */
export const addInitiativeEntry = (channelId: string, roomId: string | null, name: string, value: number, characterId: string | null = null) =>
  call<string>('ext_add_initiative_entry', { p_channel_id: channelId, p_sub_channel_id: roomId, p_name: name, p_value: value, p_character_id: characterId })

export const updateInitiativeEntry = (entryId: string, name: string, value: number) =>
  call<void>('ext_update_initiative_entry', { p_entry_id: entryId, p_name: name, p_value: value })

export const moveInitiativeEntry = (entryId: string, direction: -1 | 1) =>
  call<void>('ext_move_initiative_entry', { p_entry_id: entryId, p_direction: direction })

export const removeInitiativeEntry = (entryId: string) => call<void>('ext_remove_initiative_entry', { p_entry_id: entryId })

export const nextInitiativeTurn = (channelId: string, roomId: string | null) =>
  call<void>('ext_next_initiative_turn', { p_channel_id: channelId, p_sub_channel_id: roomId })

export const endInitiative = (channelId: string, roomId: string | null) =>
  call<void>('ext_end_initiative', { p_channel_id: channelId, p_sub_channel_id: roomId })

/** The dice for games without their own initiative rule (default 1d20). */
export async function getInitiativeDice(channelId: string): Promise<string> {
  const { data, error } = await supabase.from('ext_initiative_settings').select('dice').eq('channel_id', channelId).maybeSingle()
  if (error) throw toError(error)
  return data?.dice ?? '1d20'
}

export const setInitiativeDice = (channelId: string, dice: string) =>
  call<void>('ext_set_initiative_dice', { p_channel_id: channelId, p_dice: dice })

/** What "Roll initiative" does in a game, in a few words. */
export function initiativeRule(system: string | null, dice: string): string {
  if (system === 'cyberpunk_red') return '1d10 + REF'
  if (system === 'delta_green') return 'DEX (no roll)'
  return dice
}
