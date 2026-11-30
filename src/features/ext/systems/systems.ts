import type { GameSystem } from '../../../game-systems'

/**
 * Game systems the fork adds to upstream's system selector (DECISIONS.md #53).
 * No profile modifiers: these systems keep their numbers on our own sheets,
 * so upstream's d20 modifier fields stay hidden for them.
 */
export const EXT_GAME_SYSTEMS: Record<string, GameSystem> = {
  delta_green: { id: 'delta_green', name: 'Delta Green', attributes: [] },
  cyberpunk_red: { id: 'cyberpunk_red', name: 'Cyberpunk RED', attributes: [] },
}

/** Which character sheet a campaign's system uses. */
export type SheetSystem = 'delta_green' | 'cyberpunk_red'

/** The sheet for a campaign's game system, or null when the system has none. */
export function sheetSystemFor(gameSystem: string | null | undefined): SheetSystem | null {
  return gameSystem === 'delta_green' || gameSystem === 'cyberpunk_red' ? gameSystem : null
}
