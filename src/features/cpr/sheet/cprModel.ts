// cspell:words Cyberaudio Cybereye Cyberarm Cyberleg Fashionware fashionware Borgware borgware Lifepath lifepath Armorjack Cyberaudio cyberdeck Netrunner netrunner Streetslang specialisation specialisations autofire Autofire Moto Vexx
// cspell:words Rockerboy Netrunner Medtech Lawman Nomad Weaponstech Streetslang streetslang eddies Eddies Cybertech cyberware Cyberware cyberdeck
// Cyberpunk RED character sheet: data shape, defaults, and the rules maths
// mirrored from the database (cpr_derived) so the editor can preview values
// while typing. The database stays the source of truth: the read view returns
// its own calculated values, and cprModel.test.ts pins the same examples as
// the pgTAP tests. Names and numbers only; no rules text.

export const STAT_KEYS = ['int', 'ref', 'dex', 'tech', 'cool', 'will', 'luck', 'move', 'body', 'emp'] as const
export type StatKey = (typeof STAT_KEYS)[number]

export const STAT_LABELS: Record<StatKey, string> = {
  int: 'Intelligence',
  ref: 'Reflexes',
  dex: 'Dexterity',
  tech: 'Technique',
  cool: 'Cool',
  will: 'Willpower',
  luck: 'Luck',
  move: 'Movement',
  body: 'Body',
  emp: 'Empathy',
}

export const statAbbr = (k: StatKey) => k.toUpperCase()

export const ROLES = [
  { key: 'rockerboy', label: 'Rockerboy', ability: 'Charismatic Impact' },
  { key: 'solo', label: 'Solo', ability: 'Combat Awareness' },
  { key: 'netrunner', label: 'Netrunner', ability: 'Interface' },
  { key: 'tech', label: 'Tech', ability: 'Maker' },
  { key: 'medtech', label: 'Medtech', ability: 'Medicine' },
  { key: 'media', label: 'Media', ability: 'Credibility' },
  { key: 'exec', label: 'Exec', ability: 'Teamwork' },
  { key: 'lawman', label: 'Lawman', ability: 'Backup' },
  { key: 'fixer', label: 'Fixer', ability: 'Operator' },
  { key: 'nomad', label: 'Nomad', ability: 'Moto' },
] as const

export const roleOf = (key: string) => ROLES.find(r => r.key === key)

export const SKILL_GROUPS = [
  'Awareness',
  'Body',
  'Control',
  'Education',
  'Fighting',
  'Performance',
  'Ranged Weapon',
  'Social',
  'Technique',
] as const
export type SkillGroup = (typeof SKILL_GROUPS)[number]

export interface SkillDef {
  key: string
  label: string
  stat: StatKey
  group: SkillGroup
  /** Costs double to improve (×2 on the sheet). */
  double?: boolean
  /** Every character starts with at least 2 in it. */
  basic?: boolean
  /** Needs a specialisation and can repeat, e.g. Language (Spanish). */
  typed?: boolean
  /** Specialisation a new sheet starts with (Language: Streetslang). */
  defaultType?: string
}

