// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
// cspell:words Armorjack Lifepath lifepath
import { describe, expect, it } from 'vitest'
import { CPR_PDF, CPR_SLOTS, cprFromForm, cprToForm } from './cprPdf'
import { newCprSheet, sheetDerived, skillId, SKILLS } from './cprModel'

function sample() {
  const s = newCprSheet()
  s.handle = 'Vex'
  s.role = 'solo'
  s.roleRank = 4
  s.roleNotes = 'Threat detection'
  s.stats = { int: 6, ref: 8, dex: 7, tech: 5, cool: 6, will: 6, luck: 5, move: 6, body: 7, emp: 5 }
  s.skills.handgun.level = 6
  s.skills.pilot_sea.level = 3
  s.skills.riding.level = 1
  s.skills[skillId('language', 'Spanish')] = { key: 'language', type: 'Spanish', level: 4 }
  s.skills[skillId('local_expert', 'Watson')] = { key: 'local_expert', type: 'Watson', level: 3 }
  s.skills[skillId('science', 'Chemistry')] = { key: 'science', type: 'Chemistry', level: 2 }
  s.skills[skillId('play_instrument', 'Guitar')] = { key: 'play_instrument', type: 'Guitar', level: 1 }
  s.armor = { head: { name: 'Helmet', sp: 7, spMax: 7 }, body: { name: 'Light Armorjack', sp: 11, spMax: 11 }, notes: 'Shield: Bulletproof, SP 10' }
  s.weapons = [{ name: 'Heavy Pistol', skill: '', damage: '3d6', rof: '2', magazine: '8', notes: 'Smart' }]
  s.foundations.right_eye = { fitted: true, humanityLoss: null }
  s.cyberware = [
    { section: 'right_eye', name: 'Targeting Scope', notes: '+1 aimed', humanityLoss: null },
    { section: 'borgware', name: 'Linear Frame', notes: '', humanityLoss: null },
  ]
  s.criticalInjuries = 'Broken ribs'
  s.addictions = 'Coffee'
  s.reputation = 2
  s.ip = 40
  s.eddies = 500
  s.gear = 'Agent — smartphone\nBackpack\nAmmunition: 30 heavy pistol'
  s.fashion = 'Urban Flash'
  s.housing = 'Housing: Cube hotel\nRent: 500\nLifestyle: Kibble'
  s.lifepath = [
    'Cultural origins: North American',
    'Personality: Stable',
    'Friend: Old mentor',
    'Tragic love affair: Lost in the war',
    'Enemy: Ex-partner / Betrayal / A gang / Kill on sight',
    '',
    'Role-specific lifepath: Corporate hit squad',
    '',
    'Reputation events: Saved a fixer',
  ].join('\n')
  s.notes = 'Owes Rogue a favour.'
  s.hp = { current: 40, maxOverride: null }
  s.humanity = { current: 48, maxReduction: 4 }
  s.luck = { current: 3 }
  return s
}

const who = { name: 'Vex', aliases: ['V'] }

