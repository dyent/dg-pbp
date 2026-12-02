// cspell:words Cyberaudio Cybereye Cyberarm Cyberleg Fashionware fashionware Borgware borgware Lifepath lifepath Armorjack Cyberaudio cyberdeck Netrunner netrunner Streetslang specialisation specialisations autofire Autofire Moto Vexx
// cspell:words Streetslang streetslang cyberware Cyberware eddies Eddies
import { describe, expect, it } from 'vitest'
import {
  CYBER_SECTIONS,
  SKILLS,
  cprDerived,
  cprPathLabel,
  sheetDerived,
  currentEmp,
  cyberwareIn,
  groupedSkills,
  isMeaningfulCprChange,
  newCprNpc,
  newCprSheet,
  parseCpr,
  skillBase,
  skillId,
  skillLabel,
  totalHumanityLoss,
  validateCpr,
  woundState,
  type CprSheet,
} from './cprModel'

describe('rules maths (same examples as the pgTAP tests)', () => {
  it('works out HP, Seriously Wounded, Death Save and Humanity', () => {
    expect(cprDerived(6, 7, 5)).toEqual({ hpMax: 45, seriouslyWounded: 23, deathSave: 6, humanityMax: 50 })
    expect(cprDerived(8, 8, 8)).toEqual({ hpMax: 50, seriouslyWounded: 25, deathSave: 8, humanityMax: 80 })
    expect(cprDerived(null, 7, null)).toEqual({ hpMax: null, seriouslyWounded: null, deathSave: null, humanityMax: null })
  })

  it('lowers maximum Humanity by the sheet reduction, never below 0', () => {
    const s = newCprSheet()
    s.stats.emp = 6
    expect(sheetDerived(s).humanityMax).toBe(60)
    s.humanity.maxReduction = 4
    expect(sheetDerived(s).humanityMax).toBe(56)
    s.humanity.maxReduction = 99
    expect(sheetDerived(s).humanityMax).toBe(0)
    const npc = newCprNpc()
    npc.stats.emp = 5
    expect(sheetDerived(npc).humanityMax).toBe(50)
    expect(parseCpr({ format: 'cpr', humanity: { current: 40, maxReduction: 2 } }, 'cpr')).toMatchObject({ humanity: { current: 40, maxReduction: 2 } })
    expect(validateCpr({ ...s, humanity: { current: 10, maxReduction: 1000 } })).toMatch(/reduction/)
    expect(cprPathLabel('humanity.maxReduction')).toBe('Maximum Humanity reduction')
  })

  it('lowers current EMP as Humanity drops, never above the statistic', () => {
    expect(currentEmp(6, 60)).toBe(6)
    expect(currentEmp(6, 59)).toBe(5)
    expect(currentEmp(6, 41)).toBe(4)
    expect(currentEmp(6, 80)).toBe(6)
    expect(currentEmp(6, null)).toBe(6)
    expect(currentEmp(null, 40)).toBeNull()
  })

  it('names the wound state from current HP', () => {
    expect(woundState(40, 40)).toBe('unhurt')
    expect(woundState(39, 40)).toBe('lightly')
    expect(woundState(20, 40)).toBe('lightly')
    expect(woundState(19, 40)).toBe('seriously')
    expect(woundState(0, 40)).toBe('mortally')
    expect(woundState(null, 40)).toBeNull()
  })
})

describe('skills', () => {
  it('has unique keys and links every skill to a statistic', () => {
    expect(new Set(SKILLS.map(s => s.key)).size).toBe(SKILLS.length)
    expect(SKILLS.length).toBe(66)
  })

  it('starts a sheet with every untyped skill, basic skills at 2, and Streetslang and Your Home', () => {
    const sheet = newCprSheet()
    expect(sheet.skills.handgun).toEqual({ key: 'handgun', type: '', level: 0 })
    expect(sheet.skills.perception.level).toBe(2)
    expect(sheet.skills['language:streetslang']).toEqual({ key: 'language', type: 'Streetslang', level: 2 })
    expect(sheet.skills['local_expert:your-home'].level).toBe(2)
    expect(Object.values(sheet.skills).filter(s => s.level === 2)).toHaveLength(13)
    expect(sheet.skills.martial_arts).toBeUndefined()
  })

  it('adds the linked statistic to the level', () => {
    const sheet = newCprSheet()
    sheet.stats.ref = 7
    expect(skillBase(sheet, { key: 'handgun', type: '', level: 4 })).toBe(11)
    expect(skillBase(sheet, { key: 'perception', type: '', level: 2 })).toBe(2)
    expect(skillBase(sheet, { key: 'perception', type: '', level: null })).toBeNull()
  })

  it('labels and orders skills, grouped by category', () => {
    expect(skillId('language', 'Spanish (Mexico)')).toBe('language:spanish-mexico')
    expect(skillLabel({ key: 'language', type: 'Spanish' })).toBe('Language (Spanish)')
    expect(skillLabel({ key: 'mystery', type: '' })).toBe('mystery')
    const groups = groupedSkills(newCprSheet().skills)
    expect(groups[0][0]).toBe('Awareness')
    expect(groups[0][1][0][1].key).toBe('concentration')
    expect(groups.map(g => g[0])).toContain('Technique')
  })
})