export const SKILLS: SkillDef[] = [
  // Awareness
  { key: 'concentration', label: 'Concentration', stat: 'will', group: 'Awareness', basic: true },
  { key: 'conceal_reveal', label: 'Conceal/Reveal Object', stat: 'int', group: 'Awareness' },
  { key: 'lip_reading', label: 'Lip Reading', stat: 'int', group: 'Awareness' },
  { key: 'perception', label: 'Perception', stat: 'int', group: 'Awareness', basic: true },
  { key: 'tracking', label: 'Tracking', stat: 'int', group: 'Awareness' },
  // Body
  { key: 'athletics', label: 'Athletics', stat: 'dex', group: 'Body', basic: true },
  { key: 'contortionist', label: 'Contortionist', stat: 'dex', group: 'Body' },
  { key: 'dance', label: 'Dance', stat: 'dex', group: 'Body' },
  { key: 'endurance', label: 'Endurance', stat: 'will', group: 'Body' },
  { key: 'resist_torture', label: 'Resist Torture/Drugs', stat: 'will', group: 'Body' },
  { key: 'stealth', label: 'Stealth', stat: 'dex', group: 'Body', basic: true },
  // Control
  { key: 'drive_land', label: 'Drive Land Vehicle', stat: 'ref', group: 'Control' },
  { key: 'pilot_air', label: 'Pilot Air Vehicle', stat: 'ref', group: 'Control', double: true },
  { key: 'pilot_sea', label: 'Pilot Sea Vehicle', stat: 'ref', group: 'Control' },
  { key: 'riding', label: 'Riding', stat: 'ref', group: 'Control' },
  // Education
  { key: 'accounting', label: 'Accounting', stat: 'int', group: 'Education' },
  { key: 'animal_handling', label: 'Animal Handling', stat: 'int', group: 'Education' },
  { key: 'bureaucracy', label: 'Bureaucracy', stat: 'int', group: 'Education' },
  { key: 'business', label: 'Business', stat: 'int', group: 'Education' },
  { key: 'composition', label: 'Composition', stat: 'int', group: 'Education' },
  { key: 'criminology', label: 'Criminology', stat: 'int', group: 'Education' },
  { key: 'cryptography', label: 'Cryptography', stat: 'int', group: 'Education' },
  { key: 'deduction', label: 'Deduction', stat: 'int', group: 'Education' },
  { key: 'education', label: 'Education', stat: 'int', group: 'Education', basic: true },
  { key: 'gamble', label: 'Gamble', stat: 'int', group: 'Education' },
  { key: 'language', label: 'Language', stat: 'int', group: 'Education', typed: true, basic: true, defaultType: 'Streetslang' },
  { key: 'library_search', label: 'Library Search', stat: 'int', group: 'Education' },
  { key: 'local_expert', label: 'Local Expert', stat: 'int', group: 'Education', typed: true, basic: true, defaultType: 'Your Home' },
  { key: 'science', label: 'Science', stat: 'int', group: 'Education', typed: true },
  { key: 'tactics', label: 'Tactics', stat: 'int', group: 'Education' },
  { key: 'wilderness_survival', label: 'Wilderness Survival', stat: 'int', group: 'Education' },
  // Fighting
  { key: 'brawling', label: 'Brawling', stat: 'dex', group: 'Fighting', basic: true },
  { key: 'evasion', label: 'Evasion', stat: 'dex', group: 'Fighting', basic: true },
  { key: 'martial_arts', label: 'Martial Arts', stat: 'dex', group: 'Fighting', double: true, typed: true },
  { key: 'melee_weapon', label: 'Melee Weapon', stat: 'dex', group: 'Fighting' },
  // Performance
  { key: 'acting', label: 'Acting', stat: 'cool', group: 'Performance' },
  { key: 'play_instrument', label: 'Play Instrument', stat: 'tech', group: 'Performance', typed: true },
  // Ranged Weapon
  { key: 'archery', label: 'Archery', stat: 'ref', group: 'Ranged Weapon' },
  { key: 'autofire', label: 'Autofire', stat: 'ref', group: 'Ranged Weapon', double: true },
  { key: 'handgun', label: 'Handgun', stat: 'ref', group: 'Ranged Weapon' },
  { key: 'heavy_weapons', label: 'Heavy Weapons', stat: 'ref', group: 'Ranged Weapon', double: true },
  { key: 'shoulder_arms', label: 'Shoulder Arms', stat: 'ref', group: 'Ranged Weapon' },
  // Social
  { key: 'bribery', label: 'Bribery', stat: 'cool', group: 'Social' },
  { key: 'conversation', label: 'Conversation', stat: 'emp', group: 'Social', basic: true },
  { key: 'human_perception', label: 'Human Perception', stat: 'emp', group: 'Social', basic: true },
  { key: 'interrogation', label: 'Interrogation', stat: 'cool', group: 'Social' },
  { key: 'persuasion', label: 'Persuasion', stat: 'cool', group: 'Social', basic: true },
  { key: 'personal_grooming', label: 'Personal Grooming', stat: 'cool', group: 'Social' },
  { key: 'streetwise', label: 'Streetwise', stat: 'cool', group: 'Social' },
  { key: 'trading', label: 'Trading', stat: 'cool', group: 'Social' },
  { key: 'wardrobe_style', label: 'Wardrobe & Style', stat: 'cool', group: 'Social' },
  // Technique
  { key: 'air_vehicle_tech', label: 'Air Vehicle Tech', stat: 'tech', group: 'Technique' },
  { key: 'basic_tech', label: 'Basic Tech', stat: 'tech', group: 'Technique' },
  { key: 'cybertech', label: 'Cybertech', stat: 'tech', group: 'Technique' },
  { key: 'demolitions', label: 'Demolitions', stat: 'tech', group: 'Technique', double: true },
  { key: 'electronics_security', label: 'Electronics/Security Tech', stat: 'tech', group: 'Technique', double: true },
  { key: 'first_aid', label: 'First Aid', stat: 'tech', group: 'Technique', basic: true },
  { key: 'forgery', label: 'Forgery', stat: 'tech', group: 'Technique' },
  { key: 'land_vehicle_tech', label: 'Land Vehicle Tech', stat: 'tech', group: 'Technique' },
  { key: 'paint_draw_sculpt', label: 'Paint/Draw/Sculpt', stat: 'tech', group: 'Technique' },
  { key: 'paramedic', label: 'Paramedic', stat: 'tech', group: 'Technique', double: true },
  { key: 'photography_film', label: 'Photography/Film', stat: 'tech', group: 'Technique' },
  { key: 'pick_lock', label: 'Pick Lock', stat: 'tech', group: 'Technique' },
  { key: 'pick_pocket', label: 'Pick Pocket', stat: 'tech', group: 'Technique' },
  { key: 'sea_vehicle_tech', label: 'Sea Vehicle Tech', stat: 'tech', group: 'Technique' },
  { key: 'weaponstech', label: 'Weaponstech', stat: 'tech', group: 'Technique' },
]

