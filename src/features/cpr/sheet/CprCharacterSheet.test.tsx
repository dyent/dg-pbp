// cspell:words Cyberaudio Cybereye Cyberarm Cyberleg Fashionware fashionware Borgware borgware Lifepath lifepath Armorjack Cyberaudio cyberdeck Netrunner netrunner Streetslang specialisation specialisations autofire Autofire Moto Vexx
// cspell:words Armorjack cyberware Cyberware
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import { CampaignSystemProvider } from '../../ext/systems/campaignSystemContext'
import { SystemSheet } from '../../ext/systems/SystemSheet'
import { CprCharacterSheet } from './CprCharacterSheet'
import { newCprNpc, newCprSheet, type CprSheet } from './cprModel'
import { useCprSheet } from './useCprSheet'
import { rollCpr } from './rollApi'

vi.mock('./useCprSheet', () => ({ useCprSheet: vi.fn() }))
vi.mock('./rollApi', async importOriginal => ({ ...(await importOriginal<typeof import('./rollApi')>()), rollCpr: vi.fn() }))
const pdfImport = vi.hoisted(() => ({ sheet: null as unknown }))
vi.mock('../../ext/sheetPdf/SheetPdfButtons', () => ({
  ImportPdfButton: ({ onImported }: { onImported: (sheet: unknown, notes: string[]) => void }) => (
    <button type="button" onClick={() => onImported(pdfImport.sheet, ['Check the Bonds.'])}>
      Import PDF
    </button>
  ),
  ExportPdfButton: ({ who }: { who: { name: string } }) => <span>Export PDF for {who.name || '(no name)'}</span>,
}))

const bookStats = vi.hoisted(() => ({ answer: { stats: { body: 6, will: 4, ref: 7 }, hp: 40, headSp: 11, bodySp: 11, armor: 'Light Armorjack', weapons: 'Heavy Pistol 3d6', notes: [] } as Record<string, unknown> }))
vi.mock('../../ext/npcStats/BookStatsButton', () => ({
  BookStatsButton: ({ onRead }: { onRead: (answer: Record<string, unknown>) => void }) => (
    <button type="button" onClick={() => onRead(bookStats.answer)}>
      From book stats
    </button>
  ),
}))

const calc = { hpMax: 45, seriouslyWounded: 23, deathSave: 6, humanityMax: 50 }
const reload = vi.fn()
const create = vi.fn()
const save = vi.fn()
const remove = vi.fn()
const setValue = vi.fn()

function mockSheet(overrides: Partial<ReturnType<typeof useCprSheet>> = {}) {
  vi.mocked(useCprSheet).mockReturnValue({ row: null, loading: false, error: null, reload, create, save, remove, setValue, ...overrides })
}

function vex(): CprSheet {
  const s = newCprSheet()
  s.handle = 'Vex'
  s.role = 'solo'
  s.roleRank = 4
  s.stats = { int: 5, ref: 7, dex: 6, tech: 4, cool: 6, will: 7, luck: 5, move: 6, body: 6, emp: 5 }
  s.hp.current = 20
  s.luck.current = 3
  s.humanity.current = 43
  s.skills.handgun.level = 6
  s.armor.body = { name: 'Light Armorjack', sp: 9, spMax: 11 }
  s.weapons = [{ name: 'Heavy Pistol', skill: 'handgun', damage: '3d6', rof: '2', magazine: '8', notes: '' }]
  s.foundations = { cyberaudio: { fitted: true, humanityLoss: 3 } }
  s.cyberware = [{ section: 'cyberaudio', name: 'Amplified Hearing', notes: 'left ear', humanityLoss: 4 }]
  s.eddies = 2500
  return s
}

const row = (data: unknown) => ({ characterId: 'c1', data, calc, updatedAt: '2026-11-30T10:00:00Z', updatedBy: 'u1' })

function renderSheet(props: Partial<React.ComponentProps<typeof CprCharacterSheet>> = {}) {
  const all = { channelId: 'ch1', characterId: 'c1', kind: 'pc' as const, canEdit: true, isGM: false, onEditingChange: vi.fn(), ...props }
  render(
    <ToastProvider>
      <CprCharacterSheet {...all} />
    </ToastProvider>,
  )
  return all
}

