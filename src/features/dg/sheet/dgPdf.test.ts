// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
import { describe, expect, it } from 'vitest'
import { DG_OTHER_ROWS, DG_PDF, DG_SLOTS, dgFromForm, dgToForm } from './dgPdf'
import { newAgentSheet, sheetDerived, skillId, SKILLS } from './sheetModel'

function sample() {
  const s = newAgentSheet()
  s.personal = { profession: 'FBI Agent', employer: 'FBI', nationality: 'American', sex: 'F', age: '34', education: 'BA Law' }
  s.stats.str = { score: 12, feature: 'Wiry' }
  s.stats.con = { score: 11, feature: '' }
  s.stats.pow = { score: 13, feature: 'Steady eyes' }
  s.skills.firearms = { key: 'firearms', type: '', value: 55, failed: true }
  s.skills[skillId('foreign_language', 'Russian')] = { key: 'foreign_language', type: 'Russian', value: 40, failed: false }
  s.skills[skillId('art', 'Painting')] = { key: 'art', type: 'Painting', value: 30, failed: false }
  s.skills[skillId('art', 'Writing')] = { key: 'art', type: 'Writing', value: 20, failed: true }
  s.skills[skillId('military_science', 'Land')] = { key: 'military_science', type: 'Land', value: 25, failed: true }
  s.bonds = [{ name: 'Sister', score: 13 }]
  s.motivations = 'Protect the innocent\nFind the truth'
  s.weapons = [{ name: 'Glock 22', skill: 'Firearms 55%', range: '15m', damage: 'd10', armorPiercing: '', lethality: '', killRadius: '', ammo: '15' }]
  s.notes = 'Joined after Operation X.'
  s.physical = 'Tall'
  s.homeFamily = 'Lives alone'
  s.training = [{ name: 'Parachuting', skill: 'Athletics' }, { name: 'Lockpicking', skill: '' }]
  s.adapted = { violence: 2, helplessness: 1 }
  s.hp = { current: 10, maxOverride: 14 }
  s.wp = { current: 9, maxOverride: null }
  s.san = { current: 60 }
  s.breakingPoint = 52
  s.wounds = 'Broken arm'
  s.firstAidAttempted = true
  s.armorGear = 'Kevlar vest'
  return s
}

const who = { name: 'Agent Reyes', aliases: ['Hollis', 'R'] }

describe('Delta Green official sheet', () => {
  it('has a box for every untyped skill, once', () => {
    const fixed = DG_SLOTS.map(s => s.key)
    for (const skill of SKILLS.filter(s => !s.typed)) expect(fixed.filter(k => k === skill.key)).toHaveLength(1)
    expect(new Set(DG_SLOTS.map(s => s.value)).size).toBe(DG_SLOTS.length)
  })

  it('round-trips a full sheet through the form fields', () => {
    const s = sample()
    const out = dgToForm(s, sheetDerived(s), who)
    expect(out.notes).toEqual([])
    expect(out.values).toMatchObject({ Name: 'Agent Reyes', Alias: 'Hollis, R', STRx5: '60', 'HP Max': '14', 'WP Max': '13', 'SAN Max': '99', 'Violence 2': true, 'Violence 3': false })
    const back = dgFromForm(out.values)
    expect(back.sheet).toEqual(s)
    expect(back.name).toBe('Agent Reyes')
    expect(back.alias).toBe('Hollis, R')
    expect(back.notes).toEqual(['Saved as Foreign Languages: Russian. Change any that are a different skill.'])
  })

  it('writes the starting Breaking Point when none is set, and empty boxes for missing numbers', () => {
    const s = newAgentSheet()
    s.stats.pow = { score: 10, feature: '' }
    const out = dgToForm(s, sheetDerived(s), { name: '', aliases: [] })
    expect(out.values.BP).toBe('40')
    expect(out.values.HP).toBe('')
    expect(out.values['HP Max']).toBe('')
  })

  it('reports what does not fit', () => {
    const s = newAgentSheet()
    for (let i = 0; i < 9; i++) s.skills[skillId('foreign_language', `Lang${i}`)] = { key: 'foreign_language', type: `Lang${i}`, value: 10, failed: false }
    s.bonds = Array.from({ length: 8 }, (_, i) => ({ name: `Bond${i}`, score: 5 }))
    s.weapons = Array.from({ length: 8 }, (_, i) => ({ name: `Gun${i}`, skill: '', range: '', damage: '', armorPiercing: '', lethality: '', killRadius: '', ammo: '' }))
    s.motivations = 'a\nb\nc\nd\ne\nf'
    const out = dgToForm(s, sheetDerived(s), who)
    expect(out.notes).toEqual([
      'Only 7 other skills fit; left off: Foreign Language (Lang7), Foreign Language (Lang8).',
      'Only 7 Bonds fit; left off: Bond7.',
      'Only 7 weapons fit; left off: Gun7.',
    ])
    expect(out.values['Motivation 5']).toBe('e; f')
  })

  it('reads the free skill rows: specialisations, plain skills and languages', () => {
    const rows = DG_OTHER_ROWS
    const values = {
      [rows[0].label]: 'Craft (Carpentry)',
      [rows[0].value]: '35%',
      [rows[1].label]: 'Swim',
      [rows[1].value]: '50',
      [rows[2].label]: 'Pilot',
      [rows[2].value]: '20',
      [rows[3].label]: 'Spanish',
      [rows[3].value]: '',
      [rows[3].xp]: true,
      [rows[4].label]: 'Language (French)',
      [rows[4].value]: '30',
      [rows[5].label]: '',
      [rows[5].value]: '15',
      'Skill Type': '',
      'Skill 5': '25',
    }
    const { sheet, notes } = dgFromForm(values)
    expect(sheet.skills['craft:carpentry']).toEqual({ key: 'craft', type: 'Carpentry', value: 35, failed: false })
    expect(sheet.skills.swim.value).toBe(50)
    expect(sheet.skills['pilot:unspecified']).toMatchObject({ value: 20 })
    expect(sheet.skills['foreign_language:spanish']).toEqual({ key: 'foreign_language', type: 'Spanish', value: 0, failed: true })
    expect(sheet.skills['foreign_language:french']).toMatchObject({ value: 30 })
    expect(sheet.skills['foreign_language:unspecified']).toMatchObject({ value: 15 })
    expect(sheet.skills['art:unspecified']).toMatchObject({ value: 25 })
    expect(notes).toContain('Art had no specialisation; saved as "Unspecified".')
    expect(notes).toContain('Pilot had no specialisation; saved as "Unspecified".')
    expect(notes).toContain('Saved as Foreign Languages: Spanish, Unspecified. Change any that are a different skill.')
  })

  it('keeps base values for blank skill boxes and uses the calculated maximums', () => {
    const { sheet } = dgFromForm({ STR: '10', CON: '12', POW: '9', 'HP Max': '11', 'WP Max': '9', Skill: '' })
    expect(sheet.skills.accounting.value).toBe(10)
    expect(sheet.hp.maxOverride).toBeNull()
    expect(sheet.wp.maxOverride).toBeNull()
    expect(sheet.training).toEqual([])
  })

  it('describes itself for the Import/Export buttons', () => {
    expect(DG_PDF.systemName).toBe('Delta Green')
    const s = sample()
    expect(DG_PDF.read(DG_PDF.write(s, who).values).sheet).toEqual(s)
  })
})