const SKILL_BY_KEY = new Map(SKILLS.map(s => [s.key, s]))
export const TYPED_SKILLS = SKILLS.filter(s => s.typed)
export const skillDef = (key: string) => SKILL_BY_KEY.get(key)

/** Skills a weapon can use (the Fighting and Ranged Weapon groups). */
export const WEAPON_SKILLS = SKILLS.filter(s => s.group === 'Ranged Weapon' || (s.group === 'Fighting' && s.key !== 'evasion'))

// ---------------------------------------------------------------------------
// Data shape
// ---------------------------------------------------------------------------

export interface CprSkill {
  /** Catalogue key, e.g. "handgun" or "language". */
  key: string
  /** Specialisation for typed skills, e.g. "Spanish". */
  type: string
  level: number | null
}

export interface ArmorPiece {
  name: string
  /** Current stopping power (goes down when the armour is hit). */
  sp: number | null
  /** Stopping power when undamaged. */
  spMax: number | null
}

export interface CprWeapon {
  name: string
  /** Skill key from WEAPON_SKILLS, or '' when not set. */
  skill: string
  damage: string
  rof: string
  magazine: string
  notes: string
}

/**
 * The sections of the paper sheet's cyberware page. Body-part sections have a
 * foundation (e.g. the Cybereye itself, ticked when fitted) that options go
 * into; the others are plain lists.
 */
