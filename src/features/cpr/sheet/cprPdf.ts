// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
// cspell:words Streetslang Pilor Cybertech Weaponstech Lifepath lifepath Borgware borgware Fashionware fashionware Cyberaudio Cybereye Cyberarm Cyberleg NLink Threshhold
// Cyberpunk RED ↔ the official fillable character sheet (DECISIONS.md #60).
// Field names come from the owner's blank sheet, typos included ("Pilor").

import { type FormValues, type SheetPdfAdapter, joinHeadings, numOf, numText, splitHeadings, textOf, tickedOf } from '../../ext/sheetPdf/pdfForm'
import {
  CYBER_SECTIONS,
  type CprDerived,
  type CprSheet,
  type CyberSection,
  ROLES,
  type StatKey,
  currentEmp,
  newCprSheet,
  orderedSkills,
  roleOf,
  sheetDerived,
  skillBase,
  skillDef,
  skillId,
  skillLabel,
} from './cprModel'

/** Import/Export PDF for Cyberpunk RED character sheets. */
export const CPR_PDF: SheetPdfAdapter<CprSheet> = {
  system: 'cyberpunk_red',
  systemName: 'Cyberpunk RED',
  fingerprint: ['LVLStreetslang', 'Role Ability Rank', 'BorgD7'],
  read: values => cprFromForm(values),
  write: (sheet, who) => cprToForm(sheet, sheetDerived(sheet), who),
  splits: [
    { field: 'Dance Total', y: 349, newName: 'ext Pilot Sea Total' },
    { field: 'Endurance Total', y: 335, newName: 'ext Riding Total' },
  ],
}

interface Slot {
  key: string
  level: string
  total: string
  /** Specialisation box for typed skills. */
  type?: string
  /** Specialisation printed on the sheet (Language: Streetslang). */
  fixedType?: string
}

const s = (key: string, level: string, total: string): Slot => ({ key, level, total })

// The official sheet shares one "total" field between two rows twice (Dance /
// Pilot Sea Vehicle, Endurance / Riding). Export splits them (CPR_PDF.splits)
// into the "ext …" fields used below so each row gets its own number.

