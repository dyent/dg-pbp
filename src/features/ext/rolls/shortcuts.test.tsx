// cspell:words Streetslang streetslang Firearmsroll Firearmsx Netrunning Initative
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import { getCprSheet } from '../../cpr/sheet/cprApi'
import { newCprNpc, newCprSheet } from '../../cpr/sheet/cprModel'
import { rollCpr } from '../../cpr/sheet/rollApi'
import { rollDg } from '../../dg/sheet/rollApi'
import { getSheet } from '../../dg/sheet/sheetApi'
import { newAgentSheet, newNpcBlock } from '../../dg/sheet/sheetModel'
import { PostAuthorshipContext, type AuthorLookup } from '../authorship/authorshipContext'
import { CampaignSystemProvider } from '../systems/campaignSystemContext'
import { ShortcutChip, findCprTarget, findDgTarget } from './ShortcutChip'
import { isShortcutHref, linkifyForCampaign, linkifyShortcuts, parseShortcutHref, shortcutHref } from './shortcuts'

vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../../dg/sheet/sheetApi', () => ({ getSheet: vi.fn() }))
vi.mock('../../cpr/sheet/cprApi', () => ({ getCprSheet: vi.fn() }))
vi.mock('../../dg/sheet/rollApi', async importOriginal => ({ ...(await importOriginal<typeof import('../../dg/sheet/rollApi')>()), rollDg: vi.fn() }))
vi.mock('../../cpr/sheet/rollApi', async importOriginal => ({ ...(await importOriginal<typeof import('../../cpr/sheet/rollApi')>()), rollCpr: vi.fn() }))