describe('CprCharacterSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    create.mockResolvedValue(undefined)
    save.mockResolvedValue(undefined)
    remove.mockResolvedValue(undefined)
    setValue.mockResolvedValue(undefined)
  })

  it('shows loading and error states', () => {
    mockSheet({ loading: true })
    const { unmount } = render(<ToastProvider><CprCharacterSheet channelId="ch1" characterId="c1" kind="pc" canEdit isGM={false} /></ToastProvider>)
    expect(screen.getByLabelText('Loading sheet')).toBeInTheDocument()
    unmount()
    mockSheet({ error: new Error('down') })
    renderSheet()
    expect(screen.getByText("Couldn't load the sheet.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(reload).toHaveBeenCalled()
  })

  it('creates a new player sheet and an NPC stat block', async () => {
    mockSheet()
    const { unmount } = render(<ToastProvider><CprCharacterSheet channelId="ch1" characterId="c1" kind="pc" canEdit isGM={false} /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Create Cyberpunk RED sheet' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith(newCprSheet()))
    expect(await screen.findByText('Sheet created.')).toBeInTheDocument()
    unmount()
    renderSheet({ kind: 'npc', isGM: true })
    fireEvent.click(screen.getByRole('button', { name: 'Add stats' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith(newCprNpc()))
  })

  it('says there is no sheet to viewers who cannot create one', () => {
    mockSheet()
    renderSheet({ canEdit: false, kind: 'npc' })
    expect(screen.getByText('No stat block yet.')).toBeInTheDocument()
  })

  it('shows the sheet with skill bases, wound state, current EMP and weapon base', () => {
    mockSheet({ row: row(vex()) })
    renderSheet({ canEdit: false })
    const sheet = screen.getByTestId('cpr-sheet')
    expect(within(sheet).getByText('Vex')).toBeInTheDocument()
    expect(within(sheet).getByText('Combat Awareness (Role Ability)')).toBeInTheDocument()
    expect(within(sheet).getByText('Seriously Wounded')).toBeInTheDocument()
    expect(within(sheet).getByTitle('Current EMP after Humanity loss')).toHaveTextContent('4/5')
    expect(within(sheet).getAllByText('13').length).toBeGreaterThan(0) // Handgun: REF 7 + 6
    expect(within(sheet).getByText('Total Humanity loss listed: 7')).toBeInTheDocument()
    expect(within(sheet).getByText('2,500')).toBeInTheDocument()
    expect(within(sheet).getByText('(damaged)')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit sheet' })).not.toBeInTheDocument()
  })

  it('changes HP, Luck, Humanity and armour SP from view mode', () => {
    vi.useFakeTimers()
    try {
      mockSheet({ row: row(vex()) })
      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Lower HP' }))
      fireEvent.click(screen.getByRole('button', { name: 'Lower Luck' }))
      fireEvent.click(screen.getByRole('button', { name: 'Raise Humanity' }))
      fireEvent.click(screen.getByRole('button', { name: 'Lower Body SP' }))
      fireEvent.click(screen.getByRole('button', { name: 'Raise Maximum Humanity reduction' }))
      vi.advanceTimersByTime(800)
      expect(setValue).toHaveBeenCalledWith('hp', 19)
      expect(setValue).toHaveBeenCalledWith('luck', 2)
      expect(setValue).toHaveBeenCalledWith('humanity', 44)
      expect(setValue).toHaveBeenCalledWith('body_sp', 8)
      expect(setValue).toHaveBeenCalledWith('humanity_max_reduction', 1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports a failed quick change and reloads', async () => {
    setValue.mockRejectedValue(new Error('locked'))
    mockSheet({ row: row(vex()) })
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: /Current HP/ }))
    const box = screen.getByRole('textbox', { name: 'Current HP' })
    fireEvent.change(box, { target: { value: '5' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(await screen.findByText('locked')).toBeInTheDocument()
    expect(reload).toHaveBeenCalled()
  })

  it('edits and saves a player sheet, locking the panel meanwhile', async () => {
    mockSheet({ row: row(vex()) })
    const props = renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Edit sheet' }))
    await waitFor(() => expect(props.onEditingChange).toHaveBeenLastCalledWith(true))
    fireEvent.change(screen.getByLabelText('Handle'), { target: { value: 'Vexx' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Handgun' }), { target: { value: '7' } })
    expect(screen.getByLabelText('Handgun base')).toHaveTextContent('14')
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'netrunner' } })
    expect(screen.getByText('Interface rank')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Eddies (eb)' }), { target: { value: '3,000' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Weapon' }))
    fireEvent.change(screen.getByLabelText('Weapon 2 name'), { target: { value: 'Knife' } })
    fireEvent.change(screen.getByLabelText('Weapon 2 skill'), { target: { value: 'melee_weapon' } })
    fireEvent.click(screen.getByLabelText('Fitted', { selector: 'fieldset:nth-of-type(4) input' }))
    fireEvent.change(screen.getByLabelText('Right Cyberarm Humanity loss'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to Right Cyberarm' }))
    fireEvent.change(screen.getByLabelText('Right Cyberarm item name'), { target: { value: 'Wolvers' } })
    fireEvent.change(screen.getByLabelText('Wolvers Humanity loss', { exact: false }), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set to 50 − cyberware (36)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove weapon Heavy Pistol' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    const saved = save.mock.calls[0][0] as CprSheet
    expect(saved.handle).toBe('Vexx')
    expect(saved.role).toBe('netrunner')
    expect(saved.skills.handgun.level).toBe(7)
    expect(saved.eddies).toBe(3000)
    expect(saved.weapons).toEqual([{ name: 'Knife', skill: 'melee_weapon', damage: '', rof: '', magazine: '', notes: '' }])
    expect(saved.cyberware[1]).toEqual({ section: 'right_arm', name: 'Wolvers', notes: '', humanityLoss: 7 })
    expect(saved.foundations.right_arm).toEqual({ fitted: true, humanityLoss: 0 })
    expect(saved.humanity.current).toBe(36)
    expect(await screen.findByText('Sheet saved.')).toBeInTheDocument()
  })

  it('saves every field of the player sheet', async () => {
    mockSheet({ row: row(vex()) })
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Edit sheet' }))
    const typeIn = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
    typeIn("Role notes (e.g. Netrunner's cyberdeck and programs)", 'Ex-military')
    typeIn('Combat Awareness rank', '5')
    typeIn('Reputation', '2')
    typeIn('Luck points left', '4')
    typeIn('Head armour', 'Helmet')
    typeIn('Head SP', '7')
    typeIn('Head SP undamaged', '11')
    typeIn('Body SP', '11')
    typeIn('Body SP undamaged', '12')
    typeIn('Armour notes (penalties, shield)', 'No penalty')
    typeIn('Critical injuries', 'Broken ribs')
    typeIn('Addictions', 'None')
    typeIn('Weapon 1 damage', '4d6')
    typeIn('Weapon 1 ROF', '1')
    typeIn('Weapon 1 magazine', '6')
    typeIn('Weapon 1 notes', 'Excellent')
    typeIn('Cyberaudio Suite Amplified Hearing data', 'right ear')
    typeIn('Improvement Points (IP)', '30')
    typeIn('Current Humanity', '40')
    typeIn('HP maximum override', '50')
    typeIn('Housing and lifestyle', 'Cube hotel')
    typeIn('Gear', 'Agent')
    typeIn('Fashion and style', 'Urban Flash')
    typeIn('Lifepath', 'Grew up in Watson')
    typeIn('Notes', 'Owes a fixer')
    typeIn('Intelligence', '6')
    fireEvent.click(screen.getByRole('button', { name: 'Add to Borgware' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove item from Borgware' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][0]).toMatchObject({
      roleNotes: 'Ex-military',
      roleRank: 5,
      reputation: 2,
      luck: { current: 4 },
      armor: { head: { name: 'Helmet', sp: 7, spMax: 11 }, body: { sp: 11, spMax: 12 }, notes: 'No penalty' },
      criticalInjuries: 'Broken ribs',
      addictions: 'None',
      weapons: [{ damage: '4d6', rof: '1', magazine: '6', notes: 'Excellent' }],
      cyberware: [{ notes: 'right ear' }],
      ip: 30,
      humanity: { current: 40 },
      hp: { maxOverride: 50 },
      housing: 'Cube hotel',
      gear: 'Agent',
      fashion: 'Urban Flash',
      lifepath: 'Grew up in Watson',
      notes: 'Owes a fixer',
      stats: { int: 6 },
    })
  })

  it('starts Humanity at EMP × 10 on a new sheet', () => {
    const s = newCprSheet()
    s.stats.emp = 6
    mockSheet({ row: row(s) })
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Edit sheet' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start at 60' }))
    expect(screen.getByRole('textbox', { name: 'Current Humanity' })).toHaveValue('60')
  })

  it('adds and removes skills with a specialisation, and explains problems', () => {
    mockSheet({ row: row(newCprSheet()) })
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Edit sheet' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Add skill' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Type a specialisation first')
    fireEvent.change(screen.getByLabelText('Skill with a specialisation'), { target: { value: 'language' } })
    fireEvent.change(screen.getByLabelText('Specialisation'), { target: { value: 'Streetslang' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Add skill' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Language (Streetslang) is already on the sheet.')
    fireEvent.change(screen.getByLabelText('Specialisation'), { target: { value: 'Spanish' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Add skill' }))
    expect(screen.getByRole('textbox', { name: 'Language (Spanish)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Language (Spanish)' }))
    expect(screen.queryByRole('textbox', { name: 'Language (Spanish)' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Current HP' }), { target: { value: 'abc' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Reflexes' }), { target: { value: '25' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Body' }), { target: { value: '6' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Willpower' }), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start at 45' }))
    expect(screen.getByRole('textbox', { name: 'Current HP' })).toHaveValue('45')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Edit sheet' })).toBeInTheDocument()
  })

  it('edits an NPC stat block and lets the GM remove it', async () => {
    const npc = { ...newCprNpc(), skills: 'Handgun 12', hp: { current: 25, maxOverride: null } }
    mockSheet({ row: row(npc) })
    renderSheet({ kind: 'npc', isGM: true })
    expect(screen.getByText('GM only.', { exact: false })).toBeInTheDocument()
    expect(screen.getByTestId('cpr-npc')).toHaveTextContent('Handgun 12')
    fireEvent.click(screen.getByRole('button', { name: 'Edit stat block' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Weapons' }), { target: { value: 'SMG 2d6' } })
    fireEvent.change(screen.getByLabelText('Head armour'), { target: { value: 'Helmet' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Head SP' }), { target: { value: '7' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'HP maximum override' }), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][0]).toMatchObject({ weapons: 'SMG 2d6', armor: { head: { name: 'Helmet', sp: 7 } }, hp: { maxOverride: 30 } })

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(remove).toHaveBeenCalled())
  })

  it('reports a failed save and stays in the editor', async () => {
    save.mockRejectedValue(new Error('too big'))
    mockSheet({ row: row(newCprSheet()) })
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Edit sheet' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('too big')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })
})

describe('CprCharacterSheet rolls', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rollCpr).mockResolvedValue({ total: 20, success: true })
  })

  const renderWithRolls = (props: Partial<React.ComponentProps<typeof CprCharacterSheet>> = {}) =>
    render(
      <ToastProvider>
        <CampaignSystemProvider system="cyberpunk_red" roomId="room1">
          <CprCharacterSheet channelId="ch1" characterId="c1" kind="pc" canEdit isGM={false} {...props} />
        </CampaignSystemProvider>
      </ToastProvider>,
    )

  it('attacks with a weapon, spending Luck against a DV', async () => {
    mockSheet({ row: row(vex()) })
    renderWithRolls()
    fireEvent.click(screen.getByRole('button', { name: 'Attack' }))
    expect(screen.getByRole('dialog', { name: 'Roll Heavy Pistol (Handgun)' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('DV (optional)'), { target: { value: '15' } })
    fireEvent.change(screen.getByLabelText('Spend Luck (3 left)'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() =>
      expect(rollCpr).toHaveBeenCalledWith('c1', { kind: 'skill', key: 'handgun', stat: 'ref', label: 'Heavy Pistol (Handgun)' }, { modifier: 0, dv: 15, luck: 1, secret: false }, 'room1'),
    )
    expect(await screen.findByText('Total 20: Success.')).toBeInTheDocument()
    expect(reload).toHaveBeenCalled()
  })

  it('rolls damage, a skill, a statistic and a Death Save', async () => {
    mockSheet({ row: row(vex()) })
    renderWithRolls({ isGM: true })
    fireEvent.click(screen.getByRole('button', { name: 'Damage' }))
    expect(screen.queryByLabelText('Modifier')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollCpr).toHaveBeenLastCalledWith('c1', { kind: 'damage', weapon: 0, label: 'Heavy Pistol' }, expect.objectContaining({ luck: 0 }), 'room1'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Roll Perception' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollCpr).toHaveBeenLastCalledWith('c1', { kind: 'skill', key: 'perception', stat: 'int', label: 'Perception' }, expect.anything(), 'room1'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Roll COOL' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollCpr).toHaveBeenLastCalledWith('c1', { kind: 'stat', stat: 'cool', label: 'COOL' }, expect.anything(), 'room1'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }))
    fireEvent.change(screen.getByLabelText('Death Save penalty'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollCpr).toHaveBeenLastCalledWith('c1', { kind: 'death_save', label: 'Death Save' }, { modifier: 2, dv: null, luck: 0, secret: false }, 'room1'))
  })

  it('rolls NPC statistics, and offers no rolls to viewers who cannot edit', async () => {
    const npc = newCprNpc()
    npc.stats.ref = 6
    mockSheet({ row: row(npc) })
    const { unmount } = renderWithRolls({ kind: 'npc', isGM: true })
    fireEvent.click(screen.getByRole('button', { name: 'Roll REF' }))
    expect(screen.queryByLabelText(/Spend Luck/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollCpr).toHaveBeenCalledWith('c1', { kind: 'stat', stat: 'ref', label: 'REF' }, expect.anything(), 'room1'))
    unmount()
    mockSheet({ row: row(vex()) })
    renderWithRolls({ canEdit: false })
    expect(screen.queryByRole('button', { name: 'Attack' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Roll / })).not.toBeInTheDocument()
  })
})

describe('SystemSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the Cyberpunk RED sheet in Cyberpunk RED campaigns and nothing elsewhere', () => {
    mockSheet()
    const { unmount } = render(
      <ToastProvider>
        <CampaignSystemProvider system="cyberpunk_red">
          <SystemSheet channelId="ch1" characterId="c1" kind="pc" canEdit isGM={false} />
        </CampaignSystemProvider>
      </ToastProvider>,
    )
    expect(screen.getByRole('button', { name: 'Create Cyberpunk RED sheet' })).toBeInTheDocument()
    unmount()
    const { container } = render(
      <CampaignSystemProvider system="none">
        <SystemSheet channelId="ch1" characterId="c1" kind="pc" canEdit isGM={false} />
      </CampaignSystemProvider>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('CprCharacterSheet PDF import and export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    create.mockResolvedValue(undefined)
    save.mockResolvedValue(undefined)
    pdfImport.sheet = { ...newCprSheet(), handle: 'Imported Vex' }
  })

  it('opens an imported PDF in the editor and saves it over the sheet', async () => {
    mockSheet({ row: row(vex()) })
    const props = renderSheet({ who: { name: 'Vex', aliases: [] } })
    expect(screen.getByText('Export PDF for Vex')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import PDF' }))
    expect(screen.getByText(/Check it, then Save to replace the current sheet/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Imported Vex')).toBeInTheDocument()
    expect(props.onEditingChange).toHaveBeenLastCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ handle: 'Imported Vex' })))
    await waitFor(() => expect(screen.queryByText('Check the Bonds.')).not.toBeInTheDocument())
  })

  it('creates the sheet from an import when there is none, and cancels without saving', async () => {
    mockSheet({ row: null })
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Import PDF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Create Cyberpunk RED sheet' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import PDF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ handle: 'Imported Vex' })))
    expect(save).not.toHaveBeenCalled()
  })

  it('offers no PDF buttons for NPC stat blocks, and no import without edit rights', () => {
    mockSheet({ row: row(newCprNpc()) })
    renderSheet({ kind: 'npc', isGM: true })
    expect(screen.queryByText(/Export PDF/)).not.toBeInTheDocument()
    cleanup()
    mockSheet({ row: row(vex()) })
    renderSheet({ canEdit: false })
    expect(screen.queryByRole('button', { name: 'Import PDF' })).not.toBeInTheDocument()
    expect(screen.getByText('Export PDF for (no name)')).toBeInTheDocument()
  })
})

describe('CprCharacterSheet NPC stat block from book stats', () => {
  beforeEach(() => vi.clearAllMocks())

  it('opens the block in the NPC editor and saves it on Save', async () => {
    mockSheet({ row: row(newCprNpc()) })
    save.mockResolvedValue(undefined)
    renderSheet({ kind: 'npc', isGM: true })
    fireEvent.click(screen.getByRole('button', { name: 'From book stats' }))
    expect(screen.getByText(/to replace the current sheet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    // 10 + 5 × ceil((6 + 4) / 2) = 35, so the book's 40 is kept as an override.
    expect(save.mock.calls[0][0]).toMatchObject({ format: 'cpr_npc', stats: { body: 6, will: 4, ref: 7 }, hp: { maxOverride: 40 }, armor: { head: { sp: 11, spMax: 11 }, body: { sp: 11 }, notes: 'Light Armorjack' }, weapons: 'Heavy Pistol 3d6' })
  })
})
