import { CprCharacterSheet } from '../../cpr/sheet/CprCharacterSheet'
import { CharacterSheet } from '../../dg/sheet/CharacterSheet'
import type { SheetOwner } from '../sheetPdf/pdfForm'
import { useCampaignSystem } from './campaignSystemContext'
import { sheetSystemFor } from './systems'

interface SystemSheetProps {
  channelId: string
  characterId: string
  kind: 'pc' | 'npc'
  canEdit: boolean
  isGM: boolean
  onEditingChange?: (editing: boolean) => void
  /** Name and aliases for PDF export. */
  who?: SheetOwner
}

/** The character sheet for the campaign's game system (nothing for systems without one). */
export function SystemSheet(props: SystemSheetProps) {
  const system = sheetSystemFor(useCampaignSystem())
  if (system === 'delta_green') return <CharacterSheet {...props} />
  if (system === 'cyberpunk_red') return <CprCharacterSheet {...props} />
  return null
}
