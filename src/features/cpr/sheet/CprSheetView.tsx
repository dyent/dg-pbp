// cspell:words Lifepath lifepath Armorjack Cyberaudio cyberdeck Netrunner netrunner Streetslang specialisation specialisations autofire Autofire Moto Vexx
// cspell:words cyberware Cyberware eddies Eddies
import type { ReactNode } from 'react'
import { BADGE } from '../../ext/characters/ui'
import { PoolAdjuster } from '../../dg/sheet/PoolAdjuster'
import { RollButton } from '../../ext/rolls/RollDialog'
import type { CprRollTarget } from './rollApi'
import { Section } from '../../dg/sheet/SheetView'
import type { CprCalc, QuickKey } from './cprApi'
import {
  STAT_KEYS,
  STAT_LABELS,
  WOUND_LABELS,
  currentEmp,
  effectiveHpMax,
  groupedSkills,
  roleOf,
  skillBase,
  skillDef,
  skillLabel,
  statAbbr,
  totalHumanityLoss,
  woundState,
  type ArmorPiece,
  type CprNpc,
  type CprSheet,
  type WoundState,
} from './cprModel'

/** Opens the roll window for something on the sheet (when the viewer may roll). */
export type CprRollFn = (target: CprRollTarget) => void

/** Quick change of a current value from view mode. */
export type QuickChange = (key: QuickKey, value: number | null) => void

const dash = <span className="text-surface-400 dark:text-surface-500">—</span>
const show = (v: string | number | null) => (v === null || v === '' ? dash : v)

function TextBlock({ value }: { value: string }) {
  return value ? <p className="whitespace-pre-wrap break-words text-sm text-surface-900 dark:text-surface-100">{value}</p> : <p className="text-sm">{dash}</p>
}

function Pair({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-surface-600 dark:text-surface-400">{label}</dt>
      <dd className="text-sm text-surface-900 dark:text-surface-100">{value}</dd>
    </div>
  )
}

function Quick({ name, quickKey, value, startFrom, onQuick }: {
  name: string
  quickKey: QuickKey
  value: number | null
  startFrom: number | null
  onQuick?: QuickChange
}) {
  if (!onQuick) return <span className="text-base font-semibold">{show(value)}</span>
  return <PoolAdjuster name={name} value={value} startFrom={startFrom} onCommit={v => onQuick(quickKey, v)} />
}

const WOUND_STYLES: Record<WoundState, string> = {
  unhurt: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  lightly: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  seriously: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  mortally: 'bg-red-600 text-white dark:bg-red-700',
}

function StatsGrid({ stats, luck, emp, onQuick, onRoll }: {
  stats: Record<(typeof STAT_KEYS)[number], number | null>
  luck?: number | null
  emp?: number | null
  onQuick?: QuickChange
  onRoll?: CprRollFn
}) {
  return (
    <dl className="grid grid-cols-5 gap-2">
      {STAT_KEYS.map(k => (
        <div key={k} className="rounded border border-surface-200 px-1 py-1.5 text-center dark:border-surface-700" title={STAT_LABELS[k]}>
          <dt className="flex items-center justify-center gap-0.5 text-xs font-semibold text-surface-500 dark:text-surface-400">
            {statAbbr(k)}
            {onRoll && stats[k] !== null && <RollButton label={statAbbr(k)} className="!h-5 !w-5" onClick={() => onRoll({ kind: 'stat', stat: k, label: statAbbr(k) })} />}
          </dt>
          <dd className="text-lg font-bold text-surface-900 dark:text-surface-100">
            {k === 'emp' && emp !== undefined && emp !== null && stats.emp !== null && emp !== stats.emp ? (
              <span title="Current EMP after Humanity loss">
                {emp}
                <span className="text-xs font-normal text-surface-500">/{stats.emp}</span>
              </span>
            ) : (
              show(stats[k])
            )}
          </dd>
        </div>
      ))}
      {luck !== undefined && (
        <div className="col-span-5 flex items-center gap-2 text-sm text-surface-800 dark:text-surface-200">
          <span className="font-medium">Luck points left:</span>
          <Quick name="Luck" quickKey="luck" value={luck} startFrom={stats.luck} onQuick={onQuick} />
          <span>/ {show(stats.luck)}</span>
        </div>
      )}
    </dl>
  )
}

