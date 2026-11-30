import { createContext, useContext, useMemo, type ReactNode } from 'react'

interface CampaignContextValue {
  system: string
  /** The room open in the chat (null = the main room), where sheet rolls are posted. */
  roomId: string | null
}

const CampaignSystemContext = createContext<CampaignContextValue | null>(null)

/** Makes the campaign's game system (e.g. `delta_green`) and open room available to our panels. */
export function CampaignSystemProvider({ system, roomId = null, children }: { system: string | null | undefined; roomId?: string | null; children: ReactNode }) {
  const value = useMemo(() => ({ system: system ?? 'none', roomId }), [system, roomId])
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
