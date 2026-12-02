import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../contexts/ToastContext'
import { supabase } from '../../../lib/supabase'
import { PostAuthorshipContext, type AuthorLookup } from '../authorship/authorshipContext'
import { ShortcutChip } from '../rolls/ShortcutChip'
import { CampaignSystemProvider } from '../systems/campaignSystemContext'
import { InitiativeBar } from './InitiativeBar'
import { InitiativeEntry } from './InitiativeEntry'
import * as api from './initiativeApi'

vi.mock('../../../lib/supabase', () => ({ supabase: { channel: vi.fn() } }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../characters/useCharacterList', () => ({
  useCharacterList: () => ({
    characters: [
      { id: 'c1', name: 'Vex', kind: 'pc' },
      { id: 'n1', name: 'Boss', kind: 'npc' },
    ],
    tags: [],
    loading: false,
    error: null,
    reload: () => {},
  }),
}))
vi.mock('./initiativeApi', async importOriginal => {
  const actual = await importOriginal<typeof import('./initiativeApi')>()
  const fns = [
    'getInitiative', 'startInitiative', 'rollInitiative', 'addInitiativeEntry', 'updateInitiativeEntry', 'moveInitiativeEntry',
    'removeInitiativeEntry', 'nextInitiativeTurn', 'endInitiative', 'getInitiativeDice', 'setInitiativeDice',
  ]
  return { ...actual, ...Object.fromEntries(fns.map(f => [f, vi.fn().mockResolvedValue(null)])) }
})

let realtimeHandlers: Array<() => void> = []
function mockRealtime() {
  realtimeHandlers = []
  const channel = {
    on: vi.fn().mockImplementation((_e: string, _f: unknown, cb: () => void) => {
      realtimeHandlers.push(cb)
      return channel
    }),
    subscribe: vi.fn().mockImplementation((cb: (status: string) => void) => {
      cb('SUBSCRIBED')
      return channel
    }),
    unsubscribe: vi.fn(),
  }
  vi.mocked(supabase.channel).mockReturnValue(channel as never)
}

const asVex: AuthorLookup = () => ({ characterId: 'c1', name: 'Vex', portraitUrl: null })
const nobody: AuthorLookup = () => null

const running: api.Initiative = {
  id: 'i1',
  round: 2,
  currentEntryId: 'e2',
  entries: [
    { id: 'e1', characterId: 'c1', name: 'Vex', value: 14, detail: '1d10 8 + REF 6' },
    { id: 'e2', characterId: null, name: 'Goon', value: 9, detail: null },
  ],
}

function renderBar(props: Partial<React.ComponentProps<typeof InitiativeBar>> = {}, lookup = asVex) {
  return render(
    <ToastProvider>
      <PostAuthorshipContext.Provider value={lookup}>
        <InitiativeBar channelId="ch1" roomId="room1" system="cyberpunk_red" isGM isArchived={false} {...props} />
      </PostAuthorshipContext.Provider>
    </ToastProvider>,
  )
}

