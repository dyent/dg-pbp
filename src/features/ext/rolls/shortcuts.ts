// Chat roll shortcuts (DECISIONS.md #56). Words in a message such as
// "Firearms roll +20" (Delta Green) or "DV 15 Handgun check" (Cyberpunk RED)
// become buttons; whoever clicks one rolls it with their own character's sheet.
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

// "Firearms roll", "Foreign Language (Russian) roll +20", "DEX roll", "SAN roll", "Luck roll at -40%"
const DG_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${names(DG_SKILLS.map(s => s.label), DG_STATS, ['SAN', 'Luck'])})(?: \(([^()\n]{1,40})\))? roll(?: (?:at )?([+\-−]) ?(20|40)%?)?(?![\p{L}\p{N}])`,
  'giu',
)

// "Handgun check", "DV 15 Handgun check", "Language (Spanish) check", "REF check", "Death Save"
const CPR_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:DV ?(\d{1,2}) )?(?:(${names(CPR_SKILLS.map(s => s.label), CPR_STATS, [])})(?: \(([^()\n]{1,40})\))? check|(Death Save))(?![\p{L}\p{N}])`,
  'giu',
)

// Percent-encode everything that could end a Markdown link destination.
const encode = (s: string) => encodeURIComponent(s).replace(/[()'!*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export function shortcutHref(shortcut: Shortcut): string {
  const tail = shortcut.system === 'dg' ? String(shortcut.modifier) : shortcut.dv === null ? '' : String(shortcut.dv)
  return `${ROLL_HREF}${shortcut.system}:${encode(shortcut.name)}:${tail}`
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
  const parts = text.split(/(```[\s\S]*?```|`[^`]*`|\[[^\]\n]*\]\([^)\n]*\))/g)
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] =
      system === 'delta_green'
        ? parts[i].replace(DG_RE, (whole, name: string, type: string | undefined, sign: string | undefined, amount: string | undefined) => {
            const modifier = amount ? (sign === '+' ? 1 : -1) * Number(amount) : 0
            return `[${whole}](${shortcutHref({ system: 'dg', name: type ? `${name} (${type})` : name, modifier })})`
          })
        : parts[i].replace(CPR_RE, (whole, dv: string | undefined, name: string | undefined, type: string | undefined, deathSave: string | undefined) => {
            const label = deathSave ? 'Death Save' : type ? `${name} (${type})` : (name ?? '')
            return `[${whole}](${shortcutHref({ system: 'cpr', name: label, dv: dv ? Number(dv) : null })})`
          })
  }
  return parts.join('')
}

// A word no message contains, so upstream's d20 "DEX Check" matcher finds
// nothing: in Delta Green and Cyberpunk RED campaigns our shortcuts replace it.
const NO_UPSTREAM_CHECKS = ['\u0000']

/**
 * What the chat draws for a message: our shortcuts first, then upstream's dice
 * buttons ("2d6"). Upstream's d20 ability checks stay on in other systems.
 */
export function linkifyForCampaign(text: string, gameSystem: string | null | undefined, systemAttributes: string[]): string {
  if (!sheetSystemFor(gameSystem)) return linkifyDice(text, systemAttributes)
  return linkifyDice(linkifyShortcuts(text, gameSystem), NO_UPSTREAM_CHECKS)
}
