// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
// cspell:words humint sigint
// Delta Green ↔ the official fillable character sheet (DECISIONS.md #60).
// Field names come from the owner's blank sheet; the skill boxes are only
// numbered there, so the table below pairs each with its printed skill row.

import { type FormValues, type SheetPdfAdapter, joinHeadings, numOf, numText, splitHeadings, textOf, tickedOf } from '../../ext/sheetPdf/pdfForm'
import {
  type AgentSheet,
  type Derived,
  SKILLS,
  STAT_KEYS,
  type StatKey,
  newAgentSheet,
  orderedSkills,
  sheetDerived,
  skillId,
  skillLabel,
} from './sheetModel'

/** Import/Export PDF for Delta Green Agent sheets. */
export const DG_PDF: SheetPdfAdapter<AgentSheet> = {
  system: 'delta_green',
  systemName: 'Delta Green',
  fingerprint: ['Bond Score 1', 'Skill Type 12', 'Weapon Kill Radius'],
  read: values => dgFromForm(values),
  write: (sheet, who) => dgToForm(sheet, sheetDerived(sheet), who),
}

const field = (base: string, n: number) => (n === 1 ? base : `${base} ${n}`)

interface Slot {
  key: string
  value: string
  xp?: string
  /** Specialisation box for typed skills (Art, Craft, …). */
  type?: string
}

const COLUMN_1 = [
  'accounting', 'alertness', 'anthropology', 'archeology', 'art', 'artillery', 'athletics', 'bureaucracy', 'computer_science',
  'craft', 'criminology', 'demolitions', 'disguise', 'dodge', 'drive', 'heavy_machinery', 'firearms',
]
const TYPE_BOX: Record<string, string> = {
  art: 'Skill Type',
  craft: 'Skill Type 2',
  military_science: 'Skill Type 3',
  pilot: 'Skill Type 4',
  science: 'Skill Type 5',
}

// Rows of the second and third columns: [skill, value box, failure tick].
const COLUMNS_2_3: [string, number, number | null][] = [
  ['first_aid', 18, 18], ['forensics', 19, 19], ['heavy_weapons', 20, 20], ['history', 21, 21], ['humint', 22, 22],
  ['law', 23, 23], ['medicine', 24, 24], ['melee_weapons', 25, 25], ['military_science', 27, 26], ['navigate', 28, 28],
  ['occult', 29, 29], ['persuade', 30, 30], ['pharmacy', 31, 31], ['pilot', 32, 32], ['psychotherapy', 33, 33], ['ride', 34, 34],
  ['science', 35, 27], ['search', 36, 35], ['sigint', 37, 36], ['stealth', 38, 37], ['surgery', 39, 38], ['survival', 40, 39],
  ['swim', 41, 40], ['unarmed_combat', 42, 41], ['unnatural', 43, null],
]

export const DG_SLOTS: Slot[] = [
  ...COLUMN_1.map((key, i) => ({ key, value: field('Skill', i + 1), xp: field('XP', i + 1), type: TYPE_BOX[key] })),
  ...COLUMNS_2_3.map(([key, value, xp]) => ({ key, value: field('Skill', value), xp: xp === null ? undefined : field('XP', xp), type: TYPE_BOX[key] })),
]

/** "Foreign Languages and Other Skills": seven free rows. */
export const DG_OTHER_ROWS = Array.from({ length: 7 }, (_, i) => ({ label: `Skill Type ${6 + i}`, value: `Skill ${45 + i}`, xp: `XP ${44 + i}` }))

const STAT_BOX: Record<StatKey, { score: string; x5: string; notes: string }> = {
  str: { score: 'STR', x5: 'STRx5', notes: 'STR Notes' },
  con: { score: 'CON', x5: 'COx5', notes: 'CON Notes' },
  dex: { score: 'DEX', x5: 'DEXx5', notes: 'DEX Notes' },
  int: { score: 'INT', x5: 'INTx5', notes: 'INT Notes' },
  pow: { score: 'POW', x5: 'POWx5', notes: 'POW Notes' },
  cha: { score: 'CHA', x5: 'CHAx5', notes: 'CHA Notes' },
}

const WEAPON_PARTS = [
  ['name', 'Weapon'],
  ['skill', 'Weapon Skill'],
  ['range', 'Weapon Range'],
  ['damage', 'Weapon Damage'],
  ['armorPiercing', 'Weapon Armor Piercing'],
  ['lethality', 'Weapon Kill Damage'],
  ['killRadius', 'Weapon Kill Radius'],
  ['ammo', 'Weapon Shots'],
] as const

const ROWS = { bonds: 7, motivations: 5, weapons: 7 }

