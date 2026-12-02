import { useState, type ReactNode } from 'react'
import { useToast } from '../../../contexts/ToastContext'
import { useAuth } from '../../auth/useAuth'
import { getCprSheet } from '../../cpr/sheet/cprApi'
import { parseCpr, skillDef, skillLabel as cprSkillLabel, STAT_KEYS as CPR_STATS, type StatKey } from '../../cpr/sheet/cprModel'
import { cprSummary, rollCpr, type CprRollTarget } from '../../cpr/sheet/rollApi'
import { DG_MODIFIERS, dgSummary, rollDg, type DgRollTarget } from '../../dg/sheet/rollApi'
import { getSheet } from '../../dg/sheet/sheetApi'
import { parseSheet, skillLabel as dgSkillLabel, STAT_KEYS as DG_STATS } from '../../dg/sheet/sheetModel'
import { useAuthorLookup } from '../authorship/authorshipContext'
import { startInitiative } from '../initiative/initiativeApi'
import { useRollInitiative } from '../initiative/useRollInitiative'
import { useCampaignChannel, useCampaignRoom, useCampaignSystem } from '../systems/campaignSystemContext'
import { RollDialog, type RollRequest } from './RollDialog'
import { isInitiativeHref, parseShortcutHref, type Shortcut } from './shortcuts'

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The Delta Green roll a shortcut names on this sheet, or null when the sheet doesn't have it. */
export function findDgTarget(data: unknown, name: string): DgRollTarget | null {
  const sheet = parseSheet(data, 'agent')
  const stat = DG_STATS.find(k => same(k, name))
  if (stat) {
    const score = sheet.stats[stat].score
    return score === null ? null : { kind: 'stat', key: stat, label: `${stat.toUpperCase()} ×5`, base: score * 5 }
  }
  if (same(name, 'SAN')) return sheet.san.current === null ? null : { kind: 'san', key: null, label: 'SAN', base: sheet.san.current }
  if (same(name, 'Luck')) return { kind: 'luck', key: null, label: 'Luck', base: 50 }
  if (sheet.format !== 'agent') return null
  const hit = Object.entries(sheet.skills).find(([, s]) => same(dgSkillLabel(s), name))
  if (!hit || hit[1].value === null) return null
  return { kind: 'skill', key: hit[0], label: dgSkillLabel(hit[1]), base: hit[1].value }
}

/** The Cyberpunk RED roll a shortcut names on this sheet, or null when the sheet doesn't have it. */
export function findCprTarget(data: unknown, name: string): CprRollTarget | null {
  const sheet = parseCpr(data, 'cpr')
  if (same(name, 'Death Save')) return sheet.stats.body === null ? null : { kind: 'death_save', label: 'Death Save' }
  const stat = CPR_STATS.find(k => same(k, name)) as StatKey | undefined
  if (stat) return sheet.stats[stat] === null ? null : { kind: 'stat', stat, label: stat.toUpperCase() }
  if (sheet.format !== 'cpr') return null
  const hit = Object.entries(sheet.skills).find(([, s]) => same(cprSkillLabel(s), name))
  const def = hit ? skillDef(hit[1].key) : undefined
  return hit && def ? { kind: 'skill', key: hit[0], stat: def.stat, label: cprSkillLabel(hit[1]) } : null
}

function requestFor(shortcut: Shortcut, characterId: string, data: unknown, roomId: string | null): RollRequest | null {
  if (shortcut.system === 'dg') {
    const target = findDgTarget(data, shortcut.name)
    if (!target) return null
    return {
      title: `${target.label} ${target.base}%`,
      modifier: { kind: 'steps', steps: DG_MODIFIERS },
      initial: { modifier: shortcut.modifier },
      hint: target.kind === 'skill' ? 'A failed roll ticks the box beside the skill, for the improvement roll.' : undefined,
      roll: async choice => dgSummary(await rollDg(characterId, target, choice.modifier, false, roomId)),
    }
  }
  const target = findCprTarget(data, shortcut.name)
  if (!target) return null
  const check = target.kind === 'skill' || target.kind === 'stat'
  const sheet = parseCpr(data, 'cpr')
  return {
    title: target.label,
    modifier: check ? { kind: 'range', min: -20, max: 20 } : { kind: 'range', min: 0, max: 20, label: 'Death Save penalty' },
    dv: check,
    luckLeft: check && sheet.format === 'cpr' ? sheet.luck.current ?? 0 : undefined,
    initial: { dv: shortcut.dv },
    hint: check ? 'd10 + STAT + skill. A 10 adds another d10; a 1 takes one away.' : 'Succeeds when d10 + penalty is under BODY; a 10 always fails.',
    roll: async choice => cprSummary(target, await rollCpr(characterId, target, choice, roomId)),
  }
}