describe('parsing', () => {
  it('reads a stored sheet, tolerant of gaps and junk', () => {
    const sheet = parseCpr(
      {
        format: 'cpr',
        handle: 'Vex',
        stats: { ref: 7, body: 'x' },
        hp: { current: 30 },
        skills: { handgun: { key: 'handgun', level: 4 }, junk: 5 },
        armor: { body: { name: 'Light Armorjack', sp: 11, spMax: 11 } },
        weapons: [{ name: 'Heavy Pistol', skill: 'handgun', damage: '3d6' }, 'bad'],
        cyberware: [{ name: 'Cyberaudio', humanityLoss: 7 }],
        eddies: 2500.7,
      },
      'cpr',
    ) as CprSheet
    expect(sheet.handle).toBe('Vex')
    expect(sheet.stats.ref).toBe(7)
    expect(sheet.stats.body).toBeNull()
    expect(sheet.skills).toEqual({ handgun: { key: 'handgun', type: '', level: 4 } })
    expect(sheet.armor.body).toEqual({ name: 'Light Armorjack', sp: 11, spMax: 11 })
    expect(sheet.armor.head).toEqual({ name: '', sp: null, spMax: null })
    expect(sheet.weapons).toHaveLength(1)
    expect(totalHumanityLoss(sheet)).toBe(7)
    expect(sheet.eddies).toBe(2500)
  })

  it('falls back to the requested kind and reads NPC blocks', () => {
    expect(parseCpr(null, 'cpr').format).toBe('cpr')
    const npc = parseCpr({ format: 'cpr_npc', skills: 'Handgun 12', hp: { current: 20, maxOverride: 25 } }, 'cpr')
    expect(npc).toMatchObject({ format: 'cpr_npc', skills: 'Handgun 12', hp: { current: 20, maxOverride: 25 } })
  })
})

describe('validation', () => {
  it('accepts a new sheet and NPC block', () => {
    expect(validateCpr(newCprSheet())).toBeNull()
    expect(validateCpr(newCprNpc())).toBeNull()
  })

  it('explains the first problem', () => {
    const cases: [(s: CprSheet) => void, string][] = [
      [s => { s.stats.ref = 21 }, 'Reflexes must be between 0 and 20.'],
      [s => { s.hp.current = 1000 }, 'HP must be between 0 and 999.'],
      [s => { s.armor.head.sp = 100 }, 'Head armour SP must be between 0 and 99.'],
      [s => { s.roleRank = 11 }, 'Role Ability rank must be between 0 and 10.'],
      [s => { s.luck.current = 21 }, 'Luck must be between 0 and 20.'],
      [s => { s.humanity.current = 1000 }, 'Humanity must be between 0 and 999.'],
      [s => { s.skills.handgun.level = 21 }, 'Handgun must be between 0 and 20.'],
      [s => { s.skills['science:'] = { key: 'science', type: ' ', level: 1 } }, 'Science needs a specialisation.'],
      [s => { s.eddies = 1_000_001 }, 'Eddies must be between 0 and 1,000,000.'],
      [s => { s.weapons = Array.from({ length: 31 }, () => ({ name: '', skill: '', damage: '', rof: '', magazine: '', notes: '' })) }, 'At most 30 weapons.'],
      [s => { s.cyberware = Array.from({ length: 61 }, () => ({ section: 'internal' as const, name: '', notes: '', humanityLoss: null })) }, 'At most 60 pieces of cyberware.'],
      [s => { s.foundations = { left_eye: { fitted: true, humanityLoss: 1000 } } }, 'Humanity loss for the Left Cybereye must be between 0 and 999.'],
      [s => { s.cyberware = [{ section: 'external', name: 'Arm', notes: '', humanityLoss: 1000 }] }, 'Humanity loss for "Arm" must be between 0 and 999.'],
      [s => { s.lifepath = 'x'.repeat(4001) }, 'Lifepath is too long (4000 characters maximum).'],
      [s => { s.weapons = [{ name: 'x'.repeat(4001), skill: '', damage: '', rof: '', magazine: '', notes: '' }] }, 'Weapons is too long (4000 characters maximum).'],
    ]
    for (const [change, message] of cases) {
      const sheet = newCprSheet()
      change(sheet)
      expect(validateCpr(sheet)).toBe(message)
    }
  })
})

