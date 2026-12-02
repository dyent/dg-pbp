// cspell:words acro Annot Autofire borgware Borgware Corpo cyberaudio Cyberware Glock Lockpicking recognise specialisation Specialisation specialisations streetslang Streetslang Threshhold unticks
import { PDFDocument, PDFName, PDFNumber, PDFTextField } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { fillForm, joinHeadings, numOf, numText, readFieldGuide, readFieldNames, readFormValues, splitHeadings, textOf, tickedOf } from './pdfForm'

/** A small stand-in for an official sheet: text boxes, a tick box, a shared field. */
async function makeForm(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 400])
  const form = doc.getForm()
  form.createTextField('Name').addToPage(page, { x: 10, y: 360, width: 200, height: 20 })
  const tiny = form.createTextField('Tiny')
  tiny.addToPage(page, { x: 10, y: 330, width: 30, height: 14 })
  tiny.setFontSize(10)
  const capped = form.createTextField('Capped')
  capped.setMaxLength(3)
  capped.addToPage(page, { x: 10, y: 300, width: 60, height: 14 })
  const notes = form.createTextField('Notes')
  notes.enableMultiline()
  notes.addToPage(page, { x: 10, y: 200, width: 200, height: 80 })
  form.createCheckBox('Tick').addToPage(page, { x: 250, y: 360, width: 10, height: 10 })
  // One field, two boxes (like Cyberpunk RED's "Dance Total").
  const shared = form.createTextField('Shared')
  shared.addToPage(page, { x: 250, y: 100, width: 30, height: 14 })
  shared.addToPage(page, { x: 250, y: 60, width: 30, height: 14 })
  shared.setFontSize(9)
  // A rich-text flagged box (some official sheets have them).
  const rich = form.createTextField('Rich')
  rich.addToPage(page, { x: 250, y: 300, width: 100, height: 14 })
  const ff = rich.acroField.dict.lookup(PDFName.of('Ff'))
  rich.acroField.dict.set(PDFName.of('Ff'), PDFNumber.of((ff instanceof PDFNumber ? ff.asNumber() : 0) | (1 << 25)))
  return doc.save()
}

