// cspell:words normalise
// ext-ai-npc-stats (DECISIONS.md #63): turns an NPC's printed statistics (the
// "Statistics (from the book)" field adventure import writes) into the
// campaign's NPC stat block, for the server admin in campaigns they GM.
//
// Everything is read with the caller's own rights. The answer goes straight
// back to the browser, which opens it in the sheet editor: nothing is stored
// on the character here, and only Save in the editor writes the sheet.
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { checkAccess, corsHeaders, costOf, readChannelId, type TokenUsage } from '../_ext-ai/logic.ts'
import {
  BOOK_STATS_LABEL,
  NPC_SCHEMAS,
  NPC_STATS_MODEL,
  NPC_STATS_SYSTEM_PROMPT,
  buildNpcStatsText,
  isNpcSystem,
  normaliseNpcAnswer,
} from '../_ext-ai/npcStatsLogic.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async req => {
  const cors = corsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS'))
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ code: 'bad_request', message: 'Use POST.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error('ext-ai-npc-stats: missing Supabase configuration')
    return json({ code: 'server_error', message: 'The server is not set up correctly.' }, 500)
  }

  const authHeader = req.headers.get('authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return json({ code: 'not_signed_in', message: 'Sign in first.' }, 401)
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return json({ code: 'not_signed_in', message: 'Sign in first.' }, 401)

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const channelId = readChannelId(body)
  const characterId = typeof body?.characterId === 'string' && UUID_RE.test(body.characterId) ? body.characterId : null
  if (!channelId || !characterId) return json({ code: 'bad_request', message: 'Say which NPC to make a stat block for.' }, 400)

  const { data: statusRows, error: statusError } = await userClient.rpc('ext_ai_status', { p_channel_id: channelId })
  const status = Array.isArray(statusRows) ? statusRows[0] : null
  if (statusError || !status) {
    console.error('ext-ai-npc-stats: status lookup failed', statusError)
    return json({ code: 'server_error', message: 'Could not check AI access.' }, 500)
  }
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY') ?? ''
  const problem = checkAccess({
    isServerAdmin: status.is_server_admin === true,
    isChannelGm: status.allowed === true,
    hasKey: apiKey.length > 0,
    monthSpentUsd: Number(status.month_spent_usd ?? 0),
    monthlyCapUsd: Number(status.monthly_cap_usd ?? 0),
  })
  if (problem) return json({ code: problem.code, message: problem.message }, problem.status)

  const { data: channel } = await userClient.from('channels').select('game_system').eq('id', channelId).maybeSingle()
  const system = channel?.game_system
  if (!isNpcSystem(system)) return json({ code: 'bad_request', message: 'Stat blocks are for Delta Green and Cyberpunk RED campaigns.' }, 400)

  const { data: character } = await userClient
    .from('ext_characters')
    .select('id, name')
    .eq('id', characterId)
    .eq('channel_id', channelId)
    .eq('kind', 'npc')
    .maybeSingle()
  if (!character) return json({ code: 'not_found', message: 'That NPC was not found.' }, 404)

  const { data: field } = await userClient
    .from('ext_character_fields')
    .select('body')
    .eq('character_id', characterId)
    .eq('label', BOOK_STATS_LABEL)
    .limit(1)
    .maybeSingle()
  const statsText = typeof field?.body === 'string' ? field.body.trim() : ''
  if (!statsText) return json({ code: 'not_found', message: `This NPC has no "${BOOK_STATS_LABEL}" to read.` }, 404)

  const service = createClient(supabaseUrl, serviceKey)
  const logUsage = async (model: string, usage: TokenUsage, outcome: 'ok' | 'error' | 'refused') => {
    const cost = costOf(model, usage)
    const { error } = await service.from('ext_ai_usage').insert({
      channel_id: channelId,
      user_id: userData.user.id,
      feature: 'npc_stats',
      model,
      input_tokens: usage.input_tokens ?? 0,
      output_tokens: usage.output_tokens ?? 0,
      cost_usd: cost,
      outcome,
    })
    if (error) console.error('ext-ai-npc-stats: could not log usage', error)
    return cost
  }

  const client = new Anthropic({ apiKey })
  let message
  try {
    message = await client.messages.create({
      model: NPC_STATS_MODEL,
      max_tokens: 4000,
      output_config: { format: { type: 'json_schema', schema: NPC_SCHEMAS[system] as Record<string, unknown> } },
      system: NPC_STATS_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildNpcStatsText(system, character.name ?? '', statsText) }],
    })
  } catch (err) {
    let reason = 'Anthropic returned an error.'
    if (err instanceof Anthropic.AuthenticationError) reason = 'Anthropic rejected the API key.'
    else if (err instanceof Anthropic.RateLimitError) reason = 'Anthropic is busy or your account limit was reached. Try again later.'
    else if (err instanceof Anthropic.APIError) reason = `Anthropic returned an error (${err.status ?? 'no status'}).`
    console.error('ext-ai-npc-stats: Anthropic call failed', err)
    await logUsage(NPC_STATS_MODEL, {}, 'error')
    return json({ code: 'ai_error', message: reason }, 502)
  }

  const model = message.model
  if (message.stop_reason === 'refusal') {
    await logUsage(model, message.usage, 'refused')
    return json({ code: 'refused', message: 'Claude declined to read these statistics.' }, 422)
  }
  const raw = message.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = null
  }
  const answer = message.stop_reason === 'max_tokens' ? null : normaliseNpcAnswer(system, parsed)
  const cost = await logUsage(model, message.usage, answer ? 'ok' : 'error')
  if (!answer) return json({ code: 'unreadable', message: 'No statistics could be read from that text. Try again, or fill the stat block in by hand.' }, 422)
  return json({ answer, costUsd: cost })
})
