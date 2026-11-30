// Database calls for clocks. Access (GM manages, players read shared clocks)
// is enforced by the ext_clocks policies.
import { supabase } from '../../../lib/supabase'
import { toError } from '../../../lib/errors'
import type { Clock, ClockDraft } from './clockModel'

interface ClockRow {
  id: string
  channel_id: string
  name: string
  notes: string
  style: string
  segments: number
  filled: number
  direction: string
  visibility: string
  sort_order: number
  created_at: string
  updated_at: string
}

const COLUMNS = 'id, channel_id, name, notes, style, segments, filled, direction, visibility, sort_order, created_at, updated_at'

function toClock(row: ClockRow): Clock {
  return {
    id: row.id,
    channelId: row.channel_id,
    name: row.name,
    notes: row.notes,
    style: row.style === 'split' ? 'split' : 'even',
    segments: row.segments === 4 || row.segments === 8 ? row.segments : 6,
    filled: row.filled,
    direction: row.direction === 'down' ? 'down' : 'up',
    visibility: row.visibility === 'players' ? 'players' : 'gm',
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function listClocks(channelId: string): Promise<Clock[]> {
  const { data, error } = await supabase
    .from('ext_clocks')
    .select(COLUMNS)
    .eq('channel_id', channelId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw toError(error)
  return ((data ?? []) as ClockRow[]).map(toClock)
}

export async function addClock(channelId: string, draft: ClockDraft, filled: number): Promise<void> {
  const { error } = await supabase.from('ext_clocks').insert({
    channel_id: channelId,
    name: draft.name.trim(),
    notes: draft.notes,
    style: draft.style,
    segments: draft.segments,
    direction: draft.direction,
    visibility: draft.visibility,
    filled,
  })
  if (error) throw toError(error)
}

export async function updateClock(id: string, changes: Partial<ClockDraft> & { filled?: number }): Promise<void> {
  const { error } = await supabase.from('ext_clocks').update(changes).eq('id', id)
  if (error) throw toError(error)
}

export async function deleteClock(id: string): Promise<void> {
  const { error } = await supabase.from('ext_clocks').delete().eq('id', id)
  if (error) throw toError(error)
}