describe('linkifyShortcuts', () => {
  it('turns Delta Green shortcuts into links, with modifiers', () => {
    expect(linkifyShortcuts('Make a Firearms roll +20 now.', 'delta_green')).toBe('Make a [Firearms roll +20](roll:dg:Firearms:20) now.')
    expect(linkifyShortcuts('a foreign language (Russian) roll at -40%', 'delta_green')).toBe(
      'a [foreign language (Russian) roll at -40%](roll:dg:Foreign%20Language%20%28Russian%29:-40)',
    )
    expect(linkifyShortcuts('SAN roll, Luck roll, DEX roll −20', 'delta_green')).toBe(
      '[SAN roll](roll:dg:SAN:0), [Luck roll](roll:dg:Luck:0), [DEX roll −20](roll:dg:DEX:-20)',
    )
    expect(linkifyShortcuts('a dice roll, Firearmsroll, Firearms rolls', 'delta_green')).toBe('a dice roll, Firearmsroll, Firearms rolls')
  })

  it('turns Cyberpunk RED shortcuts into links, with a DV', () => {
    expect(linkifyShortcuts('Make a DV 15 Handgun check.', 'cyberpunk_red')).toBe('Make a [DV 15 Handgun check](roll:cpr:Handgun:15).')
    expect(linkifyShortcuts('REF check and Language (Streetslang) check', 'cyberpunk_red')).toBe(
      '[REF check](roll:cpr:REF:) and [Language (Streetslang) check](roll:cpr:Language%20%28Streetslang%29:)',
    )
    expect(linkifyShortcuts('Roll a Death Save. Wardrobe & Style check', 'cyberpunk_red')).toBe(
      '[Roll a Death Save](roll:cpr:Death%20Save:). [Wardrobe & Style check](roll:cpr:Wardrobe%20%26%20Style:)',
    )
  })

  it('knows statistics by their full names too', () => {
    expect(linkifyShortcuts('roll ref, roll reflex, Roll Reflexes DV 13, Empathy check', 'cyberpunk_red')).toBe(
      '[roll ref](roll:cpr:REF:), [roll reflex](roll:cpr:REF:), [Roll Reflexes DV 13](roll:cpr:REF:13), [Empathy check](roll:cpr:EMP:)',
    )
    expect(linkifyShortcuts('Roll Dexterity -20, a Sanity roll, roll power', 'delta_green')).toBe(
      '[Roll Dexterity -20](roll:dg:DEX:-20), a [Sanity roll](roll:dg:SAN:0), [roll power](roll:dg:POW:0)',
    )
    // Each system only knows its own statistics.
    expect(linkifyShortcuts('roll strength', 'cyberpunk_red')).toBe('roll strength')
    expect(linkifyShortcuts('roll reflexes', 'delta_green')).toBe('roll reflexes')
  })

  it('reads "Roll X" in Delta Green, with modifiers, in any case', () => {
    expect(linkifyShortcuts('ok roll firearms +20, then Roll SAN.', 'delta_green')).toBe(
      'ok [roll firearms +20](roll:dg:Firearms:20), then [Roll SAN](roll:dg:SAN:0).',
    )
    expect(linkifyShortcuts('Roll your Foreign Language (Russian) at -40%', 'delta_green')).toBe(
      '[Roll your Foreign Language (Russian) at -40%](roll:dg:Foreign%20Language%20%28Russian%29:-40)',
    )
    expect(linkifyShortcuts('Roll DEX and a Luck roll', 'delta_green')).toBe('[Roll DEX](roll:dg:DEX:0) and a [Luck roll](roll:dg:Luck:0)')
    expect(linkifyShortcuts('Roll call, rolled Firearms, roll Firearmsx', 'delta_green')).toBe('Roll call, rolled Firearms, roll Firearmsx')
  })

  it('reads "Roll X" in Cyberpunk RED, with a DV', () => {
    expect(linkifyShortcuts('ok roll evasion', 'cyberpunk_red')).toBe('ok [roll evasion](roll:cpr:Evasion:)')
    expect(linkifyShortcuts('Roll Handgun DV 15 or roll REF vs DV13', 'cyberpunk_red')).toBe(
      '[Roll Handgun DV 15](roll:cpr:Handgun:15) or [roll REF vs DV13](roll:cpr:REF:13)',
    )
    expect(linkifyShortcuts('Roll Language (Spanish) at DV 13, then a Handgun check', 'cyberpunk_red')).toBe(
      '[Roll Language (Spanish) at DV 13](roll:cpr:Language%20%28Spanish%29:13), then a [Handgun check](roll:cpr:Handgun:)',
    )
    expect(linkifyForCampaign('Roll 2d6 and roll Brawling', 'cyberpunk_red', [])).toBe('Roll [2d6](dice:2d6) and [roll Brawling](roll:cpr:Brawling:)')
  })
  it('leaves code, existing links and other systems alone', () => {
    expect(linkifyShortcuts('`Firearms roll` and [Firearms roll](https://x.test)', 'delta_green')).toBe('`Firearms roll` and [Firearms roll](https://x.test)')
    expect(linkifyShortcuts('Firearms roll', 'none')).toBe('Firearms roll')
    expect(linkifyShortcuts('', 'delta_green')).toBe('')
  })

  it('keeps upstream dice buttons, and its d20 checks only outside our systems', () => {
    expect(linkifyForCampaign('ok Roll initiative, or roll for Initiative', 'none', [])).toBe('ok [Roll initiative](roll:init), or [roll for Initiative](roll:init)')
    expect(linkifyForCampaign('Roll initiative! `roll initiative`', 'delta_green', [])).toBe('[Roll initiative](roll:init)! `roll initiative`')
    expect(linkifyForCampaign('troll initiatives', 'cyberpunk_red', [])).toBe('troll initiatives')
    expect(isShortcutHref('roll:init')).toBe(true)
    expect(linkifyForCampaign('roll init, Roll Initative', 'none', [])).toBe('[roll init](roll:init), [Roll Initative](roll:init)')
    expect(linkifyForCampaign('roll initials', 'none', [])).toBe('roll initials')
    expect(linkifyForCampaign('2d6 and a DEX Check', 'delta_green', [])).toBe('[2d6](dice:2d6) and a DEX Check')
    expect(linkifyForCampaign('a DEX Check', 'none', [])).toBe('a [DEX Check](check:DEX)')
    expect(linkifyForCampaign('DV 12 DEX check', 'cyberpunk_red', [])).toBe('[DV 12 DEX check](roll:cpr:DEX:12)')
  })
})

