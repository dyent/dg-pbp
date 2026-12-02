// cspell:words sheetscan
// ext-ai-sheet (DECISIONS.md #61): reads a scanned or photographed character
// sheet with Claude, for the server admin in campaigns they GM.
//
// The browser turns photos into a PDF, uploads it to the private 'ext-sources'
// bucket as '<channel>/sheetscan-<uuid>.pdf' and calls this with the user's JWT
// and a field guide made from the blank official sheet. Access, the cap and the
// character are checked with the caller's own rights; the read then continues
// in the background (EdgeRuntime.waitUntil) and the app polls ext_sheet_reads.
// The answer is stored there, never on the character: the GM checks it in the
// sheet editor and only Save there changes the sheet.
import Anthropic from '@anthropic-ai/sdk'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { AI_MODEL, checkAccess, corsHeaders, costOf, readChannelId, type TokenUsage } from '../_ext-ai/logic.ts'
import { toBase64 } from '../_ext-ai/importLogic.ts'
import {
  MAX_SCAN_BYTES,
  SHEET_SCHEMA,
  SHEET_SYSTEM_PROMPT,
  buildSheetText,
  type GuideField,
  isSheetSystem,
  normaliseSheetAnswer,
  readGuide,
  scanPathIsValid,
  type SheetSystem,
} from '../_ext-ai/sheetLogic.ts'

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const BUCKET = 'ext-sources'
const STALE_MINUTES = 15
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface ReadInput {
  readId: string
  channelId: string
  userId: string
  system: SheetSystem
  scanPath: string
  guide: GuideField[]
  apiKey: string
}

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
    console.error('ext-ai-sheet: missing Supabase configuration')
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
  if (!channelId || !characterId) return json({ code: 'bad_request', message: 'Say which character the sheet is for.' }, 400)
  if (!isSheetSystem(body?.system)) return json({ code: 'bad_request', message: 'Unknown game system.' }, 400)
  if (!scanPathIsValid(body?.scanPath, channelId)) return json({ code: 'bad_request', message: 'The sheet was not uploaded.' }, 400)
  const guideResult = readGuide(body?.fields)
  if ('problem' in guideResult) return json({ code: 'bad_request', message: guideResult.problem }, 400)
  const system = body!.system as SheetSystem
  const scanPath = body!.scanPath as string

  const { data: statusRows, error: statusError } = await userClient.rpc('ext_ai_status', { p_channel_id: channelId })
  const status = Array.isArray(statusRows) ? statusRows[0] : null
  if (statusError || !status) {
    console.error('ext-ai-sheet: status lookup failed', statusError)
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

  // The character must be one of this campaign's PCs, read with the caller's own rights.
  const { data: character } = await userClient
    .from('ext_characters')
    .select('id')
    .eq('id', characterId)
    .eq('channel_id', channelId)
    .eq('kind', 'pc')
    .maybeSingle()
  if (!character) return json({ code: 'not_found', message: 'That character was not found.' }, 404)

  const service = createClient(supabaseUrl, serviceKey)
  const staleBefore = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString()
  await service
    .from('ext_sheet_reads')
    .update({ status: 'failed', error: 'The read stopped without finishing.', finished_at: new Date().toISOString() })
    .eq('channel_id', channelId)
    .eq('status', 'running')
    .lt('created_at', staleBefore)
  const { count: running } = await service
    .from('ext_sheet_reads')
    .select('id', { count: 'exact', head: true })
    .eq('channel_id', channelId)
    .eq('status', 'running')
  if ((running ?? 0) > 0) return json({ code: 'busy', message: 'Another sheet is still being read. Wait for it to finish.' }, 409)

  const { data: read, error: readError } = await service
    .from('ext_sheet_reads')
    .insert({ channel_id: channelId, character_id: characterId, system, created_by: userData.user.id })
    .select('id')
    .single()
  if (readError || !read) {
    console.error('ext-ai-sheet: could not start a read', readError)
    return json({ code: 'server_error', message: 'Could not start reading the sheet.' }, 500)
  }

  EdgeRuntime.waitUntil(
    processRead(service, { readId: read.id, channelId, userId: userData.user.id, system, scanPath, guide: guideResult.guide, apiKey }),
  )
  return json({ readId: read.id }, 202)
})