export const CPR_SLOTS: Slot[] = [
  s('concentration', 'Concentration Level', 'Concentration Total'),
  s('conceal_reveal', 'Conceal/Reveal LVL', 'Conceal/Reveal Total'),
  s('lip_reading', 'LVLLip Reading INT', 'Lip Reading Total'),
  s('perception', 'LVLPerception INT', 'Perception Total'),
  s('tracking', 'LVLTracking INT', 'Tracking Total'),
  s('athletics', 'LVLAthletics DEX', 'Athletics Total'),
  s('contortionist', 'LVLContortionist DEX', 'Contortionist Total'),
  s('dance', 'LVLDance DEX', 'Dance Total'),
  s('endurance', 'LVLEndurance WILL', 'Endurance Total'),
  s('resist_torture', 'LVLResist TortureDrugs WILL', 'Resist Total'),
  s('stealth', 'LVLStealth DEX', 'Stealth Total'),
  s('drive_land', 'LVLDrive Land Vehicle REF', 'Drive Land Total'),
  s('pilot_air', 'LVLPilor Air Vehicle x2 REF', 'Pilot Air Total'),
  s('pilot_sea', 'LVLPilot Sea Vehicle REF', 'ext Pilot Sea Total'),
  s('riding', 'LVLRiding REF', 'ext Riding Total'),
  s('accounting', 'LVLAccounting INT', 'Accounting Total'),
  s('animal_handling', 'LVLAnimal Handling INT', 'Animal Handling Total'),
  s('bureaucracy', 'LVLBureaucracy INT', 'Bureaucracy Total'),
  s('business', 'LVLBusiness INT', 'Business Total'),
  s('composition', 'LVLComposition INT', 'Composition Total'),
  s('criminology', 'LVLCriminology INT', 'Criminology Total'),
  s('cryptography', 'LVLCryptography INT', 'Cryptography Total'),
  s('deduction', 'LVLDeduction INT', 'Deduction Total'),
  s('education', 'LVLEducation INT', 'Education Total'),
  s('gamble', 'Gamble', 'Gamble Total'),
  { key: 'language', level: 'LVLStreetslang', total: 'Lang Street Slang Total', fixedType: 'Streetslang' },
  { key: 'language', level: 'LVL', total: 'Lang 2 Total', type: 'Language 2' },
  { key: 'language', level: 'LVL_2', total: 'Lang 3 Total', type: 'Language 3' },
  s('library_search', 'LVLLibrary Search INT', 'Library Search Total'),
  { key: 'local_expert', level: 'LVLYour Home', total: 'Local Expert 1 Total', fixedType: 'Your Home' },
  { key: 'local_expert', level: 'LVL_3', total: 'Local Expert 2 Total', type: 'Local Expert 2' },
  { key: 'local_expert', level: 'LVL_4', total: 'Local Expert 3 Total', type: 'Local Expert 3' },
  { key: 'science', level: 'LVL_5', total: 'Science 1 Total', type: 'Science 1' },
  { key: 'science', level: 'LVL_6', total: 'Science 2 Total', type: 'Science 2' },
  s('tactics', 'LVLTactics INT', 'Tactics Total'),
  s('wilderness_survival', 'LVLWilderness Survival INT', 'Wilderness Survival Total'),
  s('brawling', 'LVLBrawling DEX', 'Brawling Total'),
  s('evasion', 'LVLEvasion DEX', 'Evasion Total'),
  s('martial_arts', 'LVLMartial Arts x2 DEX', 'Martial Arts Total'),
  s('melee_weapon', 'LVLMelee Weapon DEX', 'Melee Weapon Total'),
  s('acting', 'LVLActing COOL', 'Acting Total'),
  { key: 'play_instrument', level: 'LVL_7', total: 'Play I 1 Total', type: 'Instrument 1' },
  { key: 'play_instrument', level: 'LVL_8', total: 'Play I 2 Total', type: 'Instrument 2' },
  s('archery', 'LVLArchery REF', 'Archery Total'),
  s('autofire', 'LVLAutofire x2 REF', 'Autofire Total'),
  s('handgun', 'Handgun', 'Handgun Total'),
  s('heavy_weapons', 'LVLHeavy Weapons x2 REF', 'HW Total'),
  s('shoulder_arms', 'LVLShoulder Arms REF', 'Shoulder Arms Total'),
  s('bribery', 'LVLBribery COOL', 'Bribery Total'),
  s('conversation', 'LVLConversation EMP', 'Conversation Total'),
  s('human_perception', 'LVLHuman Perception EMP', 'Human Perception Total'),
  s('interrogation', 'LVLInterrogation COOL', 'Interrogation Total'),
  s('persuasion', 'LVLPersuasion COOL', 'Persuasion Total'),
  s('personal_grooming', 'LVLPersonal Grooming COOL', 'Personal Grooming Total'),
  s('streetwise', 'LVLStreetwise COOL', 'Streetwise Total'),
  s('trading', 'LVLTrading COOL', 'Trading Total'),
  s('wardrobe_style', 'LVLWardrobe  Style COOL', 'W&S Total'),
  s('air_vehicle_tech', 'LVLAir Vehicle Tech TECH', 'Air V Tech Total'),
  s('basic_tech', 'LVLBasic Tech TECH', 'Basic Tech Total'),
  s('cybertech', 'LVLCybertech TECH', 'Cybertech Total'),
  s('demolitions', 'LVLDemolitions x2 TECH', 'Demolitions Total'),
  s('electronics_security', 'LVLElectronicsSecurity Tech x2 TECH', 'E/S Total'),
  s('first_aid', 'LVLFirst Aid TECH', 'First Aid Total'),
  s('forgery', 'LVLForgery TECH', 'Forgery Total'),
  s('land_vehicle_tech', 'LVLLand Vehicle Tech TECH', 'Land Vehicle Tech Total'),
  s('paint_draw_sculpt', 'LVLPaintDrawSculpt TECH', 'P/D/S Total'),
  s('paramedic', 'LVLParamedic x2 TECH', 'Paramedic Total'),
  s('photography_film', 'LVLPhotographyFilm TECH', 'Photograph/Film Total'),
  s('pick_lock', 'LVLPick Lock TECH', 'Pick Lock Total'),
  s('pick_pocket', 'LVLPick Pocket TECH', 'Pick Pocket Total'),
  s('sea_vehicle_tech', 'LVLSea Vehicle Tech TECH', 'Sea Vehicle Tech Total'),
  s('weaponstech', 'Weaponstech', 'Weaponstech Total'),
]