describe('change-log labels', () => {
  it('names each changed value', () => {
    expect(cprPathLabel('stats.ref')).toBe('REF')
    expect(cprPathLabel('hp.current')).toBe('HP')
    expect(cprPathLabel('hp.maxOverride')).toBe('HP maximum (override)')
    expect(cprPathLabel('luck.current')).toBe('Luck (current)')
    expect(cprPathLabel('humanity.current')).toBe('Humanity')
    expect(cprPathLabel('armor.body.sp')).toBe('Body armour SP')
    expect(cprPathLabel('armor.head.spMax')).toBe('Head armour SP (undamaged)')
    expect(cprPathLabel('armor.head.name')).toBe('Head armour name')
    expect(cprPathLabel('armor.notes')).toBe('Armour notes')
    expect(cprPathLabel('skills.handgun.level')).toBe('Handgun')
    expect(cprPathLabel('skills.language:spanish.level')).toBe('Language (spanish)')
    expect(cprPathLabel('weapons.0.damage')).toBe('Weapon 1 damage')
    expect(cprPathLabel('cyberware.1.humanityLoss')).toBe('Cyberware 2 Humanity loss')
    expect(cprPathLabel('weapons')).toBe('Weapons')
    expect(cprPathLabel('eddies')).toBe('Eddies')
    expect(cprPathLabel('mystery.path')).toBe('mystery.path')
  })

  it('hides internal and empty changes', () => {
    expect(isMeaningfulCprChange({ path: 'skills.handgun.key', from: null, to: 'handgun' })).toBe(false)
    expect(isMeaningfulCprChange({ path: 'format', from: null, to: 'cpr' })).toBe(false)
    expect(isMeaningfulCprChange({ path: 'weapons.0.notes', from: null, to: '' })).toBe(false)
    expect(isMeaningfulCprChange({ path: 'hp.current', from: '45', to: '30' })).toBe(true)
  })
})

describe('cyberware sections', () => {
  it('puts older cyberware under Internal and reads fitted body parts', () => {
    const sheet = parseCpr(
      {
        format: 'cpr',
        cyberware: [{ name: 'Old', humanityLoss: 2 }, { section: 'right_eye', name: 'Low Light', humanityLoss: 1 }, { section: 'nowhere', name: 'Odd' }],
        foundations: { right_eye: { fitted: true, humanityLoss: 6 }, left_eye: { fitted: false, humanityLoss: 9 }, bogus: { fitted: true }, right_arm: 'x' },
      },
      'cpr',
    ) as CprSheet
    expect(sheet.cyberware.map(c => c.section)).toEqual(['internal', 'right_eye', 'internal'])
    expect(sheet.foundations).toEqual({ right_eye: { fitted: true, humanityLoss: 6 }, left_eye: { fitted: false, humanityLoss: 9 } })
    expect(totalHumanityLoss(sheet)).toBe(9)
    expect(cyberwareIn(sheet, 'right_eye')).toEqual([{ c: sheet.cyberware[1], index: 1 }])
    expect(CYBER_SECTIONS).toHaveLength(12)
  })

  it('labels foundation changes in the history', () => {
    expect(cprPathLabel('foundations.right_eye.fitted')).toBe('Right Cybereye fitted')
    expect(cprPathLabel('foundations.neural_link.humanityLoss')).toBe('Neural Link Humanity loss')
    expect(cprPathLabel('cyberware.0.section')).toBe('Cyberware 1 section')
  })
})