export const CYBER_SECTIONS = [
  { key: 'cyberaudio', label: 'Cyberaudio Suite', foundation: true },
  { key: 'right_eye', label: 'Right Cybereye', foundation: true },
  { key: 'left_eye', label: 'Left Cybereye', foundation: true },
  { key: 'right_arm', label: 'Right Cyberarm', foundation: true },
  { key: 'left_arm', label: 'Left Cyberarm', foundation: true },
  { key: 'neural_link', label: 'Neural Link', foundation: true },
  { key: 'right_leg', label: 'Right Cyberleg', foundation: true },
  { key: 'left_leg', label: 'Left Cyberleg', foundation: true },
  { key: 'internal', label: 'Internal Cyberware', foundation: false },
  { key: 'external', label: 'External Cyberware', foundation: false },
  { key: 'fashionware', label: 'Fashionware', foundation: false },
  { key: 'borgware', label: 'Borgware', foundation: false },
] as const
export type CyberSection = (typeof CYBER_SECTIONS)[number]['key']
export const FOUNDATIONS = CYBER_SECTIONS.filter(s => s.foundation).map(s => s.key) as CyberSection[]
const SECTION_KEYS = new Set<string>(CYBER_SECTIONS.map(s => s.key))
export const sectionLabel = (key: string) => CYBER_SECTIONS.find(s => s.key === key)?.label ?? key

/** A body-part foundation: fitted or not, and the Humanity it cost. */
export interface CyberFoundation {
  fitted: boolean
  humanityLoss: number | null
}

export interface Cyberware {
  /** Which section of the sheet it belongs to (older sheets: Internal). */
  section: CyberSection
  name: string
  notes: string
  humanityLoss: number | null
}

export interface CprSheet {
  format: 'cpr'
  handle: string
  role: string
  roleRank: number | null
  roleNotes: string
  stats: Record<StatKey, number | null>
  hp: { current: number | null; maxOverride: number | null }
  luck: { current: number | null }
  /** maxReduction: how far some cyberware has lowered maximum Humanity (#62). */
  humanity: { current: number | null; maxReduction: number | null }
  /** Keyed by skill id: the catalogue key, or "key:specialisation" for typed skills. */
  skills: Record<string, CprSkill>
  armor: { head: ArmorPiece; body: ArmorPiece; notes: string }
  weapons: CprWeapon[]
  cyberware: Cyberware[]
  /** Body-part foundations, e.g. `right_eye`; missing = not fitted. */
  foundations: Partial<Record<CyberSection, CyberFoundation>>
  criticalInjuries: string
  addictions: string
  reputation: number | null
  ip: number | null
  eddies: number | null
  gear: string
  fashion: string
  housing: string
  lifepath: string
  notes: string
}

export interface CprNpc {
  format: 'cpr_npc'
  stats: Record<StatKey, number | null>
  hp: { current: number | null; maxOverride: number | null }
  armor: { head: ArmorPiece; body: ArmorPiece; notes: string }
  skills: string
  weapons: string
  cyberware: string
  notes: string
}

export type CprData = CprSheet | CprNpc

export const LIMITS = { text: 4000, number: 1_000_000, stat: 20, level: 20, rank: 10, sp: 99, hp: 999, humanity: 999, list: 30, cyberware: 60 } as const

// ---------------------------------------------------------------------------
// Rules maths (mirror of cpr_derived)
// ---------------------------------------------------------------------------

export interface CprDerived {
  hpMax: number | null
  seriouslyWounded: number | null
  deathSave: number | null
  humanityMax: number | null
}

export function cprDerived(body: number | null, will: number | null, emp: number | null): CprDerived {
  const hpMax = body !== null && will !== null ? 10 + 5 * Math.ceil((body + will) / 2) : null
  return {
    hpMax,
    seriouslyWounded: hpMax === null ? null : Math.ceil(hpMax / 2),
    deathSave: body,
    humanityMax: emp === null ? null : emp * 10,
  }
}