/** Stat boxes. The sheet repeats each in every skill row (one shared field). */
const STAT_FIELD: Partial<Record<StatKey, string>> = { int: 'INT', ref: 'REF', dex: 'DEX', tech: 'TECH', cool: 'COOL', will: 'WILL', move: 'MOVE', body: 'BODY' }

/** Cyberware page: body-part sections have a tick box; [name, data] boxes per row. */
const CYBER_FIELDS: Record<CyberSection, { box?: string; rows: [string, string][] }> = (() => {
  const rows = (n: number, name: (i: number) => string, data: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => [name(i + 1), data(i + 1)] as [string, string])
  return {
    cyberaudio: { box: 'Audio Box', rows: rows(3, i => `Audio ${i}`, i => `A Data ${i}`) },
    right_eye: { box: 'R Eye Box', rows: rows(3, i => `R Eye ${i}`, i => `RE Data ${i}`) },
    left_eye: { box: 'L Eye Box', rows: rows(3, i => `L Eye ${i}`, i => `LE Data ${i}`) },
    right_arm: { box: 'R Arm Box', rows: rows(4, i => `R Arm ${i}`, i => `RArm Data ${i}`) },
    left_arm: { box: 'L Arm Box', rows: rows(4, i => `L Arm ${i}`, i => `LArm Data ${i}`) },
    neural_link: { box: 'Link Box', rows: rows(5, i => `NLink ${i}`, i => `NLink Data ${i}`) },
    right_leg: { box: 'R Leg Box', rows: rows(3, i => `R Leg ${i}`, i => `R Leg Data ${i}`) },
    left_leg: { box: 'L Leg Box', rows: rows(3, i => `L Leg ${i}`, i => `L Leg Data ${i}`) },
    internal: { rows: rows(7, i => `IC ${i}`, i => `ICD${i}`) },
    external: { rows: rows(7, i => (i === 1 ? 'EC 1' : `EC${i}`), i => `ECD${i}`) },
    fashionware: { rows: rows(7, i => `FW${i}`, i => `FWD${i}`) },
    borgware: { rows: rows(7, i => `Borg${i}`, i => `BorgD${i}`) },
  }
})()

const WEAPON_ROWS = 6
const GEAR_ROWS = 18

/** Lifepath boxes on page 2, written into our Lifepath text as "Label: value" lines. */
const LIFEPATH_FIELDS: [string, string][] = [
  ['Cultural origins', 'Cultural Origins'],
  ['Personality', 'Personality'],
  ['Clothing style', 'Clothing Style'],
  ['Hairstyle', 'Hairstyle'],
  ['What do you value most', 'What Value Most'],
  ['Feelings about people', 'Feelings About People'],
  ['Most valued person', 'Who Value Most'],
  ['Most valued possession', 'Valued Possession'],
  ['Family background', 'Family Background'],
  ['Childhood environment', 'Childhood Env'],
  ['Family crisis', 'Family Crisis'],
  ['Life goals', 'Life Goals'],
]
const FRIEND = 'Friend'
const LOVE = 'Tragic love affair'
const ENEMY = 'Enemy'
const ENEMY_PARTS = ['Who', 'What Caused It', 'Throw At You', 'Happen'] as const
const enemyField = (part: (typeof ENEMY_PARTS)[number], i: number) => {
  if (part !== 'What Caused It') return `${part} ${i}`
  return i === 1 ? 'What Caused It' : `What Caused it ${i}`
}
const ROLE_LIFEPATH = 'Role-specific lifepath'
const REPUTATION_EVENTS = 'Reputation events'
const NOTES = 'Notes'
const AMMO = 'Ammunition'
const HOUSING_PARTS: [string, string][] = [['Housing', 'Housing'], ['Rent', 'Rent'], ['Lifestyle', 'Lifestyle']]
const SHIELD = 'Shield'

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const UNSPECIFIED = 'Unspecified'

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export interface CprImport {
  sheet: CprSheet
  /** Printed handle and aliases, for the review step. */
  name: string
  alias: string
  notes: string[]
}

