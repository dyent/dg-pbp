import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import { supabase } from '../../../lib/supabase'
import { cprSummary, rollCpr } from '../../cpr/sheet/rollApi'
import { dgSummary, rollDg } from '../../dg/sheet/rollApi'
import { RollButton, RollDialog, type RollRequest } from './RollDialog'

vi.mock('../../../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }))

function renderDialog(request: Partial<RollRequest> = {}, isGM = false) {
  const roll = vi.fn().mockResolvedValue('Rolled 37 against 40%: Success.')
  const onClose = vi.fn()
  render(
    <ToastProvider>
      <RollDialog isGM={isGM} onClose={onClose} request={{ title: 'Firearms 40%', modifier: { kind: 'steps', steps: [-20, 0, 20] }, roll, ...request }} />
    </ToastProvider>,
  )
  return { roll, onClose }
}

describe('RollDialog', () => {
  it('rolls with the chosen step and shows the result', async () => {
    const { roll, onClose } = renderDialog({ hint: 'A failed roll ticks the box.' })
    expect(screen.getByRole('dialog', { name: 'Roll Firearms 40%' })).toBeInTheDocument()
    expect(screen.getByText('A failed roll ticks the box.')).toBeInTheDocument()
    expect(screen.queryByText(/Secret roll/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(roll).toHaveBeenCalledWith({ modifier: 20, dv: null, luck: 0, secret: false }))
    expect(await screen.findByText('Rolled 37 against 40%: Success.')).toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })

  it('offers the GM a secret roll, DV and Luck, and checks the numbers', async () => {
    const { roll } = renderDialog({ modifier: { kind: 'range', min: -20, max: 20 }, dv: true, luckLeft: 3 }, true)
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '25' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The modifier must be between -20 and 20.')
    expect(screen.getByRole('button', { name: 'Roll' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '-2' } })
    fireEvent.change(screen.getByLabelText('Spend Luck (3 left)'), { target: { value: '4' } })
    expect(screen.getByRole('alert')).toHaveTextContent('You can spend 0 to 3 Luck.')
    fireEvent.change(screen.getByLabelText('Spend Luck (3 left)'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('DV (optional)'), { target: { value: '15' } })
    fireEvent.click(screen.getByLabelText('Secret roll (only you see it)'))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(roll).toHaveBeenCalledWith({ modifier: -2, dv: 15, luck: 2, secret: true }))
  })

  it('rejects an impossible DV, has no modifier for damage, and reports failures', async () => {
    const { roll, onClose } = renderDialog({ modifier: { kind: 'none' }, dv: true })
    expect(screen.queryByLabelText('Modifier')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('DV (optional)'), { target: { value: '0' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The DV must be between 1 and 99.')
    fireEvent.change(screen.getByLabelText('DV (optional)'), { target: { value: '' } })
    roll.mockRejectedValueOnce(new Error('Not enough Luck points left.'))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(await screen.findByText('Not enough Luck points left.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('takes a signed modifier: typed with + or −, or stepped with the buttons', async () => {
    const { roll } = renderDialog({ modifier: { kind: 'range', min: -20, max: 20 }, initial: { modifier: 3 } })
    const box = screen.getByLabelText('Modifier')
    expect(box).toHaveValue('+3')
    expect(screen.getByText('Added to the roll: use − for a penalty, e.g. −2.')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: '+5x' } })
    expect(box).toHaveValue('+5')
    fireEvent.click(screen.getByRole('button', { name: 'Raise the modifier' }))
    expect(box).toHaveValue('+6')
    fireEvent.change(box, { target: { value: '−1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lower the modifier' }))
    expect(box).toHaveValue('−2')
    fireEvent.change(box, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lower the modifier' }))
    fireEvent.change(box, { target: { value: '-' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The modifier must be between -20 and 20.')
    expect(screen.getByRole('button', { name: 'Raise the modifier' })).toBeDisabled()
    fireEvent.change(box, { target: { value: '4' } })
    fireEvent.blur(box)
    expect(box).toHaveValue('+4')
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(roll).toHaveBeenCalledWith(expect.objectContaining({ modifier: 4 })))
  })

  it('names the Death Save penalty', () => {
    renderDialog({ modifier: { kind: 'range', min: 0, max: 20, label: 'Death Save penalty' } })
    fireEvent.change(screen.getByLabelText('Death Save penalty'), { target: { value: '30' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The death save penalty must be between 0 and 20.')
  })

  it('has a labelled roll button', () => {
    const onClick = vi.fn()
    render(<RollButton label="Firearms 40%" onClick={onClick} />)
    fireEvent.click(screen.getByRole('button', { name: 'Roll Firearms 40%' }))
    expect(onClick).toHaveBeenCalled()
  })
})

describe('roll calls', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks the database to roll Delta Green', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: { roll: 100, target: 60, result: 'Fumble' }, error: null } as never)
    const r = await rollDg('c1', { kind: 'skill', key: 'firearms', label: 'Firearms', base: 40 }, 20, false, 'room1')
    expect(supabase.rpc).toHaveBeenCalledWith('dg_roll', {
      p_character_id: 'c1', p_kind: 'skill', p_key: 'firearms', p_label: 'Firearms', p_modifier: 20, p_secret: false, p_sub_channel_id: 'room1',
    })
    expect(dgSummary(r)).toBe('Rolled 00 against 60%: Fumble.')
    expect(dgSummary({ roll: 7, target: 50, result: 'Success' })).toBe('Rolled 07 against 50%: Success.')
    await rollDg('c1', { kind: 'luck', key: null, label: 'Luck', base: 50 }, 0, true, null)
    expect(supabase.rpc).toHaveBeenLastCalledWith('dg_roll', expect.objectContaining({ p_key: undefined, p_sub_channel_id: undefined, p_secret: true }))
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'no' } } as never)
    await expect(rollDg('c1', { kind: 'san', key: null, label: 'SAN', base: 50 }, 0, false, null)).rejects.toThrow('no')
  })

  it('asks the database to roll Cyberpunk RED', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: { total: 20, success: true }, error: null } as never)
    const choice = { modifier: 1, dv: 15, luck: 2, secret: false }
    const skill = { kind: 'skill' as const, key: 'handgun', stat: 'ref' as const, label: 'Handgun' }
    const r = await rollCpr('c1', skill, choice, null)
    expect(supabase.rpc).toHaveBeenCalledWith('cpr_roll', {
      p_character_id: 'c1', p_kind: 'skill', p_key: 'handgun', p_stat: 'ref', p_label: 'Handgun',
      p_modifier: 1, p_dv: 15, p_luck: 2, p_secret: false, p_sub_channel_id: undefined,
    })
    expect(cprSummary(skill, r)).toBe('Total 20: Success.')
    expect(cprSummary(skill, { total: 8, success: false })).toBe('Total 8: Failure.')
    expect(cprSummary({ kind: 'stat', stat: 'cool', label: 'COOL' }, { total: 9, success: null })).toBe('Total 9.')
    expect(cprSummary({ kind: 'damage', weapon: 0, label: 'Pistol' }, { total: 11, success: null })).toBe('11 damage.')
    expect(cprSummary({ kind: 'death_save', label: 'Death Save' }, { total: 3, success: true })).toBe('Death Save: survives.')
    expect(cprSummary({ kind: 'death_save', label: 'Death Save' }, { total: 9, success: false })).toBe('Death Save: fails.')
    await rollCpr('c1', { kind: 'damage', weapon: 2, label: 'Pistol' }, { modifier: 0, dv: null, luck: 0, secret: true }, 'r')
    expect(supabase.rpc).toHaveBeenLastCalledWith('cpr_roll', expect.objectContaining({ p_kind: 'damage', p_key: '2', p_stat: undefined }))
    vi.mocked(supabase.rpc).mockResolvedValue({ data: {}, error: null } as never)
    expect((await rollCpr('c1', { kind: 'death_save', label: 'Death Save' }, choice, null)).success).toBeNull()
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'no' } } as never)
    await expect(rollCpr('c1', skill, choice, null)).rejects.toThrow('no')
  })
})