const CHIP =
  'mx-0.5 inline-flex items-center rounded border border-primary-200 bg-primary-100 px-1.5 py-0.5 text-[0.9em] font-medium text-primary-800 shadow-sm hover:bg-primary-200 disabled:opacity-60 dark:border-primary-800 dark:bg-primary-900 dark:text-primary-200 dark:hover:bg-primary-800'

function DiceIcon() {
  return (
    <svg className="mr-1 h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" strokeWidth={2} />
      <circle cx="9" cy="8.5" r="1.4" fill="currentColor" />
      <circle cx="9" cy="12" r="1.4" fill="currentColor" />
      <circle cx="9" cy="15.5" r="1.4" fill="currentColor" />
      <circle cx="15" cy="8.5" r="1.4" fill="currentColor" />
      <circle cx="15" cy="12" r="1.4" fill="currentColor" />
      <circle cx="15" cy="15.5" r="1.4" fill="currentColor" />
    </svg>
  )
}

/**
 * A chat shortcut ("Firearms roll", "DV 15 Handgun check", "Roll initiative")
 * drawn as a button. Clicking a sheet roll rolls with the clicker's own
 * character: the one they are posting as right now.
 */
export function ShortcutChip({ href, children }: { href: string; children: ReactNode }) {
  if (isInitiativeHref(href)) return <InitiativeChip>{children}</InitiativeChip>
  return <SheetShortcutChip href={href}>{children}</SheetShortcutChip>
}

/**
 * "Roll initiative": a player rolls their character into the open room's
 * tracker; the GM's click starts the tracker there (they add NPCs from it).
 */
function InitiativeChip({ children }: { children: ReactNode }) {
  const campaign = useCampaignChannel()
  const system = useCampaignSystem()
  const roomId = useCampaignRoom()
  const { addToast } = useToast()
  const { roll, dialog, busy } = useRollInitiative(campaign?.channelId ?? '', roomId, system)
  const [starting, setStarting] = useState(false)
  if (!campaign) return <span>{children}</span>

  const click = () => {
    if (!campaign.isGM) return void roll()
    setStarting(true)
    startInitiative(campaign.channelId, roomId)
      .then(() => addToast('Initiative is running in this room. Add NPCs from the tracker at the top.', 'success'))
      .catch(err => addToast(err instanceof Error ? err.message : 'Could not start initiative.', 'error'))
      .finally(() => setStarting(false))
  }

  return (
    <>
      <button type="button" onClick={click} disabled={busy || starting} title={campaign.isGM ? 'Start initiative in this room' : 'Roll initiative for your character'} className={CHIP}>
        <DiceIcon />
        {children}
      </button>
      {dialog}
    </>
  )
}

function SheetShortcutChip({ href, children }: { href: string; children: ReactNode }) {
  const shortcut = parseShortcutHref(href)
  const { user } = useAuth()
  const authorAt = useAuthorLookup()
  const roomId = useCampaignRoom()
  const { addToast } = useToast()
  const [busy, setBusy] = useState(false)
  const [request, setRequest] = useState<RollRequest | null>(null)

  if (!shortcut) return <span>{children}</span>

  const open = async () => {
    const me = user?.id ? authorAt(user.id, new Date().toISOString()) : null
    if (!me?.characterId) {
      addToast('Roll buttons use your own character\'s sheet, and you aren\'t playing a character right now.', 'error')
      return
    }
    setBusy(true)
    try {
      const row = shortcut.system === 'dg' ? await getSheet(me.characterId) : await getCprSheet(me.characterId)
      const next = row ? requestFor(shortcut, me.characterId, row.data, roomId) : null
      if (!next) addToast(row ? `${me.name} has no ${shortcut.name} on their sheet yet.` : `${me.name} has no sheet yet.`, 'error')
      setRequest(next)
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not load your sheet.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void open()}
        disabled={busy}
        title={`Roll ${shortcut.name} with your character`}
        className={CHIP}
      >
        <DiceIcon />
        {children}
      </button>
      {request && <RollDialog request={request} isGM={false} onClose={() => setRequest(null)} />}
    </>
  )
}