export function cprFromForm(v: FormValues): CprImport {
  const sheet = newCprSheet()
  const notes: string[] = []

  sheet.handle = textOf(v, 'Handle')
  const roleText = textOf(v, 'Role')
  const role = ROLES.find(r => norm(r.label) === norm(roleText) || norm(r.key) === norm(roleText))
  sheet.role = role?.key ?? ''
  if (roleText && !role) notes.push(`Role "${roleText}" isn't one of the ten Roles; pick it on the sheet.`)
  sheet.roleRank = numOf(v, 'Role Ability Rank')
  sheet.roleNotes = textOf(v, 'Notes')

  for (const [k, f] of Object.entries(STAT_FIELD) as [StatKey, string][]) sheet.stats[k] = numOf(v, f)
  sheet.stats.luck = numOf(v, 'LUCK MAX')
  sheet.stats.emp = numOf(v, 'EMP MAX') ?? numOf(v, 'EMP')
  sheet.luck = { current: numOf(v, 'LUCK CURRENT') }
  const humanityMax = numOf(v, 'Max Humanity')
  const empMax = sheet.stats.emp === null ? null : sheet.stats.emp * 10
  sheet.humanity = {
    current: numOf(v, 'Current Humanity'),
    maxReduction: humanityMax !== null && empMax !== null && humanityMax < empMax ? empMax - humanityMax : null,
  }
  const hpMax = numOf(v, 'Max HP')
  const body = sheet.stats.body
  const will = sheet.stats.will
  const calc = body !== null && will !== null ? 10 + 5 * Math.ceil((body + will) / 2) : null
  sheet.hp = { current: numOf(v, 'Current HP'), maxOverride: hpMax !== null && hpMax !== calc ? hpMax : null }

  // Skills: drop the defaults for typed skills; the sheet says which it has.
  for (const id of Object.keys(sheet.skills)) if (skillDef(sheet.skills[id].key)?.typed) delete sheet.skills[id]
  for (const slot of CPR_SLOTS) {
    const level = numOf(v, slot.level)
    const def = skillDef(slot.key)
    if (!def?.typed) {
      if (level !== null) sheet.skills[slot.key] = { key: slot.key, type: '', level }
      continue
    }
    const typed = slot.fixedType ?? (slot.type ? textOf(v, slot.type) : '')
    if (!slot.fixedType && !typed && (level ?? 0) === 0) continue
    if (!typed) notes.push(`${def.label} had no specialisation; saved as "${UNSPECIFIED}".`)
    const type = typed || UNSPECIFIED
    sheet.skills[skillId(slot.key, type)] = { key: slot.key, type, level: level ?? (def.basic && slot.fixedType ? 2 : 0) }
  }

  sheet.armor = {
    head: { name: textOf(v, 'Head Armor'), sp: numOf(v, 'SPHead'), spMax: numOf(v, 'SPHead') },
    body: { name: textOf(v, 'Body Armor'), sp: numOf(v, 'SPBody'), spMax: numOf(v, 'SPBody') },
    notes: textOf(v, 'Shield') || textOf(v, 'SPShield') ? `${SHIELD}: ${[textOf(v, 'Shield'), textOf(v, 'SPShield') && `SP ${textOf(v, 'SPShield')}`].filter(Boolean).join(', ')}` : '',
  }
  for (let i = 1; i <= WEAPON_ROWS; i++) {
    const w = {
      name: textOf(v, `WEAPONRow${i}`),
      skill: '',
      damage: textOf(v, `DMGRow${i}`),
      rof: textOf(v, `ROFRow${i}`),
      magazine: textOf(v, `AMMORow${i}`),
      notes: textOf(v, `NOTESRow${i}`),
    }
    if (Object.values(w).some(Boolean)) sheet.weapons.push(w)
  }
  if (sheet.weapons.length) notes.push('The official sheet has no skill column for weapons; set each weapon\'s skill to roll from it.')

  for (const section of CYBER_SECTIONS) {
    const f = CYBER_FIELDS[section.key]
    if (f.box && tickedOf(v, f.box)) sheet.foundations[section.key] = { fitted: true, humanityLoss: null }
    for (const [nameF, dataF] of f.rows) {
      const name = textOf(v, nameF)
      const data = textOf(v, dataF)
      if (name || data) sheet.cyberware.push({ section: section.key, name: name || data, notes: name ? data : '', humanityLoss: null })
    }
  }

  sheet.criticalInjuries = textOf(v, 'Critical Injuries')
  sheet.addictions = textOf(v, 'ADDICTIONS')
  sheet.reputation = numOf(v, 'Reputation')
  sheet.ip = numOf(v, 'Current IP')
  sheet.eddies = numOf(v, 'Cash')
  const gear: string[] = []
  for (let i = 1; i <= GEAR_ROWS; i++) {
    const item = textOf(v, `Gear ${i}`)
    const note = textOf(v, `Gear Notes ${i}`)
    if (item || note) gear.push(item && note ? `${item} — ${note}` : item || note)
  }
  if (textOf(v, 'Ammo')) gear.push(`${AMMO}: ${textOf(v, 'Ammo')}`)
  sheet.gear = gear.join('\n')
  sheet.fashion = textOf(v, 'FASHION')
  sheet.housing = HOUSING_PARTS.map(([label, f]) => (textOf(v, f) ? `${label}: ${textOf(v, f)}` : '')).filter(Boolean).join('\n')

  const lines = LIFEPATH_FIELDS.map(([label, f]) => (textOf(v, f) ? `${label}: ${textOf(v, f)}` : '')).filter(Boolean)
  for (let i = 1; i <= 3; i++) {
    if (textOf(v, `Friend ${i}`)) lines.push(`${FRIEND}: ${textOf(v, `Friend ${i}`)}`)
  }
  for (let i = 1; i <= 3; i++) {
    if (textOf(v, `Love Affair ${i}`)) lines.push(`${LOVE}: ${textOf(v, `Love Affair ${i}`)}`)
  }
  for (let i = 1; i <= 3; i++) {
    const parts = ENEMY_PARTS.map(p => textOf(v, enemyField(p, i)))
    if (parts.some(Boolean)) lines.push(`${ENEMY}: ${parts.join(' / ')}`)
  }
  const { rest, blocks } = splitHeadings(textOf(v, 'ROLE SPECIFIC LIFEPATH'), [NOTES])
  sheet.notes = blocks[NOTES] ?? ''
  sheet.lifepath = joinHeadings(lines.join('\n'), [
    [ROLE_LIFEPATH, rest],
    [REPUTATION_EVENTS, textOf(v, 'Reputation Events')],
  ])

  return { sheet, name: sheet.handle, alias: textOf(v, 'Aliases'), notes }
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export interface CprExport {
  values: FormValues
  notes: string[]
}

export function cprToForm(sheet: CprSheet, derived: CprDerived, who: { name: string; aliases: string[] }): CprExport {
  const values: FormValues = {}
  const notes: string[] = []
  const set = (name: string, value: string | boolean) => {
    values[name] = value
  }

  set('Handle', sheet.handle || who.name)
  set('Aliases', who.aliases.join(', '))
  const role = roleOf(sheet.role)
  set('Role', role?.label ?? '')
  set('Role Ability', role?.ability ?? '')
  set('Role Ability Rank', numText(sheet.roleRank))
  set('Notes', sheet.roleNotes)

  for (const [k, f] of Object.entries(STAT_FIELD) as [StatKey, string][]) set(f, numText(sheet.stats[k]))
  set('LUCK MAX', numText(sheet.stats.luck))
  set('LUCK CURRENT', numText(sheet.luck.current ?? sheet.stats.luck))
  set('EMP MAX', numText(sheet.stats.emp))
  set('EMP', numText(currentEmp(sheet.stats.emp, sheet.humanity.current)))
  const hpMax = sheet.hp.maxOverride ?? derived.hpMax
  set('Max HP', numText(hpMax))
  set('Current HP', numText(sheet.hp.current ?? hpMax))
  set('Seriously Wounded Threshhold', numText(hpMax === null ? null : Math.ceil(hpMax / 2)))
  set('Death Save', numText(derived.deathSave))
  set('Max Humanity', numText(derived.humanityMax))
  set('Current Humanity', numText(sheet.humanity.current ?? derived.humanityMax))

  const ordered = orderedSkills(sheet.skills).map(([, x]) => x)
  const used = new Set<(typeof ordered)[number]>()
  for (const slot of CPR_SLOTS) {
    const skill =
      (slot.fixedType && ordered.find(x => x.key === slot.key && !used.has(x) && norm(x.type) === norm(slot.fixedType!))) ||
      (!slot.fixedType && ordered.find(x => x.key === slot.key && !used.has(x)))
    if (!skill) continue
    used.add(skill)
    set(slot.level, numText(skill.level))
    set(slot.total, numText(skillBase(sheet, skill)))
    if (slot.type) set(slot.type, skill.type)
  }
  const left = ordered.filter(x => !used.has(x) && (x.level ?? 0) > 0)
  if (left.length) notes.push(`No room on the official sheet for: ${left.map(x => `${skillLabel(x)} ${x.level}`).join(', ')}.`)

  set('Head Armor', sheet.armor.head.name)
  set('SPHead', numText(sheet.armor.head.sp))
  set('Body Armor', sheet.armor.body.name)
  set('SPBody', numText(sheet.armor.body.sp))
  const shield = /^shield:\s*(.*)$/im.exec(sheet.armor.notes)
  if (shield) {
    const sp = /^(.*?)(?:,\s*)?SP\s*(\d+)\s*$/i.exec(shield[1])
    set('Shield', sp ? sp[1].trim() : shield[1])
    if (sp) set('SPShield', sp[2])
  }

  sheet.weapons.slice(0, WEAPON_ROWS).forEach((w, i) => {
    const n = i + 1
    set(`WEAPONRow${n}`, w.name)
    set(`DMGRow${n}`, w.damage)
    set(`AMMORow${n}`, w.magazine)
    set(`ROFRow${n}`, w.rof)
    set(`NOTESRow${n}`, w.notes)
  })
  if (sheet.weapons.length > WEAPON_ROWS) notes.push(`Only ${WEAPON_ROWS} weapons fit; left off: ${sheet.weapons.slice(WEAPON_ROWS).map(w => w.name).join(', ')}.`)

  const dropped: string[] = []
  for (const section of CYBER_SECTIONS) {
    const f = CYBER_FIELDS[section.key]
    if (f.box) set(f.box, sheet.foundations[section.key]?.fitted === true)
    const pieces = sheet.cyberware.filter(c => c.section === section.key)
    pieces.slice(0, f.rows.length).forEach((c, i) => {
      set(f.rows[i][0], c.name)
      set(f.rows[i][1], c.notes)
    })
    dropped.push(...pieces.slice(f.rows.length).map(c => c.name))
  }
  if (dropped.length) notes.push(`No room on the official sheet for this cyberware: ${dropped.join(', ')}.`)

  set('Critical Injuries', sheet.criticalInjuries)
  set('ADDICTIONS', sheet.addictions)
  set('Reputation', numText(sheet.reputation))
  set('Current IP', numText(sheet.ip))
  set('Cash', numText(sheet.eddies))

  const gearLines = sheet.gear.split(/\r?\n/).map(x => x.trim()).filter(Boolean)
  const ammo = gearLines.filter(x => x.toLowerCase().startsWith(`${AMMO.toLowerCase()}:`))
  const items = gearLines.filter(x => !ammo.includes(x))
  if (ammo.length) set('Ammo', ammo.map(x => x.slice(AMMO.length + 1).trim()).join('; '))
  items.slice(0, GEAR_ROWS).forEach((line, i) => {
    const [item, ...rest] = line.split(/\s+[—–-]\s+/)
    set(`Gear ${i + 1}`, item)
    set(`Gear Notes ${i + 1}`, rest.join(' — '))
  })
  if (items.length > GEAR_ROWS) notes.push(`Only ${GEAR_ROWS} gear rows fit; left off: ${items.slice(GEAR_ROWS).join(', ')}.`)
  set('FASHION', sheet.fashion)

  const housing = splitHeadings(sheet.housing, HOUSING_PARTS.map(([label]) => label))
  for (const [label, f] of HOUSING_PARTS) set(f, housing.blocks[label] ?? '')
  if (housing.rest) set('Housing', [housing.blocks['Housing'], housing.rest].filter(Boolean).join(', '))

  // Lifepath: labelled lines go to their boxes; anything else to Role-specific lifepath.
  const labels = [...LIFEPATH_FIELDS.map(([l]) => l), FRIEND, LOVE, ENEMY, ROLE_LIFEPATH, REPUTATION_EVENTS]
  const other: string[] = []
  const friends: string[] = []
  const loves: string[] = []
  const enemies: string[] = []
  let roleLifepath = ''
  let reputationEvents = ''
  const lp = splitLines(sheet.lifepath, labels)
  for (const [label, text] of lp) {
    if (label === null) other.push(text)
    else if (label === FRIEND) friends.push(text)
    else if (label === LOVE) loves.push(text)
    else if (label === ENEMY) enemies.push(text)
    else if (label === ROLE_LIFEPATH) roleLifepath = text
    else if (label === REPUTATION_EVENTS) reputationEvents = text
    else set(LIFEPATH_FIELDS.find(([l]) => l === label)![1], text)
  }
  friends.slice(0, 3).forEach((t, i) => set(`Friend ${i + 1}`, t))
  loves.slice(0, 3).forEach((t, i) => set(`Love Affair ${i + 1}`, t))
  enemies.slice(0, 3).forEach((t, i) => {
    const parts = t.split(/\s*\/\s*/)
    ENEMY_PARTS.forEach((p, j) => set(enemyField(p, i + 1), parts[j] ?? ''))
  })
  const overflow = [...friends.slice(3).map(t => `${FRIEND}: ${t}`), ...loves.slice(3).map(t => `${LOVE}: ${t}`), ...enemies.slice(3).map(t => `${ENEMY}: ${t}`)]
  set('Reputation Events', reputationEvents)
  set('ROLE SPECIFIC LIFEPATH', joinHeadings([roleLifepath, ...other, ...overflow].filter(Boolean).join('\n'), [[NOTES, sheet.notes]]))
  return { values, notes }
}

/** Lifepath text → [label or null, text] per labelled block (continuation lines join their block). */
function splitLines(text: string, labels: string[]): [string | null, string][] {
  const out: [string | null, string][] = []
  const lower = labels.map(l => l.toLowerCase())
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const hit = lower.findIndex(l => line.toLowerCase().startsWith(`${l}:`))
    if (hit >= 0) out.push([labels[hit], line.slice(labels[hit].length + 1).trim()])
    else if (out.length && out[out.length - 1][0] !== null) out[out.length - 1][1] += `\n${line}`
    else out.push([null, line])
  }
  return out
}
