import { describe, expect, it } from 'vitest'
import { BOOK_STATS_LABEL, MAX_STATS_TEXT, NPC_SCHEMAS, buildNpcStatsText, isNpcSystem, normaliseNpcAnswer } from './npcStatsLogic'

type Schema = { type: string; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: boolean }

/** Structured outputs need every object closed and every property required. */
function checkStrict(schema: Schema, path = 'root') {
  if (schema.type !== 'object') return
  expect({ path, closed: schema.additionalProperties }).toEqual({ path, closed: false })
  expect({ path, required: [...(schema.required ?? [])].sort() }).toEqual({ path, required: Object.keys(schema.properties ?? {}).sort() })
  for (const [k, v] of Object.entries(schema.properties ?? {})) checkStrict(v, `${path}.${k}`)
}

describe('npcStatsLogic', () => {
  it('has strict answer formats for both games', () => {
    checkStrict(NPC_SCHEMAS.delta_green as Schema)
    checkStrict(NPC_SCHEMAS.cyberpunk_red as Schema)
    expect(isNpcSystem('delta_green')).toBe(true)
    expect(isNpcSystem('none')).toBe(false)
    expect(BOOK_STATS_LABEL).toBe('Statistics (from the book)')
  })

  it('builds the request with the game, the name and the text (cut to size)', () => {
    const text = buildNpcStatsText('cyberpunk_red', 'Goon', 'REF 6 '.repeat(2000))
    expect(text.startsWith('Game: Cyberpunk RED\nCharacter: Goon\n\nPrinted statistics:\nREF 6')).toBe(true)
    expect(text.length).toBeLessThan(MAX_STATS_TEXT + 100)
  })

  it('keeps sensible Delta Green values and drops impossible ones', () => {
    const answer = normaliseNpcAnswer('delta_green', {
      stats: { str: { score: 21, feature: ' Huge ' }, con: { score: 25, feature: '' }, dex: { score: 150, feature: '' }, int: { score: 9.5, feature: 3 } },
      hp: 23,
      wp: 11,
      san: null,
      armor: 'None',
      skills: 'Athletics 99%',
      attacks: 'Claws 75%, 1d8',
      other: 'Unnatural',
      notes: ['HP unclear', 7, ''],
    })
    expect(answer).toMatchObject({
      system: 'delta_green',
      stats: { str: { score: 21, feature: 'Huge' }, con: { score: 25, feature: '' }, dex: { score: null }, int: { score: null, feature: '' }, pow: { score: null } },
      hp: 23,
      wp: 11,
      san: null,
      armor: 'None',
      skills: 'Athletics 99%',
      attacks: 'Claws 75%, 1d8',
      other: 'Unnatural',
      notes: ['HP unclear'],
    })
  })

  it('keeps sensible Cyberpunk RED values', () => {
    const answer = normaliseNpcAnswer('cyberpunk_red', {
      stats: { ref: 6, body: 7, will: 4, luck: 25 },
      hp: 40,
      head_sp: 11,
      body_sp: 11,
      armor: 'Light Armorjack',
      skills: 'Handgun 12',
      weapons: 'Heavy Pistol 3d6',
      cyberware: 'Cybereye',
      other: '',
      notes: [],
    })
    expect(answer).toMatchObject({ system: 'cyberpunk_red', stats: { ref: 6, body: 7, will: 4, luck: null, int: null }, hp: 40, headSp: 11, bodySp: 11, weapons: 'Heavy Pistol 3d6' })
  })

  it('gives null when nothing usable came back', () => {
    expect(normaliseNpcAnswer('delta_green', 'nope')).toBeNull()
    expect(normaliseNpcAnswer('delta_green', { stats: {}, notes: ['no stats here'] })).toBeNull()
    expect(normaliseNpcAnswer('cyberpunk_red', { stats: 'x' })).toBeNull()
    expect(normaliseNpcAnswer('cyberpunk_red', { stats: {}, skills: 'Brawling 10' })).not.toBeNull()
  })
})
