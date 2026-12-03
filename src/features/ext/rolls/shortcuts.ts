// Chat roll shortcuts (DECISIONS.md #56). Words in a message such as
// "Firearms roll +20" (Delta Green) or "DV 15 Handgun check" (Cyberpunk RED)
// become buttons; whoever clicks one rolls it with their own character's sheet.
// "Roll initiative" works in every game system and goes to the room's tracker.
//
// The words are turned into links while the message is drawn (like upstream's
// "2d6" dice buttons), never stored, so old messages get buttons too.
import { linkifyDice } from '../../dice/parser'
import { SKILLS as CPR_SKILLS, STAT_KEYS as CPR_STATS } from '../../cpr/sheet/cprModel'
import { SKILLS as DG_SKILLS, STAT_KEYS as DG_STATS } from '../../dg/sheet/sheetModel'
import { sheetSystemFor } from '../systems/systems'

export const ROLL_HREF = 'roll:'

/** What a shortcut asks for: a skill or statistic by name, plus its options. */
export type Shortcut =
  | { system: 'dg'; name: string; modifier: number }
  | { system: 'cpr'; name: string; dv: number | null }

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const byLength = (a: string, b: string) => b.length - a.length

function names(labels: string[], stats: readonly string[], extra: string[]): string {
  return [...labels, ...stats.map(s => s.toUpperCase()), ...extra].sort(byLength).map(escapeRegex).join('|')
}

// Statistics by their full names too ("roll reflexes" = REF), per system.
const DG_STAT_NAMES: Record<string, string> = { strength: 'STR', constitution: 'CON', dexterity: 'DEX', intelligence: 'INT', power: 'POW', charisma: 'CHA', sanity: 'SAN' }
const CPR_STAT_NAMES: Record<string, string> = {
  intelligence: 'INT', reflex: 'REF', reflexes: 'REF', dexterity: 'DEX', technique: 'TECH', willpower: 'WILL', movement: 'MOVE', empathy: 'EMP',
}
const fullNames = (table: Record<string, string>) => Object.keys(table).map(k => k[0].toUpperCase() + k.slice(1))

// "Firearms roll", "Foreign Language (Russian) roll +20", "DEX roll", "SAN roll", "Luck roll at -40%"
const DG_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${names(DG_SKILLS.map(s => s.label), DG_STATS, ['SAN', 'Luck', ...fullNames(DG_STAT_NAMES)])})(?: \(([^()\n]{1,40})\))? roll(?: (?:at )?([+\-−]) ?(20|40)%?)?(?![\p{L}\p{N}])`,
  'giu',
)

// "Handgun check", "DV 15 Handgun check", "Language (Spanish) check", "REF check", "Death Save"
const CPR_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:DV ?(\d{1,2}) )?(?:(${names(CPR_SKILLS.map(s => s.label), CPR_STATS, fullNames(CPR_STAT_NAMES))})(?: \(([^()\n]{1,40})\))? check|(Death Save))(?![\p{L}\p{N}])`,
  'giu',
)

// "Roll X" wording (DECISIONS.md #62), for both systems; the old wording above still works.
const ROLL_LEAD = String.raw`(?<![\p{L}\p{N}])roll (?:(?:a|an|your) )?`

// "Roll Firearms", "roll Foreign Language (Russian) +20", "Roll SAN", "Roll Luck at -40%"
const DG_ROLL_RE = new RegExp(
  String.raw`${ROLL_LEAD}(${names(DG_SKILLS.map(s => s.label), DG_STATS, ['SAN', 'Luck', ...fullNames(DG_STAT_NAMES)])})(?: \(([^()\n]{1,40})\))?(?: (?:at )?([+\-−]) ?(20|40)%?)?(?![\p{L}\p{N}])`,
  'giu',
)

// "Roll Evasion", "roll Handgun DV 15", "Roll Language (Spanish) at DV 13", "Roll REF", "Roll Death Save"
const CPR_ROLL_RE = new RegExp(
  String.raw`${ROLL_LEAD}(?:(${names(CPR_SKILLS.map(s => s.label), CPR_STATS, fullNames(CPR_STAT_NAMES))})(?: \(([^()\n]{1,40})\))?(?: (?:at |vs |against )?DV ?(\d{1,2}))?|(Death Save))(?![\p{L}\p{N}])`,
  'giu',
)

