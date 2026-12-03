// NPC stat blocks from book statistics (DECISIONS.md #63): the request we send
// Claude, the answer format and the checks on what comes back. Pure: no
// imports and no IO, so it runs under vitest as well as in Deno.
//
// Adventure import (#46) keeps an NPC's printed statistics as text in a
// GM-only profile field. This turns that text into the campaign's NPC stat
// block. The answer goes straight back to the GM's sheet editor; only Save
// there writes the sheet.

/** A short, routine job: the cheap model (owner-approved for routine work, CLAUDE.md). */
export const NPC_STATS_MODEL = 'claude-haiku-5-5'

/** The profile field adventure import writes the printed statistics to. */
export const BOOK_STATS_LABEL = 'Statistics (from the book)'

/** Longer stats text is cut (a stat block is a few hundred characters). */
export const MAX_STATS_TEXT = 4000
const MAX_TEXT = 4000
const MAX_NOTE = 300
const MAX_NOTES = 10

export const NPC_SYSTEMS = { delta_green: 'Delta Green', cyberpunk_red: 'Cyberpunk RED' } as const
export type NpcSystem = keyof typeof NPC_SYSTEMS
export const isNpcSystem = (v: unknown): v is NpcSystem => v === 'delta_green' || v === 'cyberpunk_red'

export const DG_STATS = ['str', 'con', 'dex', 'int', 'pow', 'cha'] as const
export const CPR_STATS = ['int', 'ref', 'dex', 'tech', 'cool', 'will', 'luck', 'move', 'body', 'emp'] as const

const int = { anyOf: [{ type: 'integer' }, { type: 'null' }] }
const str = { type: 'string' }
const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const notes = { type: 'array', items: str }

export const NPC_SCHEMAS: Record<NpcSystem, unknown> = {
  delta_green: object({
    stats: object(Object.fromEntries(DG_STATS.map(k => [k, object({ score: int, feature: str })]))),
    hp: int,
    wp: int,
    san: int,
    armor: str,
    skills: str,
    attacks: str,
    other: str,
    notes,
  }),
  cyberpunk_red: object({
    stats: object(Object.fromEntries(CPR_STATS.map(k => [k, int]))),
    hp: int,
    head_sp: int,
    body_sp: int,
    armor: str,
    skills: str,
    weapons: str,
    cyberware: str,
    other: str,
    notes,
  }),
}

export const NPC_STATS_SYSTEM_PROMPT = `You turn a non-player character's printed game statistics, copied from a published tabletop role-playing adventure, into the fields of that game's NPC stat block.

Rules:
- Copy what the text says. Do not calculate, correct, complete or invent anything: a value the text does not give is null (numbers) or "" (text).
- Numbers as plain integers (e.g. 45 for "45%").
- skills: every skill with its value, comma-separated, as written (e.g. "Athletics 50%, Firearms 40%").
- attacks / weapons: one per line, with the details given (skill or rating, damage, rate of fire, armour piercing, and so on).
- armor: the armour as written. For Cyberpunk RED also put the stopping power of the head and body in head_sp and body_sp when given.
- other: anything else in the text that belongs with the stats (special abilities, Sanity loss, Willpower or Sanity notes, motivations, equipment), as short lines.
- notes: for the game master, one short plain-English sentence each, only when something was unclear or did not fit. Usually none.`

/** The user turn: which game and the stats text. */
export function buildNpcStatsText(system: NpcSystem, name: string, statsText: string): string {
  return `Game: ${NPC_SYSTEMS[system]}\nCharacter: ${name.slice(0, 120)}\n\nPrinted statistics:\n${statsText.slice(0, MAX_STATS_TEXT)}`
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown, max = MAX_TEXT) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** A whole number within the sheet's limits, or null. */
const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null)

export interface DgNpcAnswer {
  system: 'delta_green'
  stats: Record<(typeof DG_STATS)[number], { score: number | null; feature: string }>
  hp: number | null
  wp: number | null
  san: number | null
  armor: string
  skills: string
  attacks: string
  other: string
  notes: string[]
}

export interface CprNpcAnswer {
  system: 'cyberpunk_red'
  stats: Record<(typeof CPR_STATS)[number], number | null>
  hp: number | null
  headSp: number | null
  bodySp: number | null
  armor: string
  skills: string
  weapons: string
  cyberware: string
  other: string
  notes: string[]
}

export type NpcAnswer = DgNpcAnswer | CprNpcAnswer

const readNotes = (v: unknown) =>
  (Array.isArray(v) ? v : [])
    .map(n => text(n, MAX_NOTE))
    .filter(Boolean)
    .slice(0, MAX_NOTES)

/** Checks Claude's answer and keeps only sensible values; null when nothing usable came back. */
export function normaliseNpcAnswer(system: NpcSystem, raw: unknown): NpcAnswer | null {
  if (!isObj(raw)) return null
  const stats = isObj(raw.stats) ? raw.stats : {}
  let answer: NpcAnswer
  if (system === 'delta_green') {
    answer = {
      system,
      stats: Object.fromEntries(
        DG_STATS.map(k => {
          const s = isObj(stats[k]) ? (stats[k] as Obj) : {}
          return [k, { score: num(s.score, 99), feature: text(s.feature, 200) }]
        }),
      ) as DgNpcAnswer['stats'],
      hp: num(raw.hp, 999),
      wp: num(raw.wp, 999),
      san: num(raw.san, 99),
      armor: text(raw.armor),
      skills: text(raw.skills),
      attacks: text(raw.attacks),
      other: text(raw.other),
      notes: readNotes(raw.notes),
    }
  } else {
    answer = {
      system,
      stats: Object.fromEntries(CPR_STATS.map(k => [k, num(stats[k], 20)])) as CprNpcAnswer['stats'],
      hp: num(raw.hp, 999),
      headSp: num(raw.head_sp, 99),
      bodySp: num(raw.body_sp, 99),
      armor: text(raw.armor),
      skills: text(raw.skills),
      weapons: text(raw.weapons),
      cyberware: text(raw.cyberware),
      other: text(raw.other),
      notes: readNotes(raw.notes),
    }
  }
  const anyStat = Object.values(answer.stats).some(s => (s !== null && typeof s === 'object' ? s.score !== null : s !== null))
  const anyText = [answer.hp, answer.skills, answer.armor].some(v => v !== null && v !== '')
  return anyStat || anyText ? answer : null
}