function HealthBlock({ sheet, calc, onQuick, onRoll }: { sheet: CprSheet | CprNpc; calc: CprCalc; onQuick?: QuickChange; onRoll?: CprRollFn }) {
  const max = effectiveHpMax(sheet, calc.hpMax)
  const state = woundState(sheet.hp.current, max)
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Pair
        label="Hit Points (HP)"
        value={
          <>
            <Quick name="HP" quickKey="hp" value={sheet.hp.current} startFrom={max} onQuick={onQuick} /> / {show(max)}
            {sheet.hp.maxOverride !== null && calc.hpMax !== null && sheet.hp.maxOverride !== calc.hpMax && (
              <span className="ml-1 text-xs text-surface-500">(calculated: {calc.hpMax})</span>
            )}
            {state && <span className={`${BADGE} ml-1 ${WOUND_STYLES[state]}`}>{WOUND_LABELS[state]}</span>}
          </>
        }
      />
      <Pair label="Seriously Wounded at" value={max === null ? dash : `below ${Math.ceil(max / 2)}`} />
      <Pair
        label="Death Save"
        value={
          <>
            {onRoll && calc.deathSave !== null && (
              <RollButton label="Death Save" className="mr-1 align-middle" onClick={() => onRoll({ kind: 'death_save', label: 'Death Save' })} />
            )}
            {show(calc.deathSave)}
          </>
        }
      />
      {sheet.format === 'cpr' && (
        <Pair
          label="Humanity"
          value={
            <>
              <Quick name="Humanity" quickKey="humanity" value={sheet.humanity.current} startFrom={calc.humanityMax} onQuick={onQuick} /> /{' '}
              {show(calc.humanityMax)}
            </>
          }
        />
      )}
    </dl>
  )
}

function ArmorLine({ label, piece, quickKey, onQuick }: { label: string; piece: ArmorPiece; quickKey: QuickKey; onQuick?: QuickChange }) {
  return (
    <Pair
      label={`${label}${piece.name ? `: ${piece.name}` : ''}`}
      value={
        <>
          SP <Quick name={`${label} SP`} quickKey={quickKey} value={piece.sp} startFrom={piece.spMax} onQuick={onQuick} /> / {show(piece.spMax)}
          {piece.sp !== null && piece.spMax !== null && piece.sp < piece.spMax && (
            <span className="ml-1 text-xs text-surface-500">(damaged)</span>
          )}
        </>
      }
    />
  )
}

function ArmorBlock({ armor, onQuick }: { armor: CprSheet['armor']; onQuick?: QuickChange }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-3">
        <ArmorLine label="Head" piece={armor.head} quickKey="head_sp" onQuick={onQuick} />
        <ArmorLine label="Body" piece={armor.body} quickKey="body_sp" onQuick={onQuick} />
      </dl>
      {armor.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-surface-700 dark:text-surface-300">{armor.notes}</p>}
    </>
  )
}