describe('shortcut links', () => {
  it('round-trip and reject anything odd', () => {
    const href = shortcutHref({ system: 'cpr', name: "Wardrobe & Style (Mike's)", dv: 15 })
    expect(isShortcutHref(href)).toBe(true)
    expect(isShortcutHref('dice:2d6')).toBe(false)
    expect(isShortcutHref(undefined)).toBe(false)
    expect(parseShortcutHref(href)).toEqual({ system: 'cpr', name: "Wardrobe & Style (Mike's)", dv: 15 })
    expect(parseShortcutHref('roll:dg:SAN:0')).toEqual({ system: 'dg', name: 'SAN', modifier: 0 })
    expect(parseShortcutHref('roll:dg:SAN:')).toEqual({ system: 'dg', name: 'SAN', modifier: 0 })
    expect(parseShortcutHref('roll:dg:SAN:30')).toBeNull()
    expect(parseShortcutHref('roll:cpr:REF:0')).toBeNull()
    expect(parseShortcutHref('roll:cpr:%E0%A4%A:')).toBeNull()
    expect(parseShortcutHref('roll:x:REF:')).toBeNull()
  })
})

describe('finding the roll on a sheet', () => {
  it('finds Delta Green skills, statistics, SAN and Luck by name', () => {
    const sheet = newAgentSheet()
    sheet.stats.dex.score = 12
    sheet.skills['foreign_language:russian'] = { key: 'foreign_language', type: 'Russian', value: 30, failed: false }
    expect(findDgTarget(sheet, 'firearms')).toEqual({ kind: 'skill', key: 'firearms', label: 'Firearms', base: 20 })
    expect(findDgTarget(sheet, 'Foreign Language (russian)')).toMatchObject({ key: 'foreign_language:russian', base: 30 })
    expect(findDgTarget(sheet, 'dex')).toEqual({ kind: 'stat', key: 'dex', label: 'DEX ×5', base: 60 })
    expect(findDgTarget(sheet, 'STR')).toBeNull()
    expect(findDgTarget(sheet, 'SAN')).toBeNull()
    sheet.san.current = 50
    expect(findDgTarget(sheet, 'san')).toMatchObject({ kind: 'san', base: 50 })
    expect(findDgTarget(sheet, 'Luck')).toMatchObject({ kind: 'luck', base: 50 })
    expect(findDgTarget(sheet, 'Piloting')).toBeNull()
    expect(findDgTarget(newNpcBlock(), 'Firearms')).toBeNull()
  })

  it('finds Cyberpunk RED skills, statistics and the Death Save by name', () => {
    const sheet = newCprSheet()
    sheet.stats.ref = 7
    expect(findCprTarget(sheet, 'handgun')).toEqual({ kind: 'skill', key: 'handgun', stat: 'ref', label: 'Handgun' })
    expect(findCprTarget(sheet, 'Language (streetslang)')).toMatchObject({ key: 'language:streetslang', stat: 'int' })
    expect(findCprTarget(sheet, 'ref')).toEqual({ kind: 'stat', stat: 'ref', label: 'REF' })
    expect(findCprTarget(sheet, 'COOL')).toBeNull()
    expect(findCprTarget(sheet, 'Death Save')).toBeNull()
    sheet.stats.body = 6
    expect(findCprTarget(sheet, 'death save')).toEqual({ kind: 'death_save', label: 'Death Save' })
    expect(findCprTarget(sheet, 'Netrunning')).toBeNull()
    expect(findCprTarget(newCprNpc(), 'Handgun')).toBeNull()
  })
})