// Parts of our sheet with no box on the official one travel in Personal Notes.
const NOTE_HEADINGS = ['Employer', 'Physical description', 'Home and family', 'Special training'] as const

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const LABEL_TO_SKILL = new Map(SKILLS.map(s => [norm(s.label), s]))
LABEL_TO_SKILL.set('language', SKILLS.find(s => s.key === 'foreign_language')!)
LABEL_TO_SKILL.set('drive auto', SKILLS.find(s => s.key === 'drive')!)
LABEL_TO_SKILL.set('drive heavy machine', SKILLS.find(s => s.key === 'heavy_machinery')!)
const UNSPECIFIED = 'Unspecified'

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export interface DgImport {
  sheet: AgentSheet
  /** Printed name and alias, for the review step (not part of the sheet). */
  name: string
  alias: string
  /** Things the GM or player should check. */
  notes: string[]
}

export function dgFromForm(v: FormValues): DgImport {
  const sheet = newAgentSheet()
  const notes: string[] = []
  sheet.personal = {
    profession: textOf(v, 'Profession'),
    employer: '',
    nationality: textOf(v, 'Nationality'),
    sex: textOf(v, 'Sex'),
    age: textOf(v, 'Age'),
    education: textOf(v, 'Education'),
  }
  for (const k of STAT_KEYS) sheet.stats[k] = { score: numOf(v, STAT_BOX[k].score), feature: textOf(v, STAT_BOX[k].notes) }

  const addTyped = (key: string, type: string, value: number | null, failed: boolean) => {
    const t = type || UNSPECIFIED
    if (!type) notes.push(`${skillLabel({ key, type: '' })} had no specialisation; saved as "${UNSPECIFIED}".`)
    sheet.skills[skillId(key, t)] = { key, type: t, value: value ?? 0, failed }
  }

  for (const slot of DG_SLOTS) {
    const value = numOf(v, slot.value)
    const failed = slot.xp ? tickedOf(v, slot.xp) : false
    if (slot.type) {
      const type = textOf(v, slot.type)
      if (type || (value !== null && value > 0)) addTyped(slot.key, type, value, failed)
    } else if (sheet.skills[slot.key]) {
      if (value !== null) sheet.skills[slot.key].value = value
      sheet.skills[slot.key].failed = failed
    }
  }

  const languages: string[] = []
  for (const row of DG_OTHER_ROWS) {
    const label = textOf(v, row.label)
    const value = numOf(v, row.value)
    if (!label && value === null) continue
    const failed = tickedOf(v, row.xp)
    const m = /^(.+?)\s*\((.+)\)\s*$/.exec(label)
    const typedDef = m ? LABEL_TO_SKILL.get(norm(m[1])) : undefined
    const plainDef = LABEL_TO_SKILL.get(norm(label))
    if (typedDef?.typed && m) {
      addTyped(typedDef.key, m[2].trim(), value, failed)
    } else if (plainDef && !plainDef.typed) {
      sheet.skills[plainDef.key] = { key: plainDef.key, type: '', value: value ?? plainDef.base, failed }
    } else if (plainDef?.typed) {
      addTyped(plainDef.key, '', value, failed)
    } else {
      const type = label || UNSPECIFIED
      sheet.skills[skillId('foreign_language', type)] = { key: 'foreign_language', type, value: value ?? 0, failed }
      languages.push(type)
    }
  }
  if (languages.length) notes.push(`Saved as Foreign Languages: ${languages.join(', ')}. Change any that are a different skill.`)

  const derived = { hp: Math.ceil(((sheet.stats.str.score ?? 0) + (sheet.stats.con.score ?? 0)) / 2), wp: sheet.stats.pow.score }
  const hpMax = numOf(v, 'HP Max')
  const wpMax = numOf(v, 'WP Max')
  sheet.hp = { current: numOf(v, 'HP'), maxOverride: hpMax !== null && hpMax !== derived.hp ? hpMax : null }
  sheet.wp = { current: numOf(v, 'WP'), maxOverride: wpMax !== null && wpMax !== derived.wp ? wpMax : null }
  sheet.san = { current: numOf(v, 'SAN') }
  sheet.breakingPoint = numOf(v, 'BP')

  for (let i = 1; i <= ROWS.bonds; i++) {
    const name = textOf(v, `Bond ${i}`)
    if (name) sheet.bonds.push({ name, score: numOf(v, `Bond Score ${i}`) })
  }
  sheet.motivations = Array.from({ length: ROWS.motivations }, (_, i) => textOf(v, `Motivation ${i + 1}`)).filter(Boolean).join('\n')
  const ticks = (base: string) => [1, 2, 3].filter(i => tickedOf(v, `${base} ${i}`)).length
  sheet.adapted = { violence: ticks('Violence'), helplessness: ticks('Helplessness') }

  sheet.wounds = textOf(v, 'Injuries')
  sheet.firstAidAttempted = tickedOf(v, 'First Aid')
  sheet.armorGear = textOf(v, 'Equipment')
  for (let i = 1; i <= ROWS.weapons; i++) {
    const w = Object.fromEntries(WEAPON_PARTS.map(([k, f]) => [k, textOf(v, field(f, i))])) as Record<(typeof WEAPON_PARTS)[number][0], string>
    if (Object.values(w).some(Boolean)) sheet.weapons.push(w)
  }

  const { rest, blocks } = splitHeadings(textOf(v, 'Personal Notes'), [...NOTE_HEADINGS])
  sheet.notes = rest
  sheet.personal.employer = blocks['Employer'] ?? ''
  sheet.physical = blocks['Physical description'] ?? ''
  sheet.homeFamily = blocks['Home and family'] ?? ''
  sheet.training = (blocks['Special training'] ?? '')
    .split(/;|\n/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const m = /^(.+?)\s*\((.+)\)$/.exec(s)
      return m ? { name: m[1], skill: m[2] } : { name: s, skill: '' }
    })

  return { sheet, name: textOf(v, 'Name'), alias: textOf(v, 'Alias'), notes }
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export interface DgExport {
  values: FormValues
  /** What didn't fit on the official sheet. */
  notes: string[]
}

