import { createContext, useContext, type ReactNode } from 'react'

const CampaignSystemContext = createContext<string | null>(null)

/** Makes the campaign's game system (e.g. `delta_green`) available to our panels. */
export function CampaignSystemProvider({ system, children }: { system: string | null | undefined; children: ReactNode }) {
  return <CampaignSystemContext.Provider value={system ?? 'none'}>{children}</CampaignSystemContext.Provider>
}

/** The campaign's game system, or null outside a campaign. */
export function useCampaignSystem(): string | null {
  return useContext(CampaignSystemContext)
}