/** Calculated values; for a player sheet, maximum Humanity minus its reduction (mirror of cpr_get_sheet). */
export function sheetDerived(sheet: CprData): CprDerived {
  const d = cprDerived(sheet.stats.body, sheet.stats.will, sheet.stats.emp)
  if (sheet.format !== 'cpr' || d.humanityMax === null) return d
  return { ...d, humanityMax: Math.max(0, d.humanityMax - (sheet.humanity.maxReduction ?? 0)) }
}

/** Max HP: the override when set, else the calculated value. */
export const effectiveHpMax = (sheet: CprData, calc: number | null) => sheet.hp.maxOverride ?? calc

/** Current EMP after Humanity loss: Humanity ÷ 10 rounded down, never above the EMP statistic. */
export function currentEmp(emp: number | null, humanity: number | null): number | null {
  if (emp === null) return null
  if (humanity === null) return emp
  return Math.min(emp, Math.floor(humanity / 10))
}

export type WoundState = 'unhurt' | 'lightly' | 'seriously' | 'mortally'

/** Wound state from current HP. */
export function woundState(current: number | null, max: number | null): WoundState | null {
  if (current === null || max === null) return null
  if (current <= 0) return 'mortally'
  if (current < Math.ceil(max / 2)) return 'seriously'
  if (current < max) return 'lightly'
  return 'unhurt'
}

export const WOUND_LABELS: Record<WoundState, string> = {
  unhurt: 'Unhurt',
  lightly: 'Lightly Wounded',
  seriously: 'Seriously Wounded',
  mortally: 'Mortally Wounded',
}

/** STAT + level: the number added to a d10 roll. */
export function skillBase(sheet: CprSheet, skill: CprSkill): number | null {
  const def = skillDef(skill.key)
  const stat = def ? sheet.stats[def.stat] : null
  if (stat === null && skill.level === null) return null
  return (stat ?? 0) + (skill.level ?? 0)
}

export const totalHumanityLoss = (sheet: CprSheet) =>
  sheet.cyberware.reduce((sum, c) => sum + (c.humanityLoss ?? 0), 0) +
  Object.values(sheet.foundations).reduce((sum, f) => sum + (f?.fitted ? f.humanityLoss ?? 0 : 0), 0)

/** The pieces of cyberware in one section, with their place in the list. */
export const cyberwareIn = (sheet: CprSheet, section: CyberSection) =>
  sheet.cyberware.map((c, index) => ({ c, index })).filter(({ c }) => c.section === section)

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export function skillId(key: string, type = ''): string {
  // Letters and digits only, so ids stay readable in the change log's dotted paths.
  const slug = type.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  return slug ? `${key}:${slug}` : key
}

export function skillLabel(skill: Pick<CprSkill, 'key' | 'type'>): string {
  const label = skillDef(skill.key)?.label ?? skill.key
  return skill.type.trim() ? `${label} (${skill.type.trim()})` : label
}

/** Skills in sheet order: catalogue order, typed specialisations alphabetical. */
export function orderedSkills(skills: Record<string, CprSkill>): [string, CprSkill][] {
  const position = new Map(SKILLS.map((s, i) => [s.key, i]))
  return Object.entries(skills).sort(([, a], [, b]) => {
    const pa = position.get(a.key) ?? SKILLS.length
    const pb = position.get(b.key) ?? SKILLS.length
    return pa - pb || a.type.localeCompare(b.type)
  })
}

/** Skills grouped by category, in sheet order. */
export function groupedSkills(skills: Record<string, CprSkill>): [SkillGroup, [string, CprSkill][]][] {
  const ordered = orderedSkills(skills)
  return SKILL_GROUPS.map(g => [g, ordered.filter(([, s]) => skillDef(s.key)?.group === g)] as [SkillGroup, [string, CprSkill][]]).filter(
    ([, list]) => list.length > 0,
  )
}

// ---------------------------------------------------------------------------
// Defaults and parsing (stored JSON → typed sheet, tolerant of gaps)
// ---------------------------------------------------------------------------

const emptyStats = (): Record<StatKey, number | null> =>
  Object.fromEntries(STAT_KEYS.map(k => [k, null])) as Record<StatKey, number | null>

