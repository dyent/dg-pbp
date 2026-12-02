import { createContext, useContext, useMemo, type ReactNode } from 'react'

interface CampaignContextValue {
  system: string
  /** The room open in the chat (null = the main room), where sheet rolls are posted. */
  roomId: string | null
  /** The campaign, and whether the viewer is its GM (for initiative buttons in the chat). */
  channelId: string | null
  isGM: boolean
}

const CampaignSystemContext = createContext<CampaignContextValue | null>(null)

/** Makes the campaign's game system (e.g. `delta_green`) and open room available to our panels. */
export function CampaignSystemProvider({ system, roomId = null, channelId = null, isGM = false, children }: { system: string | null | undefined; roomId?: string | null; channelId?: string | null; isGM?: boolean; children: ReactNode }) {
  const value = useMemo(() => ({ system: system ?? 'none', roomId, channelId, isGM }), [system, roomId, channelId, isGM])
  return <CampaignSystemContext.Provider value={value}>{children}</CampaignSystemContext.Provider>
}

/** The campaign's game system, or null outside a campaign. */
export function useCampaignSystem(): string | null {
  return useContext(CampaignSystemContext)?.system ?? null
}

/** The room open in the chat (null for the main room or outside a campaign). */
export function useCampaignRoom(): string | null {
  return useContext(CampaignSystemContext)?.roomId ?? null
}

/** The open campaign and whether the viewer is its GM; null outside a campaign. */
export function useCampaignChannel(): { channelId: string; isGM: boolean } | null {
  const value = useContext(CampaignSystemContext)
  return value?.channelId ? { channelId: value.channelId, isGM: value.isGM } : null
}