describe('Cyberpunk RED official sheet', () => {
  it('has a box for every untyped skill, once', () => {
    for (const skill of SKILLS.filter(s => !s.typed)) expect(CPR_SLOTS.filter(s => s.key === skill.key)).toHaveLength(1)
    expect(new Set(CPR_SLOTS.map(s => s.level)).size).toBe(CPR_SLOTS.length)
  })

  it('round-trips a full sheet through the form fields', () => {
    const s = sample()
    const out = cprToForm(s, sheetDerived(s), who)
    expect(out.notes).toEqual([])
    expect(out.values).toMatchObject({
      Handle: 'Vex',
      Aliases: 'V',
      Role: 'Solo',
      'Role Ability': 'Combat Awareness',
      'Handgun Total': '14',
      'ext Pilot Sea Total': '11',
      'ext Riding Total': '9',
      EMP: '4',
      'Max HP': '45',
      'Seriously Wounded Threshhold': '23',
      'Death Save': '7',
      'Max Humanity': '46',
      'R Eye Box': true,
      'L Eye Box': false,
      Shield: 'Bulletproof',
      SPShield: '10',
      Ammo: '30 heavy pistol',
      'Gear 1': 'Agent',
      'Gear Notes 1': 'smartphone',
      'Who 1': 'Ex-partner',
      'What Caused It': 'Betrayal',
    })
    const back = cprFromForm(out.values)
    // The official sheet has no weapon skill column.
    expect({ ...back.sheet, weapons: [] }).toEqual({ ...s, weapons: [] })
    expect(back.sheet.weapons).toEqual([{ ...s.weapons[0], skill: '' }])
    expect(back.notes).toEqual(["The official sheet has no skill column for weapons; set each weapon's skill to roll from it."])
  })

  it('reports what does not fit', () => {
    const s = newCprSheet()
    s.skills[skillId('science', 'A')] = { key: 'science', type: 'A', level: 1 }
    s.skills[skillId('science', 'B')] = { key: 'science', type: 'B', level: 1 }
    s.skills[skillId('science', 'C')] = { key: 'science', type: 'C', level: 2 }
    s.weapons = Array.from({ length: 7 }, (_, i) => ({ name: `Gun${i}`, skill: '', damage: '', rof: '', magazine: '', notes: '' }))
    s.cyberware = Array.from({ length: 4 }, (_, i) => ({ section: 'cyberaudio' as const, name: `Ear${i}`, notes: '', humanityLoss: null }))
    s.gear = Array.from({ length: 19 }, (_, i) => `Item${i}`).join('\n')
    s.lifepath = 'Friend: a\nFriend: b\nFriend: c\nFriend: d\nFree text'
    s.housing = 'A squat'
    const out = cprToForm(s, sheetDerived(s), { name: 'Nameless', aliases: [] })
    expect(out.notes).toEqual([
      'No room on the official sheet for: Science (C) 2.',
      'Only 6 weapons fit; left off: Gun6.',
      'No room on the official sheet for this cyberware: Ear3.',
      'Only 18 gear rows fit; left off: Item18.',
    ])
    expect(out.values.Handle).toBe('Nameless')
    expect(out.values.Housing).toBe('A squat')
    expect(out.values['ROLE SPECIFIC LIFEPATH']).toBe('Friend: d\nFree text')
  })

  it('reads unknown roles and unnamed specialisations with a note', () => {
    const { sheet, notes } = cprFromForm({ Role: 'Corpo', 'LVLMartial Arts x2 DEX': '3', LVL_5: '2', 'Science 1': '', LVL_7: '0', 'IC 1': '', ICD1: 'Nasal filters', 'EMP MAX': '', EMP: '6' })
    expect(sheet.role).toBe('')
    expect(sheet.skills['martial_arts:unspecified']).toEqual({ key: 'martial_arts', type: 'Unspecified', level: 3 })
    expect(sheet.skills['science:unspecified']).toMatchObject({ level: 2 })
    expect(sheet.skills['play_instrument:unspecified']).toBeUndefined()
    expect(sheet.skills['language:streetslang']).toMatchObject({ level: 2 })
    expect(sheet.cyberware).toEqual([{ section: 'internal', name: 'Nasal filters', notes: '', humanityLoss: null }])
    expect(sheet.stats.emp).toBe(6)
    expect(notes).toEqual([
      'Role "Corpo" isn\'t one of the ten Roles; pick it on the sheet.',
      'Science had no specialisation; saved as "Unspecified".',
      'Martial Arts had no specialisation; saved as "Unspecified".',
    ])
  })

  it('keeps an HP override only when it differs from the calculated maximum', () => {
    expect(cprFromForm({ BODY: '7', WILL: '6', 'Max HP': '45' }).sheet.hp.maxOverride).toBeNull()
    expect(cprFromForm({ BODY: '7', WILL: '6', 'Max HP': '50' }).sheet.hp.maxOverride).toBe(50)
  })

  it('describes itself for the Import/Export buttons', () => {
    expect(CPR_PDF.systemName).toBe('Cyberpunk RED')
    expect(CPR_PDF.splits).toHaveLength(2)
    const s = newCprSheet()
    expect(CPR_PDF.read(CPR_PDF.write(s, who).values).sheet.skills).toEqual(s.skills)
  })
})