async function finish(service: SupabaseClient, readId: string, patch: Record<string, unknown>) {
  const { error } = await service
    .from('ext_sheet_reads')
    .update({ ...patch, finished_at: new Date().toISOString() })
    .eq('id', readId)
  if (error) console.error('ext-ai-sheet: could not finish the read', error)
}

async function logUsage(service: SupabaseClient, input: ReadInput, model: string, usage: TokenUsage, outcome: 'ok' | 'error' | 'refused') {
  const cost = costOf(model, usage)
  const { error } = await service.from('ext_ai_usage').insert({
    channel_id: input.channelId,
    user_id: input.userId,
    feature: 'sheet',
    model,
    input_tokens: usage.input_tokens ?? 0,
    output_tokens: usage.output_tokens ?? 0,
    cost_usd: cost,
    outcome,
  })
  if (error) console.error('ext-ai-sheet: could not log usage', error)
  return cost
}

async function processRead(service: SupabaseClient, input: ReadInput): Promise<void> {
  try {
    const { data: file, error: downloadError } = await service.storage.from(BUCKET).download(input.scanPath)
    if (downloadError || !file) return finish(service, input.readId, { status: 'failed', error: 'The uploaded sheet could not be read.' })
    if (file.size > MAX_SCAN_BYTES) return finish(service, input.readId, { status: 'failed', error: 'That file is too large (over 20 MB).' })
    const pdf = toBase64(new Uint8Array(await file.arrayBuffer()))

    const client = new Anthropic({ apiKey: input.apiKey })
    let message
    try {
      // Streaming keeps a long read from hitting HTTP timeouts. Server-side
      // fallbacks ("default") re-run the request on a suitable model if
      // Sonnet 5.5 declines.
      message = await client.beta.messages
        .stream({
          model: AI_MODEL,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'medium', format: { type: 'json_schema', schema: SHEET_SCHEMA } },
          system: SHEET_SYSTEM_PROMPT,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } },
                { type: 'text', text: buildSheetText(input.system, input.guide) },
              ],
            },
          ],
        })
        .finalMessage()
    } catch (err) {
      let reason = 'Anthropic returned an error.'
      if (err instanceof Anthropic.AuthenticationError) reason = 'Anthropic rejected the API key.'
      else if (err instanceof Anthropic.RateLimitError) reason = 'Anthropic is busy or your account limit was reached. Try again later.'
      else if (err instanceof Anthropic.BadRequestError) reason = 'Anthropic could not read that file.'
      else if (err instanceof Anthropic.APIError) reason = `Anthropic returned an error (${err.status ?? 'no status'}).`
      console.error('ext-ai-sheet: Anthropic call failed', err)
      await logUsage(service, input, AI_MODEL, {}, 'error')
      return finish(service, input.readId, { status: 'failed', error: reason, model: AI_MODEL })
    }

    const model = message.model
    if (message.stop_reason === 'refusal') {
      const cost = await logUsage(service, input, model, message.usage, 'refused')
      return finish(service, input.readId, { status: 'failed', error: 'Claude declined to read this sheet.', model, cost_usd: cost })
    }
    if (message.stop_reason === 'max_tokens') {
      const cost = await logUsage(service, input, model, message.usage, 'error')
      return finish(service, input.readId, { status: 'failed', error: 'The answer was too long. Try again.', model, cost_usd: cost })
    }

    const text = message.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
    let answer: unknown = null
    try {
      answer = JSON.parse(text)
    } catch {
      const cost = await logUsage(service, input, model, message.usage, 'error')
      return finish(service, input.readId, { status: 'failed', error: 'Claude\'s answer could not be read. Try again.', model, cost_usd: cost })
    }

    const result = normaliseSheetAnswer(answer, input.guide)
    const cost = await logUsage(service, input, model, message.usage, 'ok')
    if (Object.keys(result.values).length === 0) {
      return finish(service, input.readId, { status: 'failed', error: 'Nothing could be read from that file. Is it the official sheet?', model, cost_usd: cost })
    }
    return finish(service, input.readId, { status: 'done', result, model, cost_usd: cost })
  } catch (err) {
    console.error('ext-ai-sheet: unexpected error', err)
    return finish(service, input.readId, { status: 'failed', error: 'Something went wrong on the server.' })
  } finally {
    const { error } = await service.storage.from(BUCKET).remove([input.scanPath])
    if (error) console.error('ext-ai-sheet: could not remove the uploaded sheet', error)
  }
}