describe('ShortcutChip', () => {
  const asVex: AuthorLookup = () => ({ characterId: 'c1', name: 'Vex', portraitUrl: null })
  const nobody: AuthorLookup = () => null

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rollDg).mockResolvedValue({ roll: 12, target: 40, result: 'Success' })
    vi.mocked(rollCpr).mockResolvedValue({ total: 18, success: true })
  })

  const renderChip = (href: string, lookup = asVex, system = 'delta_green') =>
    render(
      <ToastProvider>
        <CampaignSystemProvider system={system} roomId="room1">
          <PostAuthorshipContext.Provider value={lookup}>
            <ShortcutChip href={href}>Shortcut</ShortcutChip>
          </PostAuthorshipContext.Provider>
        </CampaignSystemProvider>
      </ToastProvider>,
    )

  it('rolls a Delta Green skill with the clicker\'s character and the shortcut\'s modifier', async () => {
    vi.mocked(getSheet).mockResolvedValue({ characterId: 'c1', data: newAgentSheet(), calc: {} as never, updatedAt: '', updatedBy: null })
    renderChip('roll:dg:Firearms:20')
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByRole('dialog', { name: 'Roll Firearms 20%' })).toBeInTheDocument()
    expect(screen.getByLabelText('Modifier')).toHaveValue('20')
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollDg).toHaveBeenCalledWith('c1', { kind: 'skill', key: 'firearms', label: 'Firearms', base: 20 }, 20, false, 'room1'))
    expect(await screen.findByText('Rolled 12 against 40%: Success.')).toBeInTheDocument()
  })

  it('rolls a Cyberpunk RED check against the shortcut\'s DV, and a Death Save', async () => {
    const sheet = newCprSheet()
    sheet.stats.ref = 7
    sheet.stats.body = 6
    sheet.luck.current = 2
    vi.mocked(getCprSheet).mockResolvedValue({ characterId: 'c1', data: sheet, calc: {} as never, updatedAt: '', updatedBy: null })
    const { unmount } = renderChip('roll:cpr:Handgun:15', asVex, 'cyberpunk_red')
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByLabelText('DV (optional)')).toHaveValue('15')
    expect(screen.getByLabelText('Spend Luck (2 left)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() =>
      expect(rollCpr).toHaveBeenCalledWith('c1', { kind: 'skill', key: 'handgun', stat: 'ref', label: 'Handgun' }, { modifier: 0, dv: 15, luck: 0, secret: false }, 'room1'),
    )
    expect(await screen.findByText('Total 18: Success.')).toBeInTheDocument()
    unmount()
    renderChip('roll:cpr:Death%20Save:', asVex, 'cyberpunk_red')
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByLabelText('Death Save penalty')).toBeInTheDocument()
    expect(screen.queryByLabelText('DV (optional)')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(rollCpr).toHaveBeenLastCalledWith('c1', { kind: 'death_save', label: 'Death Save' }, expect.anything(), 'room1'))
  })

  it('explains when there is no character, no sheet, or no such skill', async () => {
    renderChip('roll:dg:Firearms:0', nobody)
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByText(/you aren't playing a character right now/)).toBeInTheDocument()
    expect(getSheet).not.toHaveBeenCalled()
  })

  it('explains a missing sheet or skill, and load failures', async () => {
    vi.mocked(getSheet).mockResolvedValueOnce(null)
    const { unmount } = renderChip('roll:dg:Firearms:0')
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByText('Vex has no sheet yet.')).toBeInTheDocument()
    unmount()
    vi.mocked(getSheet).mockResolvedValueOnce({ characterId: 'c1', data: newAgentSheet(), calc: {} as never, updatedAt: '', updatedBy: null })
    const second = renderChip('roll:dg:Piloting:0')
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByText('Vex has no Piloting on their sheet yet.')).toBeInTheDocument()
    second.unmount()
    vi.mocked(getSheet).mockRejectedValueOnce(new Error('offline'))
    renderChip('roll:dg:Firearms:0')
    fireEvent.click(screen.getByRole('button', { name: /Shortcut/ }))
    expect(await screen.findByText('offline')).toBeInTheDocument()
  })

  it('shows a malformed link as plain text', () => {
    renderChip('roll:dg:SAN:99')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('Shortcut')).toBeInTheDocument()
  })
})