const emptyArmor = () => ({
  head: { name: '', sp: null, spMax: null },
  body: { name: '', sp: null, spMax: null },
  notes: '',
})

/** A new sheet: every skill listed, basic skills at 2, the rest at 0. */
export function newCprSheet(): CprSheet {
  const skills: Record<string, CprSkill> = {}
  for (const s of SKILLS) {
    if (s.typed && !s.defaultType) continue
    const type = s.defaultType ?? ''
    skills[skillId(s.key, type)] = { key: s.key, type, level: s.basic ? 2 : 0 }
  }
  return {
    format: 'cpr',
    handle: '',
    role: '',
    roleRank: null,
    roleNotes: '',
    stats: emptyStats(),
    hp: { current: null, maxOverride: null },
    luck: { current: null },
    humanity: { current: null, maxReduction: null },
    skills,
    armor: emptyArmor(),
    weapons: [],
    cyberware: [],
    foundations: {},
    criticalInjuries: '',
    addictions: '',
    reputation: null,
    ip: null,
    eddies: null,
    gear: '',
    fashion: '',
    housing: '',
    lifepath: '',
    notes: '',
  }
}

export function newCprNpc(): CprNpc {
  return {
    format: 'cpr_npc',
    stats: emptyStats(),
    hp: { current: null, maxOverride: null },
    armor: emptyArmor(),
    skills: '',
    weapons: '',
    cyberware: '',
    notes: '',
  }
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : null)
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : [])
const sub = (o: Obj, k: string): Obj => (isObj(o[k]) ? (o[k] as Obj) : {})

function parseStats(v: unknown): Record<StatKey, number | null> {
  const o = isObj(v) ? v : {}
  const stats = emptyStats()
  for (const k of STAT_KEYS) stats[k] = num(o[k])
  return stats
}

const parseArmorPiece = (o: Obj): ArmorPiece => ({ name: text(o.name), sp: num(o.sp), spMax: num(o.spMax) })

function parseArmor(v: unknown) {
  const o = isObj(v) ? v : {}
  return { head: parseArmorPiece(sub(o, 'head')), body: parseArmorPiece(sub(o, 'body')), notes: text(o.notes) }
}

const parseHp = (o: Obj) => ({ current: num(sub(o, 'hp').current), maxOverride: num(sub(o, 'hp').maxOverride) })

function parseSheet(o: Obj): CprSheet {
  const skills: Record<string, CprSkill> = {}
  for (const [id, raw] of Object.entries(sub(o, 'skills'))) {
    if (!isObj(raw)) continue
    skills[id] = { key: text(raw.key) || id.split(':')[0], type: text(raw.type), level: num(raw.level) }
  }
  return {
    format: 'cpr',
    handle: text(o.handle),
    role: text(o.role),
    roleRank: num(o.roleRank),
    roleNotes: text(o.roleNotes),
    stats: parseStats(o.stats),
    hp: parseHp(o),
    luck: { current: num(sub(o, 'luck').current) },
    humanity: { current: num(sub(o, 'humanity').current), maxReduction: num(sub(o, 'humanity').maxReduction) },
    skills,
    armor: parseArmor(o.armor),
    weapons: list(o.weapons).map(w => ({
      name: text(w.name),
      skill: text(w.skill),
      damage: text(w.damage),
      rof: text(w.rof),
      magazine: text(w.magazine),
      notes: text(w.notes),
    })),
    cyberware: list(o.cyberware).map(c => ({
      section: (SECTION_KEYS.has(text(c.section)) ? text(c.section) : 'internal') as CyberSection,
      name: text(c.name),
      notes: text(c.notes),
      humanityLoss: num(c.humanityLoss),
    })),
    foundations: Object.fromEntries(
      Object.entries(sub(o, 'foundations'))
        .filter(([k, v]) => FOUNDATIONS.includes(k as CyberSection) && isObj(v))
        .map(([k, v]) => [k, { fitted: (v as Obj).fitted === true, humanityLoss: num((v as Obj).humanityLoss) }]),
    ),
    criticalInjuries: text(o.criticalInjuries),
    addictions: text(o.addictions),
    reputation: num(o.reputation),
    ip: num(o.ip),
    eddies: num(o.eddies),
    gear: text(o.gear),
    fashion: text(o.fashion),
    housing: text(o.housing),
    lifepath: text(o.lifepath),
    notes: text(o.notes),
  }
}