describe('InitiativeBar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRealtime()
    vi.mocked(api.getInitiative).mockResolvedValue(running)
    vi.mocked(api.getInitiativeDice).mockResolvedValue('1d20')
    vi.mocked(api.rollInitiative).mockResolvedValue({ value: 13, detail: '1d10 7 + REF 6' })
  })

  it('shows nothing while initiative is not running, and appears live when it starts', async () => {
    vi.mocked(api.getInitiative).mockResolvedValueOnce(null)
    renderBar()
    await waitFor(() => expect(api.getInitiative).toHaveBeenCalledWith('ch1', 'room1'))
    expect(screen.queryByRole('region', { name: 'Initiative' })).not.toBeInTheDocument()
    act(() => realtimeHandlers[0]())
    expect(await screen.findByRole('region', { name: 'Initiative' })).toBeInTheDocument()
  })

  it('shows the order, the round and whose turn it is', async () => {
    renderBar({ isGM: false })
    expect(await screen.findByText('Initiative · Round 2')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items.map(i => i.textContent)).toEqual(['14Vex', '9Goon'])
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(items[0]).toHaveAttribute('title', '1d10 8 + REF 6')
    expect(screen.queryByRole('button', { name: 'Next turn' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Roll initiative' })).toBeInTheDocument()
  })

  it('says when nobody is in the order yet, and hides buttons in an archived campaign', async () => {
    vi.mocked(api.getInitiative).mockResolvedValue({ id: 'i1', round: 0, currentEntryId: null, entries: [] })
    renderBar({ isArchived: true })
    expect(await screen.findByText('Nobody is in the order yet.')).toBeInTheDocument()
    expect(screen.getByText('Initiative')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('lets the GM run turns, re-order, change, remove and end', async () => {
    renderBar()
    fireEvent.click(await screen.findByRole('button', { name: 'Next turn' }))
    await waitFor(() => expect(api.nextInitiativeTurn).toHaveBeenCalledWith('ch1', 'room1'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit order' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Edit order' }))
    expect(screen.getByRole('button', { name: 'Move Vex up' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Move Vex down' }))
    await waitFor(() => expect(api.moveInitiativeEntry).toHaveBeenCalledWith('e1', 1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move Goon up' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Move Goon up' }))
    await waitFor(() => expect(api.moveInitiativeEntry).toHaveBeenCalledWith('e2', -1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Goon' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Remove Goon' }))
    await waitFor(() => expect(api.removeInitiativeEntry).toHaveBeenCalledWith('e2'))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Change Vex' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Change Vex' }))
    fireEvent.change(screen.getByLabelText('Number'), { target: { value: 'x' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Change Vex' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Vex (hurt)' } })
    fireEvent.change(screen.getByLabelText('Number'), { target: { value: '11' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateInitiativeEntry).toHaveBeenCalledWith('e1', 'Vex (hurt)', 11))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'End' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'End' }))
    expect(api.endInitiative).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Click again to end' }))
    await waitFor(() => expect(api.endInitiative).toHaveBeenCalledWith('ch1', 'room1'))
  })

  it('shows the database message when a change fails', async () => {
    vi.mocked(api.nextInitiativeTurn).mockRejectedValueOnce(new Error('Only the GM can do that.'))
    renderBar()
    fireEvent.click(await screen.findByRole('button', { name: 'Next turn' }))
    expect(await screen.findByText('Only the GM can do that.')).toBeInTheDocument()
  })

  it('starts turns from the top before the first turn', async () => {
    vi.mocked(api.getInitiative).mockResolvedValue({ ...running, round: 0, currentEntryId: null })
    renderBar()
    fireEvent.click(await screen.findByRole('button', { name: 'Start turns' }))
    await waitFor(() => expect(api.nextInitiativeTurn).toHaveBeenCalled())
  })

  it('lets the GM add a name with a set number, or roll for a character', async () => {
    renderBar()
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }))
    expect(screen.getByText(/Rolls use 1d10 \+ REF/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add with number' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Goon 2' } })
    fireEvent.change(screen.getByLabelText('Number'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add with number' }))
    await waitFor(() => expect(api.addInitiativeEntry).toHaveBeenCalledWith('ch1', 'room1', 'Goon 2', 12, null))
    expect(await screen.findByText('Added Goon 2.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Character'), { target: { value: 'n1' } })
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    expect(screen.getByText(/from the sheet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(api.rollInitiative).toHaveBeenCalledWith('ch1', 'room1', { characterId: 'n1' }))
    expect(await screen.findByText('Rolled for Boss.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Goon 3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(api.rollInitiative).toHaveBeenCalledWith('ch1', 'room1', { name: 'Goon 3' }))
  })

  it('reports a failed add', async () => {
    vi.mocked(api.addInitiativeEntry).mockRejectedValueOnce(new Error('The number must be between -99 and 999.'))
    renderBar()
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }))
    fireEvent.change(screen.getByLabelText('Character'), { target: { value: 'c1' } })
    fireEvent.change(screen.getByLabelText('Number'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add with number' }))
    expect(await screen.findByText('The number must be between -99 and 999.')).toBeInTheDocument()
  })

  it('in Delta Green adds by DEX, and only for characters', async () => {
    renderBar({ system: 'delta_green' })
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }))
    expect(screen.getByText(/Rolls use DEX \(no roll\)/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cultist' } })
    expect(screen.getByRole('button', { name: 'Add by DEX' })).toBeDisabled()
    expect(api.getInitiativeDice).not.toHaveBeenCalled()
  })

  it('in other games lets the GM change the dice', async () => {
    renderBar({ system: 'none' })
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }))
    expect(await screen.findByText(/Rolls use 1d20/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change dice' }))
    fireEvent.change(screen.getByLabelText('Initiative dice'), { target: { value: '2D6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.setInitiativeDice).toHaveBeenCalledWith('ch1', '2D6'))
    expect(await screen.findByText(/Rolls use 2d6/)).toBeInTheDocument()

    vi.mocked(api.setInitiativeDice).mockRejectedValueOnce(new Error('Use dice like 1d20 or 2d6+1.'))
    fireEvent.click(screen.getByRole('button', { name: 'Change dice' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Use dice like 1d20 or 2d6+1.')).toBeInTheDocument()
  })

  it('falls back to 1d20 when the dice cannot be read', async () => {
    vi.mocked(api.getInitiativeDice).mockRejectedValueOnce(new Error('offline'))
    renderBar({ system: 'none' })
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }))
    expect(await screen.findByText(/Rolls use 1d20/)).toBeInTheDocument()
  })

  it('lets a player roll their character in with a bonus (Cyberpunk RED)', async () => {
    renderBar({ isGM: false })
    fireEvent.click(await screen.findByRole('button', { name: 'Roll initiative' }))
    expect(await screen.findByRole('dialog', { name: 'Roll Initiative: Vex' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Bonus'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(api.rollInitiative).toHaveBeenCalledWith('ch1', 'room1', { characterId: 'c1' }, 2))
    expect(await screen.findByText('Vex: initiative 13 (1d10 7 + REF 6).')).toBeInTheDocument()
  })

  it('rolls straight away in Delta Green, and explains when there is no character', async () => {
    vi.mocked(api.rollInitiative).mockResolvedValueOnce({ value: 12, detail: 'DEX 12' })
    const { unmount } = renderBar({ isGM: false, system: 'delta_green' })
    fireEvent.click(await screen.findByRole('button', { name: 'Roll initiative' }))
    expect(await screen.findByText('Vex: initiative 12 (DEX 12).')).toBeInTheDocument()
    expect(api.rollInitiative).toHaveBeenCalledWith('ch1', 'room1', { characterId: 'c1' })

    vi.mocked(api.rollInitiative).mockRejectedValueOnce(new Error('Vex has no DEX on their sheet yet.'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Roll initiative' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Roll initiative' }))
    expect(await screen.findByText('Vex has no DEX on their sheet yet.')).toBeInTheDocument()
    unmount()

    renderBar({ isGM: false }, nobody)
    fireEvent.click(await screen.findByRole('button', { name: 'Roll initiative' }))
    expect(await screen.findByText(/playing one right now/)).toBeInTheDocument()
    expect(api.rollInitiative).toHaveBeenCalledTimes(2)
  })
})

describe('InitiativeEntry', () => {
  beforeEach(() => vi.clearAllMocks())

  it('starts initiative in the open room', async () => {
    const onStarted = vi.fn()
    render(
      <ToastProvider>
        <InitiativeEntry channelId="ch1" roomId={null} className="item" onStarted={onStarted} />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Initiative' }))
    await waitFor(() => expect(api.startInitiative).toHaveBeenCalledWith('ch1', null))
    expect(onStarted).toHaveBeenCalled()
    expect(await screen.findByText(/Initiative is running in this room/)).toBeInTheDocument()

    vi.mocked(api.startInitiative).mockRejectedValueOnce(new Error('Only the GM can do that.'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Initiative' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Initiative' }))
    expect(await screen.findByText('Only the GM can do that.')).toBeInTheDocument()
  })
})

describe('"Roll initiative" in the chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.rollInitiative).mockResolvedValue({ value: 15, detail: '1d20 15' })
  })

  const renderChip = (isGM: boolean, channelId: string | null = 'ch1') =>
    render(
      <ToastProvider>
        <CampaignSystemProvider system="none" roomId="room1" channelId={channelId} isGM={isGM}>
          <PostAuthorshipContext.Provider value={asVex}>
            <ShortcutChip href="roll:init">Roll initiative</ShortcutChip>
          </PostAuthorshipContext.Provider>
        </CampaignSystemProvider>
      </ToastProvider>,
    )

  it('starts the tracker when the GM clicks it', async () => {
    renderChip(true)
    fireEvent.click(screen.getByRole('button', { name: /Roll initiative/ }))
    await waitFor(() => expect(api.startInitiative).toHaveBeenCalledWith('ch1', 'room1'))
    expect(await screen.findByText(/Initiative is running in this room/)).toBeInTheDocument()
    vi.mocked(api.startInitiative).mockRejectedValueOnce(new Error('nope'))
    await waitFor(() => expect(screen.getByRole('button', { name: /Roll initiative/ })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /Roll initiative/ }))
    expect(await screen.findByText('nope')).toBeInTheDocument()
  })

  it('rolls the player character in', async () => {
    renderChip(false)
    fireEvent.click(screen.getByRole('button', { name: /Roll initiative/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Roll' }))
    await waitFor(() => expect(api.rollInitiative).toHaveBeenCalledWith('ch1', 'room1', { characterId: 'c1' }, 0))
  })

  it('is plain text outside a campaign', () => {
    renderChip(false, null)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('Roll initiative')).toBeInTheDocument()
  })
})