/** "evasion" → "Evasion", "ref" → "REF": the sheet's own spelling of a typed name. */
const CANONICAL = new Map(
  [...CPR_SKILLS.map(s => s.label), ...CPR_STATS.map(s => s.toUpperCase()), 'Death Save', ...DG_SKILLS.map(s => s.label), ...DG_STATS.map(s => s.toUpperCase()), 'SAN', 'Luck'].map(
    l => [l.toLowerCase(), l] as const,
  ),
)
const canonical = (name: string) => CANONICAL.get(name.toLowerCase()) ?? name
const dgName = (name: string) => DG_STAT_NAMES[name.toLowerCase()] ?? canonical(name)
const cprName = (name: string) => CPR_STAT_NAMES[name.toLowerCase()] ?? canonical(name)
/** Applies a replacement to plain text only: never inside code or existing links. */
function outsideCodeAndLinks(text: string, replace: (plain: string) => string): string {
  const parts = text.split(/(```[\s\S]*?```|`[^`]*`|\[[^\]\n]*\]\([^)\n]*\))/g)
  for (let i = 0; i < parts.length; i += 2) parts[i] = replace(parts[i])
  return parts.join('')
}

// Percent-encode everything that could end a Markdown link destination.
const encode = (s: string) => encodeURIComponent(s).replace(/[()'!*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export function shortcutHref(shortcut: Shortcut): string {
  const tail = shortcut.system === 'dg' ? String(shortcut.modifier) : shortcut.dv === null ? '' : String(shortcut.dv)
  return `${ROLL_HREF}${shortcut.system}:${encode(shortcut.name)}:${tail}`
}

/** "Roll initiative" / "roll for initiative" / "roll init" in any game system (DECISIONS.md #62). */
export const INITIATIVE_HREF = 'roll:init'
const INITIATIVE_RE = /(?<![\p{L}\p{N}])roll (?:for )?init(?:iative|ative)?(?![\p{L}\p{N}])/giu // cspell:disable-line
export const isInitiativeHref = (href: string | undefined): boolean => href === INITIATIVE_HREF

/** Turns "Roll initiative" into a button link (skips code and existing links). */
export function linkifyInitiative(text: string): string {
  if (!text) return text
  return outsideCodeAndLinks(text, plain => plain.replace(INITIATIVE_RE, whole => `[${whole}](${INITIATIVE_HREF})`))
}

export const isShortcutHref = (href: string | undefined): boolean => !!href && href.startsWith(ROLL_HREF)

/** Reads a shortcut link back; null for anything malformed. */
export function parseShortcutHref(href: string): Shortcut | null {
  const match = /^roll:(dg|cpr):([^:]+):(-?\d{0,2})$/.exec(href)
  if (!match) return null
  let name: string
  try {
    name = decodeURIComponent(match[2])
  } catch {
    return null
  }
  if (match[1] === 'dg') {
    const modifier = Number(match[3] || '0')
    return [-40, -20, 0, 20, 40].includes(modifier) ? { system: 'dg', name, modifier } : null
  }
  const dv = match[3] === '' ? null : Number(match[3])
  return dv === null || (dv >= 1 && dv <= 99) ? { system: 'cpr', name, dv } : null
}

/** Turns shortcut words in plain text into links (skips code and existing links). */
export function linkifyShortcuts(text: string, gameSystem: string | null | undefined): string {
  const system = sheetSystemFor(gameSystem)
  if (!text || !system) return text
  const dg = (re: RegExp) => (plain: string) =>
    plain.replace(re, (whole, name: string, type: string | undefined, sign: string | undefined, amount: string | undefined) => {
      const modifier = amount ? (sign === '+' ? 1 : -1) * Number(amount) : 0
      return `[${whole}](${shortcutHref({ system: 'dg', name: type ? `${dgName(name)} (${type})` : dgName(name), modifier })})`
    })
  if (system === 'delta_green') return outsideCodeAndLinks(outsideCodeAndLinks(text, dg(DG_ROLL_RE)), dg(DG_RE))
  const cprLink = (whole: string, name: string | undefined, type: string | undefined, dv: string | undefined, deathSave: string | undefined) => {
    const label = deathSave ? 'Death Save' : type ? `${cprName(name ?? '')} (${type})` : cprName(name ?? '')
    return `[${whole}](${shortcutHref({ system: 'cpr', name: label, dv: dv ? Number(dv) : null })})`
  }
  const newWording = (plain: string) =>
    plain.replace(CPR_ROLL_RE, (whole, name: string | undefined, type: string | undefined, dv: string | undefined, deathSave: string | undefined) =>
      cprLink(whole, name, type, dv, deathSave),
    )
  const oldWording = (plain: string) =>
    plain.replace(CPR_RE, (whole, dv: string | undefined, name: string | undefined, type: string | undefined, deathSave: string | undefined) =>
      cprLink(whole, name, type, dv, deathSave),
    )
  return outsideCodeAndLinks(outsideCodeAndLinks(text, newWording), oldWording)
}

// A word no message contains, so upstream's d20 "DEX Check" matcher finds
// nothing: in Delta Green and Cyberpunk RED campaigns our shortcuts replace it.
const NO_UPSTREAM_CHECKS = ['\u0000']

/**
 * What the chat draws for a message: our shortcuts first, then upstream's dice
 * buttons ("2d6"). Upstream's d20 ability checks stay on in other systems.
 */
export function linkifyForCampaign(text: string, gameSystem: string | null | undefined, systemAttributes: string[]): string {
  const withInitiative = linkifyInitiative(text)
  if (!sheetSystemFor(gameSystem)) return linkifyDice(withInitiative, systemAttributes)
  return linkifyDice(linkifyShortcuts(withInitiative, gameSystem), NO_UPSTREAM_CHECKS)
}