function parseNpc(o: Obj): CprNpc {
  return {
    format: 'cpr_npc',
    stats: parseStats(o.stats),
    hp: parseHp(o),
    armor: parseArmor(o.armor),
    skills: text(o.skills),
    weapons: text(o.weapons),
    cyberware: text(o.cyberware),
    notes: text(o.notes),
  }
}

/** Stored JSON → sheet. Unknown or missing format falls back to `fallback`. */
export function parseCpr(data: unknown, fallback: 'cpr' | 'cpr_npc'): CprData {
  const o = isObj(data) ? data : {}
  const format = o.format === 'cpr' || o.format === 'cpr_npc' ? o.format : fallback
  return format === 'cpr' ? parseSheet(o) : parseNpc(o)
}

// ---------------------------------------------------------------------------
// Validation (the database checks again)
// ---------------------------------------------------------------------------

const outside = (v: number | null, max: number) => v !== null && (v < 0 || v > max)

/** First problem with a sheet, or null when it can be saved. */
export function validateCpr(sheet: CprData): string | null {
  for (const k of STAT_KEYS) {
    if (outside(sheet.stats[k], LIMITS.stat)) return `${STAT_LABELS[k]} must be between 0 and ${LIMITS.stat}.`
  }
  if (outside(sheet.hp.current, LIMITS.hp) || outside(sheet.hp.maxOverride, LIMITS.hp)) return `HP must be between 0 and ${LIMITS.hp}.`
  for (const part of ['head', 'body'] as const) {
    const a = sheet.armor[part]
    if (outside(a.sp, LIMITS.sp) || outside(a.spMax, LIMITS.sp)) return `${part === 'head' ? 'Head' : 'Body'} armour SP must be between 0 and ${LIMITS.sp}.`
  }
  if (sheet.format === 'cpr') {
    if (outside(sheet.roleRank, LIMITS.rank)) return `Role Ability rank must be between 0 and ${LIMITS.rank}.`
    if (outside(sheet.luck.current, LIMITS.stat)) return `Luck must be between 0 and ${LIMITS.stat}.`
    if (outside(sheet.humanity.current, LIMITS.humanity)) return `Humanity must be between 0 and ${LIMITS.humanity}.`
    if (outside(sheet.humanity.maxReduction, LIMITS.humanity)) return `The maximum Humanity reduction must be between 0 and ${LIMITS.humanity}.`
    for (const skill of Object.values(sheet.skills)) {
      if (outside(skill.level, LIMITS.level)) return `${skillLabel(skill)} must be between 0 and ${LIMITS.level}.`
      if (skillDef(skill.key)?.typed && !skill.type.trim()) return `${skillLabel(skill)} needs a specialisation.`
    }
    for (const [label, v] of [['Reputation', sheet.reputation], ['IP', sheet.ip], ['Eddies', sheet.eddies]] as const) {
      if (outside(v, LIMITS.number)) return `${label} must be between 0 and ${LIMITS.number.toLocaleString('en')}.`
    }
    if (sheet.weapons.length > LIMITS.list) return `At most ${LIMITS.list} weapons.`
    if (sheet.cyberware.length > LIMITS.cyberware) return `At most ${LIMITS.cyberware} pieces of cyberware.`
    for (const [k, f] of Object.entries(sheet.foundations)) if (outside(f?.humanityLoss ?? null, LIMITS.humanity)) return `Humanity loss for the ${sectionLabel(k)} must be between 0 and ${LIMITS.humanity}.`
    for (const c of sheet.cyberware) if (outside(c.humanityLoss, LIMITS.humanity)) return `Humanity loss for "${c.name}" must be between 0 and ${LIMITS.humanity}.`
  }
  const tooLong = findLongText(sheet)
  return tooLong ? `${tooLong} is too long (${LIMITS.text} characters maximum).` : null
}

