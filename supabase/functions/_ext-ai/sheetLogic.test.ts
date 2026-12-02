// cspell:words sheetscan
import { describe, expect, it } from 'vitest'
import { SHEET_SCHEMA, SHEET_SYSTEM_PROMPT, buildSheetText, isSheetSystem, normaliseSheetAnswer, readGuide, scanPathIsValid, type GuideField } from './sheetLogic.ts'

const guide: GuideField[] = [
  { name: 'STR', tick: false, page: 1, x: 10, y: 30 },
  { name: 'Name', tick: false, page: 1, x: 10, y: 5 },
  { name: 'Bond Score 1', tick: false, page: 2, x: 50, y: 10 },
  { name: 'Adapted Violence 1', tick: true, page: 1, x: 80, y: 30 },
]

describe('readGuide', () => {
  it('accepts a list of boxes and tidies positions', () => {
    const result = readGuide([{ name: 'STR', tick: false, page: 1, x: 10.4, y: 130 }, { name: 'Tick', tick: true, page: 0, x: 'a', y: -2 }])
    expect(result).toEqual({
      guide: [
        { name: 'STR', tick: false, page: 1, x: 10, y: 100 },
        { name: 'Tick', tick: true, page: 1, x: 0, y: 0 },
      ],
    })
  })

  it('refuses missing, oversized, duplicate or nameless lists', () => {
    expect(readGuide(undefined)).toHaveProperty('problem')
    expect(readGuide([])).toHaveProperty('problem')
    expect(readGuide(Array.from({ length: 1501 }, (_, i) => ({ name: `f${i}` })))).toHaveProperty('problem')
    expect(readGuide([{ name: 'A' }, { name: 'A' }])).toHaveProperty('problem')
    expect(readGuide([{ name: '' }])).toHaveProperty('problem')
    expect(readGuide([null])).toHaveProperty('problem')
    expect(readGuide([{ name: 'x'.repeat(101) }])).toHaveProperty('problem')
  })
})

describe('buildSheetText', () => {
  it('names the sheet and lists boxes in reading order', () => {
    const text = buildSheetText('delta_green', guide)
    expect(text).toContain('official Delta Green character sheet')
    const lines = text.split('\n').filter(l => l.includes('\t'))
    expect(lines).toEqual([
      'Name\ttext\tp1 x10 y5',
      'STR\ttext\tp1 x10 y30',
      'Adapted Violence 1\ttick\tp1 x80 y30',
      'Bond Score 1\ttext\tp2 x50 y10',
    ])
    expect(buildSheetText('cyberpunk_red', guide)).toContain('Cyberpunk RED')
  })
})

describe('normaliseSheetAnswer', () => {
  it('keeps known boxes, turns ticks into true/false and keeps notes', () => {
    const result = normaliseSheetAnswer(
      {
        fields: [
          { name: 'STR', value: ' 12 ' },
          { name: 'Adapted Violence 1', value: 'yes' },
          { name: 'Made Up', value: 'x' },
          { name: 'Name', value: '' },
          { name: 7, value: 'x' },
          null,
        ],
        notes: [' STR could be 13. ', '', 4],
      },
      guide,
    )
    expect(result).toEqual({ values: { STR: '12', 'Adapted Violence 1': true }, notes: ['STR could be 13.'] })
    expect(normaliseSheetAnswer({ fields: [{ name: 'Adapted Violence 1', value: 'no' }] }, guide).values).toEqual({ 'Adapted Violence 1': false })
  })

  it('copes with a missing or odd answer', () => {
    expect(normaliseSheetAnswer(null, guide)).toEqual({ values: {}, notes: [] })
    expect(normaliseSheetAnswer({ fields: 'x', notes: 'y' }, guide)).toEqual({ values: {}, notes: [] })
  })
})

describe('checks', () => {
  it('knows the systems and the upload path', () => {
    expect(isSheetSystem('delta_green')).toBe(true)
    expect(isSheetSystem('pathfinder')).toBe(false)
    const channel = '11111111-2222-3333-4444-555555555555'
    expect(scanPathIsValid(`${channel}/sheetscan-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.pdf`, channel)).toBe(true)
    expect(scanPathIsValid(`${channel}/slice-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.pdf`, channel)).toBe(false)
    expect(scanPathIsValid(`other/sheetscan-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.pdf`, channel)).toBe(false)
    expect(scanPathIsValid(3, channel)).toBe(false)
  })

  it('asks for a closed answer format and copied, not invented, values', () => {
    expect(SHEET_SCHEMA.additionalProperties).toBe(false)
    expect(SHEET_SCHEMA.required).toEqual(['fields', 'notes'])
    expect(SHEET_SYSTEM_PROMPT).toMatch(/Do not calculate, correct, complete or invent/)
  })
})
