import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GAME_SYSTEM_OPTIONS, getSystemAttributes } from '../../../game-systems'
import { CampaignSystemProvider, useCampaignSystem } from './campaignSystemContext'
import { sheetSystemFor } from './systems'

function Show() {
  return <span>{String(useCampaignSystem())}</span>
}

describe('fork game systems', () => {
  it('adds Delta Green and Cyberpunk RED to the system selector, without profile modifiers', () => {
    const names = GAME_SYSTEM_OPTIONS.map(o => o.name)
    expect(names).toContain('Delta Green')
    expect(names).toContain('Cyberpunk RED')
    expect(names[0]).toBe('None (Generic)')
    expect(getSystemAttributes('delta_green')).toEqual([])
    expect(getSystemAttributes('cyberpunk_red')).toEqual([])
  })

  it('knows which systems have a sheet', () => {
    expect(sheetSystemFor('delta_green')).toBe('delta_green')
    expect(sheetSystemFor('cyberpunk_red')).toBe('cyberpunk_red')
    expect(sheetSystemFor('none')).toBeNull()
    expect(sheetSystemFor(null)).toBeNull()
  })

  it('passes the campaign system down, as none when unset and null outside a campaign', () => {
    const { unmount } = render(<CampaignSystemProvider system="cyberpunk_red"><Show /></CampaignSystemProvider>)
    expect(screen.getByText('cyberpunk_red')).toBeInTheDocument()
    unmount()
    const second = render(<CampaignSystemProvider system={null}><Show /></CampaignSystemProvider>)
    expect(screen.getByText('none')).toBeInTheDocument()
    second.unmount()
    render(<Show />)
    expect(screen.getByText('null')).toBeInTheDocument()
  })
})