function findLongText(value: unknown, path = 'A text box'): string | null {
  if (typeof value === 'string') return value.length > LIMITS.text ? path : null
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findLongText(item, path)
      if (hit) return hit
    }
  } else if (isObj(value)) {
    for (const [k, v] of Object.entries(value)) {
      const hit = findLongText(v, FIELD_LABELS[k] ?? path)
      if (hit) return hit
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Change-log labels (paths come from the database's flattened diff)
// ---------------------------------------------------------------------------

export const FIELD_LABELS: Record<string, string> = {
  handle: 'Handle',
  role: 'Role',
  roleRank: 'Role Ability rank',
  roleNotes: 'Role notes',
  criticalInjuries: 'Critical injuries',
  addictions: 'Addictions',
  reputation: 'Reputation',
  ip: 'Improvement Points',
  eddies: 'Eddies',
  gear: 'Gear',
  fashion: 'Fashion and style',
  housing: 'Housing and lifestyle',
  lifepath: 'Lifepath',
  notes: 'Notes',
  skills: 'Skills',
  weapons: 'Weapons',
  cyberware: 'Cyberware',
  format: 'Sheet type',
}

const PART_LABELS: Record<string, string> = {
  name: 'name',
  skill: 'skill',
  damage: 'damage',
  rof: 'ROF',
  magazine: 'magazine',
  notes: 'notes',
  humanityLoss: 'Humanity loss',
  section: 'section',
}

/** Changes worth showing the GM: drops a skill's internal key/specialisation and empty new values. */
export function isMeaningfulCprChange(change: { path: string; from: string | null; to: string | null }): boolean {
  const parts = change.path.split('.')
  if (parts[0] === 'skills' && (parts[2] === 'key' || parts[2] === 'type')) return false
  if (parts[0] === 'format') return false
  if (change.from === null && change.to === '') return false
  return true
}

/** "stats.ref" → "REF", "skills.handgun.level" → "Handgun", "armor.body.sp" → "Body armour SP", … */
export function cprPathLabel(path: string): string {
  const [head, a, b] = path.split('.')
  if (head === 'stats' && a) return a.toUpperCase()
  if (head === 'hp') return a === 'maxOverride' ? 'HP maximum (override)' : 'HP'
  if (head === 'luck') return 'Luck (current)'
  if (head === 'humanity') return a === 'maxReduction' ? 'Maximum Humanity reduction' : 'Humanity'
  if (head === 'armor' && a) {
    if (a === 'notes') return 'Armour notes'
    const piece = a === 'head' ? 'Head armour' : 'Body armour'
    return b === 'sp' ? `${piece} SP` : b === 'spMax' ? `${piece} SP (undamaged)` : `${piece} ${b ?? ''}`.trim()
  }
  if (head === 'skills' && a && b) {
    const [key, slug = ''] = a.split(':')
    return skillLabel({ key, type: slug.replace(/-/g, ' ') })
  }
  if (head === 'foundations' && a) return b === 'fitted' ? `${sectionLabel(a)} fitted` : `${sectionLabel(a)} Humanity loss`
  if ((head === 'weapons' || head === 'cyberware') && a !== undefined && /^\d+$/.test(a)) {
    const noun = head === 'weapons' ? 'Weapon' : 'Cyberware'
    return `${noun} ${Number(a) + 1}${b ? ` ${PART_LABELS[b] ?? b}` : ''}`
  }
  return FIELD_LABELS[head] ?? path
}