export function dgToForm(sheet: AgentSheet, derived: Derived, who: { name: string; aliases: string[] }): DgExport {
  const values: FormValues = {}
  const notes: string[] = []
  const set = (name: string, value: string | boolean) => {
    values[name] = value
  }

  set('Name', who.name)
  set('Alias', who.aliases.join(', '))
  set('Profession', sheet.personal.profession)
  set('Nationality', sheet.personal.nationality)
  set('Sex', sheet.personal.sex)
  set('Age', sheet.personal.age)
  set('Education', sheet.personal.education)
  for (const k of STAT_KEYS) {
    const s = sheet.stats[k]
    set(STAT_BOX[k].score, numText(s.score))
    set(STAT_BOX[k].x5, numText(s.score === null ? null : s.score * 5))
    set(STAT_BOX[k].notes, s.feature)
  }
  set('HP Max', numText(sheet.hp.maxOverride ?? derived.hpMax))
  set('WP Max', numText(sheet.wp.maxOverride ?? derived.wpMax))
  set('SAN Max', numText(derived.sanMax))
  set('HP', numText(sheet.hp.current))
  set('WP', numText(sheet.wp.current))
  set('SAN', numText(sheet.san.current))
  set('BP', numText(sheet.breakingPoint ?? derived.breakingPointStart))

  // Skills: fixed rows first; extra specialisations and languages go to the free rows.
  const ordered = orderedSkills(sheet.skills).map(([, s]) => s)
  const used = new Set<(typeof ordered)[number]>()
  for (const slot of DG_SLOTS) {
    const skill = ordered.find(s => s.key === slot.key && !used.has(s))
    if (!skill) continue
    used.add(skill)
    set(slot.value, numText(skill.value))
    if (slot.xp) set(slot.xp, skill.failed)
    if (slot.type) set(slot.type, skill.type)
  }
  const extra = ordered.filter(s => !used.has(s))
  extra.forEach((skill, i) => {
    const label = skill.key === 'foreign_language' ? skill.type : skillLabel(skill)
    const row = DG_OTHER_ROWS[i]
    if (!row) return
    set(row.label, label)
    set(row.value, numText(skill.value))
    set(row.xp, skill.failed)
  })
  if (extra.length > DG_OTHER_ROWS.length) {
    notes.push(`Only ${DG_OTHER_ROWS.length} other skills fit; left off: ${extra.slice(DG_OTHER_ROWS.length).map(skillLabel).join(', ')}.`)
  }

  sheet.bonds.slice(0, ROWS.bonds).forEach((b, i) => {
    set(`Bond ${i + 1}`, b.name)
    set(`Bond Score ${i + 1}`, numText(b.score))
  })
  if (sheet.bonds.length > ROWS.bonds) notes.push(`Only ${ROWS.bonds} Bonds fit; left off: ${sheet.bonds.slice(ROWS.bonds).map(b => b.name).join(', ')}.`)

  const motivations = sheet.motivations.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const lines = motivations.length > ROWS.motivations
    ? [...motivations.slice(0, ROWS.motivations - 1), motivations.slice(ROWS.motivations - 1).join('; ')]
    : motivations
  lines.forEach((m, i) => set(`Motivation ${i + 1}`, m))

  for (let i = 1; i <= 3; i++) {
    set(`Violence ${i}`, sheet.adapted.violence >= i)
    set(`Helplessness ${i}`, sheet.adapted.helplessness >= i)
  }

  set('Injuries', sheet.wounds)
  set('First Aid', sheet.firstAidAttempted)
  set('Equipment', sheet.armorGear)
  sheet.weapons.slice(0, ROWS.weapons).forEach((w, i) => {
    for (const [k, f] of WEAPON_PARTS) set(field(f, i + 1), w[k])
  })
  if (sheet.weapons.length > ROWS.weapons) notes.push(`Only ${ROWS.weapons} weapons fit; left off: ${sheet.weapons.slice(ROWS.weapons).map(w => w.name).join(', ')}.`)

  set(
    'Personal Notes',
    joinHeadings(sheet.notes, [
      ['Employer', sheet.personal.employer],
      ['Physical description', sheet.physical],
      ['Home and family', sheet.homeFamily],
      ['Special training', sheet.training.map(t => (t.skill ? `${t.name} (${t.skill})` : t.name)).join('; ')],
    ]),
  )
  return { values, notes }
}