describe('readFormValues / fillForm', () => {
  it('fills a copy that stays editable, and reads it back', async () => {
    const template = await makeForm()
    const { bytes, replaced } = await fillForm(template, { Name: 'Agent Reyes', Tick: true, Notes: 'Line 1\nLine 2', Unknown: 'skipped', Rich: 'plain' })
    expect(replaced).toBe(false)
    const values = await readFormValues(bytes)
    expect(values).toMatchObject({ Name: 'Agent Reyes', Tick: true, Notes: 'Line 1\nLine 2', Rich: 'plain' })
    expect(values).not.toHaveProperty('Unknown')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getForm().getFields().length).toBeGreaterThan(0)
  })

  it('unticks boxes, trims to a maximum length and replaces characters the font lacks', async () => {
    const { bytes, replaced } = await fillForm(await makeForm(), { Tick: false, Capped: 'abcdef', Name: String.fromCharCode(0x418, 0x432, 0x430, 0x43d) + ' ok' })
    expect(replaced).toBe(true)
    expect(await readFormValues(bytes)).toMatchObject({ Tick: false, Capped: 'abc', Name: '???? ok' })
  })

  it('shrinks long text in small fixed-size boxes', async () => {
    const { bytes } = await fillForm(await makeForm(), { Tiny: 'Combat Awareness' })
    const field = (await PDFDocument.load(bytes)).getForm().getTextField('Tiny')
    const size = Number(/([\d.]+)\s+Tf/.exec(field.acroField.getDefaultAppearance() ?? '')?.[1])
    expect(size).toBeLessThan(10)
    expect(size).toBeGreaterThanOrEqual(4)
  })

  it('splits a shared field so the two boxes can differ', async () => {
    const { bytes } = await fillForm(await makeForm(), { Shared: '11', Split: '9' }, [
      { field: 'Shared', y: 60, newName: 'Split' },
      { field: 'Missing', y: 1, newName: 'Nope' },
      { field: 'Name', y: 360, newName: 'Single' },
    ])
    const form = (await PDFDocument.load(bytes)).getForm()
    expect(form.getTextField('Shared').acroField.getWidgets()).toHaveLength(1)
    expect(form.getTextField('Split').getText()).toBe('9')
    expect(form.getTextField('Shared').getText()).toBe('11')
    expect(form.getFieldMaybe('Single')).toBeUndefined()
  })

  it('reads nothing from a PDF without a form', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    expect(await readFormValues(await doc.save())).toEqual({})
    expect(await readFieldNames(await makeForm())).toContain('Name')
  })

  it('lists every box with its type, page and position', async () => {
    const doc = await PDFDocument.load(await makeForm())
    doc.addPage([200, 100])
    doc.getForm().createTextField('Page2').addToPage(doc.getPage(1), { x: 100, y: 50, width: 50, height: 10 })
    // A box without a /P page link is found through the page's annotations.
    doc.getForm().getTextField('Name').acroField.getWidgets()[0].dict.delete(PDFName.of('P'))
    const guide = await readFieldGuide(await doc.save())
    const byName = Object.fromEntries(guide.map(g => [g.name, g]))
    expect(byName.Name).toMatchObject({ name: 'Name', tick: false, page: 1, y: 5 })
    expect([2, 3]).toContain(byName.Name.x)
    expect(byName.Tick).toMatchObject({ tick: true, page: 1 })
    expect(byName.Page2).toEqual({ name: 'Page2', tick: false, page: 2, x: 50, y: 40 })
  })

  it('reads dropdowns as their chosen text', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    const dd = doc.getForm().createDropdown('Role')
    dd.addOptions(['Solo', 'Tech'])
    dd.select('Tech')
    dd.addToPage(page, { x: 10, y: 10, width: 80, height: 20 })
    expect(await readFormValues(await doc.save())).toEqual({ Role: 'Tech' })
  })

  it('ignores a shared field without two boxes', async () => {
    const { bytes } = await fillForm(await makeForm(), {}, [{ field: 'Tick', y: 360, newName: 'X' }])
    expect((await PDFDocument.load(bytes)).getForm().getFieldMaybe('X')).toBeUndefined()
    expect((await PDFDocument.load(bytes)).getForm().getField('Name')).toBeInstanceOf(PDFTextField)
  })
})

describe('helpers', () => {
  it('reads text, numbers and ticks', () => {
    const v = { a: ' x ', n: '45%', big: '1,200', neg: '-3', t: true, none: '' }
    expect(textOf(v, 'a')).toBe('x')
    expect(textOf(v, 't')).toBe('')
    expect(textOf(v, 'missing')).toBe('')
    expect(numOf(v, 'n')).toBe(45)
    expect(numOf(v, 'big')).toBe(1200)
    expect(numOf(v, 'neg')).toBe(-3)
    expect(numOf(v, 'none')).toBeNull()
    expect(tickedOf(v, 't')).toBe(true)
    expect(tickedOf(v, 'a')).toBe(false)
    expect(numText(null)).toBe('')
    expect(numText(undefined)).toBe('')
    expect(numText(0)).toBe('0')
  })

  it('splits and joins headed blocks', () => {
    const text = joinHeadings('Plain notes\nmore', [['Employer', 'FBI'], ['Empty', ''], ['Home and family', 'Wife\nTwo kids']])
    expect(text).toBe('Plain notes\nmore\n\nEmployer: FBI\n\nHome and family: Wife\nTwo kids')
    const { rest, blocks } = splitHeadings(text, ['Employer', 'Home and family', 'Empty'])
    expect(rest).toBe('Plain notes\nmore')
    expect(blocks).toEqual({ Employer: 'FBI', 'Home and family': 'Wife\nTwo kids' })
    expect(splitHeadings('employer: a\nEMPLOYER: b', ['Employer']).blocks).toEqual({ Employer: 'a\nb' })
    expect(joinHeadings('', [])).toBe('')
  })
})