export function CprSheetView({ sheet, calc, onQuick, onRoll }: { sheet: CprSheet; calc: CprCalc; onQuick?: QuickChange; onRoll?: CprRollFn }) {
  const role = roleOf(sheet.role)
  const emp = currentEmp(sheet.stats.emp, sheet.humanity.current)
  const loss = totalHumanityLoss(sheet)
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="cpr-sheet">
      <Section title="Identity" className="lg:col-span-2">
        <dl className="grid gap-2 sm:grid-cols-4">
          <Pair label="Handle" value={show(sheet.handle)} />
          <Pair label="Role" value={role ? role.label : show(sheet.role)} />
          <Pair label={role ? `${role.ability} (Role Ability)` : 'Role Ability rank'} value={show(sheet.roleRank)} />
          <Pair label="Reputation" value={show(sheet.reputation)} />
        </dl>
        {sheet.roleNotes && <p className="mt-2 whitespace-pre-wrap text-sm text-surface-700 dark:text-surface-300">{sheet.roleNotes}</p>}
      </Section>

      <Section title="Statistics">
        <StatsGrid stats={sheet.stats} luck={sheet.luck.current} emp={emp} onQuick={onQuick} onRoll={onRoll} />
      </Section>

      <Section title="Health and Humanity">
        <HealthBlock sheet={sheet} calc={calc} onQuick={onQuick} onRoll={onRoll} />
      </Section>

      <Section title="Armour">
        <ArmorBlock armor={sheet.armor} onQuick={onQuick} />
      </Section>

      <Section title="Critical injuries and addictions">
        <dl className="space-y-2">
          <Pair label="Critical injuries" value={<TextBlock value={sheet.criticalInjuries} />} />
          <Pair label="Addictions" value={<TextBlock value={sheet.addictions} />} />
        </dl>
      </Section>

      <Section title="Skills" className="lg:col-span-2">
        <p className="mb-2 text-xs text-surface-500 dark:text-surface-400">Base = STAT + level, added to a d10 roll.</p>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {groupedSkills(sheet.skills).map(([group, skills]) => (
            <div key={group}>
              <h5 className="mb-1 text-xs font-semibold text-surface-600 dark:text-surface-300">{group}</h5>
              <ul className="space-y-0.5">
                {skills.map(([id, skill]) => {
                  const def = skillDef(skill.key)
                  const base = skillBase(sheet, skill)
                  const trained = (skill.level ?? 0) > 0
                  return (
                    <li
                      key={id}
                      className={`flex items-baseline justify-between gap-2 text-sm ${trained ? 'text-surface-900 dark:text-surface-100' : 'text-surface-400 dark:text-surface-500'}`}
                    >
                      <span className="flex min-w-0 items-center gap-0.5">
                        {onRoll && def && (
                          <RollButton label={skillLabel(skill)} onClick={() => onRoll({ kind: 'skill', key: id, stat: def.stat, label: skillLabel(skill) })} />
                        )}
                        <span className="min-w-0">
                        {skillLabel(skill)}
                        {def?.double && <span className="ml-1 text-xs" title="Costs double to improve">×2</span>}
                        <span className="ml-1 text-xs text-surface-500">({def ? statAbbr(def.stat) : '?'})</span>
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        <span className="text-xs text-surface-500">{skill.level ?? 0} → </span>
                        <span className="font-semibold">{base ?? '—'}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Weapons" className="lg:col-span-2">
        {sheet.weapons.length === 0 ? (
          <p className="text-sm">{dash}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-surface-500 dark:text-surface-400">
                  {[...(onRoll ? ['Roll'] : []), 'Weapon', 'Skill', 'Base', 'Damage', 'ROF', 'Magazine', 'Notes'].map(h => (
                    <th key={h} scope="col" className="pr-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.weapons.map((w, i) => {
                  const skillEntry = Object.entries(sheet.skills).find(([, s]) => s.key === w.skill)
                  const skill = skillEntry?.[1]
                  const def = skill ? skillDef(skill.key) : undefined
                  const base = skill ? skillBase(sheet, skill) : null
                  const name = w.name || `Weapon ${i + 1}`
                  return (
                    <tr key={i} className="border-t border-surface-100 text-surface-900 dark:border-surface-700 dark:text-surface-100">
                      {onRoll && (
                        <td className="whitespace-nowrap py-1 pr-2">
                          {skillEntry && def && (
                            <button type="button" className="mr-1 rounded border border-primary-300 px-1.5 text-xs text-primary-700 hover:bg-primary-50 dark:border-primary-700 dark:text-primary-300 dark:hover:bg-primary-900/40" onClick={() => onRoll({ kind: 'skill', key: skillEntry[0], stat: def.stat, label: `${name} (${def.label})` })}>
                              Attack
                            </button>
                          )}
                          {/\d+d\d+/i.test(w.damage) && (
                            <button type="button" className="rounded border border-primary-300 px-1.5 text-xs text-primary-700 hover:bg-primary-50 dark:border-primary-700 dark:text-primary-300 dark:hover:bg-primary-900/40" onClick={() => onRoll({ kind: 'damage', weapon: i, label: name })}>
                              Damage
                            </button>
                          )}
                        </td>
                      )}
                      <td className="py-1 pr-2">{show(w.name)}</td>
                      <td className="pr-2">{w.skill ? skillDef(w.skill)?.label ?? w.skill : dash}</td>
                      <td className="pr-2 font-semibold">{show(base)}</td>
                      <td className="pr-2">{show(w.damage)}</td>
                      <td className="pr-2">{show(w.rof)}</td>
                      <td className="pr-2">{show(w.magazine)}</td>
                      <td className="pr-2">{show(w.notes)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Cyberware" className="lg:col-span-2">
        {sheet.cyberware.length === 0 ? (
          <p className="text-sm">{dash}</p>
        ) : (
          <>
            <ul className="space-y-1 text-sm text-surface-900 dark:text-surface-100">
              {sheet.cyberware.map((c, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="min-w-0 break-words">
                    {c.name || dash}
                    {c.notes && <span className="text-surface-500"> ({c.notes})</span>}
                  </span>
                  <span className="shrink-0 text-xs text-surface-500">HL {show(c.humanityLoss)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-surface-500">Total Humanity loss listed: {loss}</p>
          </>
        )}
      </Section>

      <Section title="Eddies and Improvement Points">
        <dl className="grid grid-cols-2 gap-3">
          <Pair label="Eddies (eb)" value={show(sheet.eddies === null ? null : sheet.eddies.toLocaleString())} />
          <Pair label="Improvement Points (IP)" value={show(sheet.ip)} />
        </dl>
      </Section>

      <Section title="Housing and lifestyle">
        <TextBlock value={sheet.housing} />
      </Section>

      <Section title="Gear">
        <TextBlock value={sheet.gear} />
      </Section>

      <Section title="Fashion and style">
        <TextBlock value={sheet.fashion} />
      </Section>

      <Section title="Lifepath">
        <TextBlock value={sheet.lifepath} />
      </Section>

      <Section title="Notes">
        <TextBlock value={sheet.notes} />
      </Section>
    </div>
  )
}

export function CprNpcView({ block, calc, onQuick, onRoll }: { block: CprNpc; calc: CprCalc; onQuick?: QuickChange; onRoll?: CprRollFn }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="cpr-npc">
      <Section title="Statistics">
        <StatsGrid stats={block.stats} onRoll={onRoll} />
      </Section>
      <Section title="Health">
        <HealthBlock sheet={block} calc={calc} onQuick={onQuick} onRoll={onRoll} />
      </Section>
      <Section title="Armour">
        <ArmorBlock armor={block.armor} onQuick={onQuick} />
      </Section>
      <Section title="Skills">
        <TextBlock value={block.skills} />
      </Section>
      <Section title="Weapons">
        <TextBlock value={block.weapons} />
      </Section>
      <Section title="Cyberware">
        <TextBlock value={block.cyberware} />
      </Section>
      <Section title="Notes" className="lg:col-span-2">
        <TextBlock value={block.notes} />
      </Section>
    </div>
  )
}
