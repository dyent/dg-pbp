// cspell:words Cyberaudio Cybereye Cyberarm Cyberleg Fashionware fashionware Borgware borgware Lifepath lifepath Armorjack Cyberaudio cyberdeck Netrunner netrunner Streetslang specialisation specialisations autofire Autofire Moto Vexx
// cspell:words specialisation cyberware Cyberware eddies Eddies Streetslang
import { useId, useState, type ReactNode } from 'react'
import { BTN_ICON, BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from '../../ext/characters/ui'
import { Section } from '../../dg/sheet/SheetView'
import {
  LIMITS,
  ROLES,
  CYBER_SECTIONS,
  STAT_KEYS,
  STAT_LABELS,
  TYPED_SKILLS,
  WEAPON_SKILLS,
  currentEmp,
  cyberwareIn,
  groupedSkills,
  roleOf,
  sheetDerived,
  skillBase,
  skillDef,
  skillId,
  skillLabel,
  statAbbr,
  totalHumanityLoss,
  validateCpr,
  type ArmorPiece,
  type CprData,
  type CprNpc,
  type CprSheet,
  type CprWeapon,
} from './cprModel'

// ---------------------------------------------------------------------------
// Small inputs
// ---------------------------------------------------------------------------

function NumberInput({ value, onChange, label, max, className = 'w-16' }: {
  value: number | null
  onChange: (v: number | null) => void
  label: string
  max: number
  className?: string
}) {
  const digits = String(max).length
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={value ?? ''}
      onChange={e => {
        const raw = e.target.value.replace(/[,\s]/g, '')
        if (raw === '') return onChange(null)
        if (!new RegExp(`^\\d{1,${digits}}$`).test(raw)) return
        onChange(Math.min(Number(raw), max))
      }}
      // The shared input style is full width; number boxes take the width they're given.
      className={`${INPUT.replace('w-full', '')} ${className} text-right`}
    />
  )
}

function TextField({ label, value, onChange, multiline = false, rows = 3 }: {
  label: string
  value: string
  onChange: (v: string) => void
  multiline?: boolean
  rows?: number
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {multiline ? (
        <textarea id={id} rows={rows} value={value} maxLength={LIMITS.text} onChange={e => onChange(e.target.value)} className={`${INPUT} mt-1`} />
      ) : (
        <input id={id} value={value} maxLength={LIMITS.text} onChange={e => onChange(e.target.value)} className={`${INPUT} mt-1`} />
      )}
    </div>
  )
}

function NumberField({ label, value, onChange, max }: { label: string; value: number | null; onChange: (v: number | null) => void; max: number }) {
  return (
    <div>
      <p className={LABEL}>{label}</p>
      <NumberInput label={label} value={value} onChange={onChange} max={max} className="mt-1 w-28" />
    </div>
  )
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={`${BTN_ICON} hover:!text-red-600`} aria-label={label} onClick={onClick}>
      ✕
    </button>
  )
}

// ---------------------------------------------------------------------------
// Shared blocks
// ---------------------------------------------------------------------------

type Update<T> = (fn: (draft: T) => void) => void

function StatsEditor<T extends CprData>({ sheet, update }: { sheet: T; update: Update<T> }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {STAT_KEYS.map(k => (
        <div key={k} className="text-center">
          <p className="text-xs font-semibold text-surface-600 dark:text-surface-300" title={STAT_LABELS[k]}>
            {statAbbr(k)}
          </p>
          <NumberInput label={STAT_LABELS[k]} value={sheet.stats[k]} max={LIMITS.stat} className="mt-0.5 w-full" onChange={v => update(d => { d.stats[k] = v })} />
        </div>
      ))}
    </div>
  )
}

function HealthEditor<T extends CprData>({ sheet, update }: { sheet: T; update: Update<T> }) {
  const derived = sheetDerived(sheet)
  const max = sheet.hp.maxOverride ?? derived.hpMax
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <p className={LABEL}>HP</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <NumberInput label="Current HP" value={sheet.hp.current} max={LIMITS.hp} onChange={v => update(d => { d.hp.current = v })} />
          <span>/ {max ?? '—'}</span>
          {sheet.hp.current === null && max !== null && (
            <button type="button" className={BTN_SECONDARY} onClick={() => update(d => { d.hp.current = max })}>
              Start at {max}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-surface-600 dark:text-surface-400">
          <span>Maximum override</span>
          <NumberInput label="HP maximum override" value={sheet.hp.maxOverride} max={LIMITS.hp} className="w-14" onChange={v => update(d => { d.hp.maxOverride = v })} />
          <span>calculated: {derived.hpMax ?? '—'}</span>
        </div>
        <p className="text-xs text-surface-500">10 + 5 × (BODY + WILL) ÷ 2, rounded up. Death Save: {derived.deathSave ?? '—'}.</p>
      </div>
      {sheet.format === 'cpr' && (
        <HumanityEditor sheet={sheet} update={update as unknown as Update<CprSheet>} max={derived.humanityMax} />
      )}
    </div>
  )
}

function HumanityEditor({ sheet, update, max }: { sheet: CprSheet; update: Update<CprSheet>; max: number | null }) {
  const loss = totalHumanityLoss(sheet)
  const emp = currentEmp(sheet.stats.emp, sheet.humanity.current)
  return (
    <div className="space-y-1">
      <p className={LABEL}>Humanity</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <NumberInput label="Current Humanity" value={sheet.humanity.current} max={LIMITS.humanity} onChange={v => update(d => { d.humanity.current = v })} />
        <span>/ {max ?? '—'}</span>
        {sheet.humanity.current === null && max !== null && (
          <button type="button" className={BTN_SECONDARY} onClick={() => update(d => { d.humanity.current = max })}>
            Start at {max}
          </button>
        )}
        {max !== null && loss > 0 && (
          <button type="button" className={BTN_SECONDARY} onClick={() => update(d => { d.humanity.current = Math.max(max - loss, 0) })}>
            Set to {max} − cyberware ({Math.max(max - loss, 0)})
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <NumberInput
          label="Maximum Humanity reduction"
          value={sheet.humanity.maxReduction}
          max={LIMITS.humanity}
          onChange={v => update(d => { d.humanity.maxReduction = v })}
        />
        <span className="text-xs text-surface-500">Maximum Humanity reduction (some cyberware lowers the maximum)</span>
      </div>
      <p className="text-xs text-surface-500">Maximum: EMP × 10, minus any reduction. Current EMP: {emp ?? '—'} (Humanity ÷ 10, rounded down).</p>
    </div>
  )
}

function ArmorEditor<T extends CprData>({ sheet, update }: { sheet: T; update: Update<T> }) {
  const piece = (part: 'head' | 'body', label: string) => {
    const a: ArmorPiece = sheet.armor[part]
    return (
      <div className="space-y-1">
        <p className={LABEL}>{label}</p>
        <input
          aria-label={`${label} armour`}
          placeholder="e.g. Light Armorjack"
          value={a.name}
          maxLength={200}
          onChange={e => update(d => { d.armor[part].name = e.target.value })}
          className={INPUT}
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>SP</span>
          <NumberInput label={`${label} SP`} value={a.sp} max={LIMITS.sp} className="w-14" onChange={v => update(d => { d.armor[part].sp = v })} />
          <span>/</span>
          <NumberInput label={`${label} SP undamaged`} value={a.spMax} max={LIMITS.sp} className="w-14" onChange={v => update(d => { d.armor[part].spMax = v })} />
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {piece('head', 'Head')}
        {piece('body', 'Body')}
      </div>
      <TextField label="Armour notes (penalties, shield)" value={sheet.armor.notes} onChange={v => update(d => { d.armor.notes = v })} />
    </div>
  )
}

function EditorFrame({ children, error, saving, onCancel }: { children: ReactNode; error: string | null; saving: boolean; onCancel: () => void }) {
  return (
    <>
      {children}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-surface-100 bg-white py-3 dark:border-surface-700 dark:bg-surface-800">
        <button type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className={BTN_PRIMARY} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </>
  )
}

function useDraft<T extends CprData>(initial: T) {
  const [draft, setDraft] = useState<T>(() => structuredClone(initial))
  const update: Update<T> = fn =>
    setDraft(current => {
      const next = structuredClone(current)
      fn(next)
      return next
    })
  return [draft, update] as const
}

interface EditorProps<T> {
  sheet: T
  saving: boolean
  onCancel: () => void
  onSave: (sheet: T) => void
}

// ---------------------------------------------------------------------------
// Player sheet editor
// ---------------------------------------------------------------------------

const EMPTY_WEAPON: CprWeapon = { name: '', skill: '', damage: '', rof: '', magazine: '', notes: '' }

export function CprSheetEditor({ sheet, saving, onCancel, onSave }: EditorProps<CprSheet>) {
  const [draft, update] = useDraft(sheet)
  const [error, setError] = useState<string | null>(null)
  const [typedKey, setTypedKey] = useState(TYPED_SKILLS[0].key)
  const [typedName, setTypedName] = useState('')
  const role = roleOf(draft.role)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const problem = validateCpr(draft)
    setError(problem)
    if (!problem) onSave(draft)
  }

  const addTypedSkill = () => {
    const type = typedName.trim()
    if (!type) return setError('Type a specialisation first, e.g. Spanish.')
    const id = skillId(typedKey, type)
    if (draft.skills[id]) return setError(`${skillLabel({ key: typedKey, type })} is already on the sheet.`)
    setError(null)
    update(d => { d.skills[id] = { key: typedKey, type, level: 0 } })
    setTypedName('')
  }

  return (
    <form onSubmit={submit} aria-label="Edit sheet" className="space-y-3">
      <EditorFrame error={error} saving={saving} onCancel={onCancel}>
        <div className="grid gap-3 lg:grid-cols-2">
          <Section title="Identity" className="lg:col-span-2">
            <div className="grid gap-2 sm:grid-cols-4">
              <TextField label="Handle" value={draft.handle} onChange={v => update(d => { d.handle = v })} />
              <div>
                <label className={LABEL} htmlFor="cpr-role">
                  Role
                </label>
                <select id="cpr-role" value={draft.role} onChange={e => update(d => { d.role = e.target.value })} className={`${INPUT} mt-1`}>
                  <option value="">—</option>
                  {ROLES.map(r => (
                    <option key={r.key} value={r.key}>{r.label}</option>
                  ))}
                </select>
              </div>
              <NumberField
                label={role ? `${role.ability} rank` : 'Role Ability rank'}
                value={draft.roleRank}
                max={LIMITS.rank}
                onChange={v => update(d => { d.roleRank = v })}
              />
              <NumberField label="Reputation" value={draft.reputation} max={LIMITS.number} onChange={v => update(d => { d.reputation = v })} />
            </div>
            <div className="mt-2">
              <TextField label="Role notes (e.g. Netrunner's cyberdeck and programs)" value={draft.roleNotes} onChange={v => update(d => { d.roleNotes = v })} multiline rows={2} />
            </div>
          </Section>

          <Section title="Statistics">
            <StatsEditor sheet={draft} update={update} />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className={LABEL}>Luck points left</span>
              <NumberInput label="Luck points left" value={draft.luck.current} max={LIMITS.stat} className="w-14" onChange={v => update(d => { d.luck.current = v })} />
              <span>/ {draft.stats.luck ?? '—'}</span>
            </div>
          </Section>

          <Section title="Health and Humanity">
            <HealthEditor sheet={draft} update={update} />
          </Section>

          <Section title="Armour">
            <ArmorEditor sheet={draft} update={update} />
          </Section>

          <Section title="Critical injuries and addictions">
            <div className="space-y-2">
              <TextField label="Critical injuries" value={draft.criticalInjuries} onChange={v => update(d => { d.criticalInjuries = v })} multiline rows={2} />
              <TextField label="Addictions" value={draft.addictions} onChange={v => update(d => { d.addictions = v })} multiline rows={2} />
            </div>
          </Section>

          <Section title="Skills" className="lg:col-span-2">
            <p className="mb-2 text-xs text-surface-500">Type each LVL (usually 0–10). STAT comes from the statistics above; BASE = LVL + STAT updates as you go.</p>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {groupedSkills(draft.skills).map(([group, skills]) => (
                <table key={group} className="w-full self-start text-sm">
                  <thead>
                    <tr className="bg-surface-800 text-xs font-semibold uppercase tracking-wide text-white dark:bg-surface-950">
                      <th scope="col" className="rounded-l px-1.5 py-1 text-left">{group}</th>
                      <th scope="col" className="w-12 py-1 text-center">LVL</th>
                      <th scope="col" className="w-9 py-1 text-center">STAT</th>
                      <th scope="col" className="w-10 rounded-r py-1 text-center">BASE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {skills.map(([id, skill]) => {
                      const def = skillDef(skill.key)
                      const stat = def ? draft.stats[def.stat] : null
                      return (
                        <tr key={id} className="border-b border-surface-100 dark:border-surface-700">
                          <th scope="row" className="py-0.5 pr-1 text-left font-normal text-surface-800 dark:text-surface-200">
                            <span className="flex items-center gap-1">
                              <span className="min-w-0 flex-1" title={skillLabel(skill)}>
                                {skillLabel(skill)}
                                {def?.double && <span className="ml-1 text-xs">(×2)</span>}
                                <span className="ml-1 text-xs font-semibold text-surface-500">({def ? statAbbr(def.stat) : '?'})</span>
                              </span>
                              {def?.typed && <RemoveButton label={`Remove ${skillLabel(skill)}`} onClick={() => update(d => { delete d.skills[id] })} />}
                            </span>
                          </th>
                          <td className="py-0.5 text-center">
                            <NumberInput label={skillLabel(skill)} value={skill.level} max={LIMITS.level} className="w-11 px-1" onChange={v => update(d => { d.skills[id].level = v })} />
                          </td>
                          <td className="text-center tabular-nums text-surface-600 dark:text-surface-300">{stat ?? '—'}</td>
                          <td className="text-center font-semibold tabular-nums text-surface-800 dark:text-surface-100" aria-label={`${skillLabel(skill)} base`}>
                            {skillBase(draft, skill) ?? '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select value={typedKey} onChange={e => setTypedKey(e.target.value)} aria-label="Skill with a specialisation" className={`${INPUT} w-auto`}>
                {TYPED_SKILLS.map(s => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
              <input
                value={typedName}
                onChange={e => setTypedName(e.target.value)}
                maxLength={40}
                placeholder="e.g. Spanish"
                aria-label="Specialisation"
                className={`${INPUT} w-40`}
              />
              <button type="button" className={BTN_SECONDARY} onClick={addTypedSkill}>
                + Add skill
              </button>
            </div>
          </Section>

          <Section title="Weapons" className="lg:col-span-2">
            <ul className="space-y-3">
              {draft.weapons.map((w, i) => (
                <li key={i} className="rounded border border-surface-200 p-2 dark:border-surface-700">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input aria-label={`Weapon ${i + 1} name`} placeholder="Weapon" value={w.name} maxLength={100} onChange={e => update(d => { d.weapons[i].name = e.target.value })} className={INPUT} />
                    <select aria-label={`Weapon ${i + 1} skill`} value={w.skill} onChange={e => update(d => { d.weapons[i].skill = e.target.value })} className={INPUT}>
                      <option value="">Skill…</option>
                      {WEAPON_SKILLS.map(s => (
                        <option key={s.key} value={s.key}>{s.label}</option>
                      ))}
                    </select>
                    <input aria-label={`Weapon ${i + 1} damage`} placeholder="Damage, e.g. 3d6" value={w.damage} maxLength={40} onChange={e => update(d => { d.weapons[i].damage = e.target.value })} className={INPUT} />
                    <input aria-label={`Weapon ${i + 1} ROF`} placeholder="ROF" value={w.rof} maxLength={20} onChange={e => update(d => { d.weapons[i].rof = e.target.value })} className={INPUT} />
                    <input aria-label={`Weapon ${i + 1} magazine`} placeholder="Magazine" value={w.magazine} maxLength={40} onChange={e => update(d => { d.weapons[i].magazine = e.target.value })} className={INPUT} />
                    <input aria-label={`Weapon ${i + 1} notes`} placeholder="Notes (quality, ammo type…)" value={w.notes} maxLength={200} onChange={e => update(d => { d.weapons[i].notes = e.target.value })} className={INPUT} />
                  </div>
                  <div className="mt-1 text-right">
                    <RemoveButton label={`Remove weapon ${w.name || i + 1}`} onClick={() => update(d => { d.weapons.splice(i, 1) })} />
                  </div>
                </li>
              ))}
            </ul>
            <button type="button" className={`${BTN_SECONDARY} mt-2`} disabled={draft.weapons.length >= LIMITS.list} onClick={() => update(d => { d.weapons.push({ ...EMPTY_WEAPON }) })}>
              + Weapon
            </button>
          </Section>

          <Section title="Cyberware" className="lg:col-span-2">
            <p className="mb-2 text-xs text-surface-500">
              Tick a body part (e.g. a Cybereye) once it's fitted, then add its options. Humanity loss (HL) is the amount actually rolled or taken.
              Total: {totalHumanityLoss(draft)}.
            </p>
            <div className="grid gap-3 xl:grid-cols-2">
              {CYBER_SECTIONS.map(sec => {
                const foundation = draft.foundations[sec.key]
                const items = cyberwareIn(draft, sec.key)
                return (
                  <fieldset key={sec.key} className="rounded border-2 border-red-600 p-2 dark:border-red-500">
                    <legend className="px-1 text-sm font-semibold text-surface-900 dark:text-surface-100">{sec.label}</legend>
                    {sec.foundation && (
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                        <label className="flex items-center gap-1.5 text-surface-700 dark:text-surface-300">
                          <input
                            type="checkbox"
                            checked={!!foundation?.fitted}
                            onChange={e => update(d => { d.foundations[sec.key] = { fitted: e.target.checked, humanityLoss: d.foundations[sec.key]?.humanityLoss ?? null } })}
                          />
                          Fitted
                        </label>
                        {foundation?.fitted && (
                          <>
                            <span className="text-xs text-surface-600 dark:text-surface-400">HL</span>
                            <NumberInput
                              label={`${sec.label} Humanity loss`}
                              value={foundation.humanityLoss}
                              max={LIMITS.humanity}
                              className="w-14"
                              onChange={v => update(d => { d.foundations[sec.key] = { fitted: true, humanityLoss: v } })}
                            />
                          </>
                        )}
                      </div>
                    )}
                    <ul className="space-y-1.5">
                      {items.map(({ c, index }) => (
                        <li key={index} className="flex flex-wrap items-center gap-1.5">
                          <input aria-label={`${sec.label} ${c.name || 'item'} name`} placeholder={sec.foundation ? 'Option' : 'Cyberware'} value={c.name} maxLength={100} onChange={e => update(d => { d.cyberware[index].name = e.target.value })} className={`${INPUT} min-w-[8rem] flex-[2]`} />
                          <input aria-label={`${sec.label} ${c.name || 'item'} data`} placeholder="Data" value={c.notes} maxLength={200} onChange={e => update(d => { d.cyberware[index].notes = e.target.value })} className={`${INPUT} min-w-0 flex-1`} />
                          <span className="text-xs text-surface-600 dark:text-surface-400">HL</span>
                          <NumberInput label={`${sec.label} ${c.name || 'item'} Humanity loss`} value={c.humanityLoss} max={LIMITS.humanity} className="w-12 px-1" onChange={v => update(d => { d.cyberware[index].humanityLoss = v })} />
                          <RemoveButton label={`Remove ${c.name || 'item'} from ${sec.label}`} onClick={() => update(d => { d.cyberware.splice(index, 1) })} />
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className={`${BTN_SECONDARY} mt-2`}
                      aria-label={`Add to ${sec.label}`}
                      disabled={draft.cyberware.length >= LIMITS.cyberware}
                      onClick={() => update(d => { d.cyberware.push({ section: sec.key, name: '', notes: '', humanityLoss: null }) })}
                    >
                      {sec.foundation ? '+ Option' : '+ Add'}
                    </button>
                  </fieldset>
                )
              })}
            </div>
          </Section>

          <Section title="Eddies and Improvement Points">
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="Eddies (eb)" value={draft.eddies} max={LIMITS.number} onChange={v => update(d => { d.eddies = v })} />
              <NumberField label="Improvement Points (IP)" value={draft.ip} max={LIMITS.number} onChange={v => update(d => { d.ip = v })} />
            </div>
          </Section>

          <Section title="Housing and lifestyle">
            <TextField label="Housing and lifestyle" value={draft.housing} onChange={v => update(d => { d.housing = v })} multiline rows={2} />
          </Section>

          <Section title="Gear">
            <TextField label="Gear" value={draft.gear} onChange={v => update(d => { d.gear = v })} multiline rows={4} />
          </Section>

          <Section title="Fashion and style">
            <TextField label="Fashion and style" value={draft.fashion} onChange={v => update(d => { d.fashion = v })} multiline rows={2} />
          </Section>

          <Section title="Lifepath">
            <TextField label="Lifepath" value={draft.lifepath} onChange={v => update(d => { d.lifepath = v })} multiline rows={6} />
          </Section>

          <Section title="Notes">
            <TextField label="Notes" value={draft.notes} onChange={v => update(d => { d.notes = v })} multiline rows={6} />
          </Section>
        </div>
      </EditorFrame>
    </form>
  )
}

// ---------------------------------------------------------------------------
// NPC stat block editor
// ---------------------------------------------------------------------------

export function CprNpcEditor({ sheet, saving, onCancel, onSave }: EditorProps<CprNpc>) {
  const [draft, update] = useDraft(sheet)
  const [error, setError] = useState<string | null>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const problem = validateCpr(draft)
    setError(problem)
    if (!problem) onSave(draft)
  }

  return (
    <form onSubmit={submit} aria-label="Edit stat block" className="space-y-3">
      <EditorFrame error={error} saving={saving} onCancel={onCancel}>
        <p className="text-xs text-surface-600 dark:text-surface-400">Fill in only what you need; blank statistics are skipped.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          <Section title="Statistics">
            <StatsEditor sheet={draft} update={update} />
          </Section>
          <Section title="Health">
            <HealthEditor sheet={draft} update={update} />
          </Section>
          <Section title="Armour">
            <ArmorEditor sheet={draft} update={update} />
          </Section>
          <Section title="Skills">
            <TextField label="Skills" value={draft.skills} onChange={v => update(d => { d.skills = v })} multiline />
            <p className="mt-1 text-xs text-surface-500">E.g. Handgun 12, Evasion 10, Perception 8 (base values).</p>
          </Section>
          <Section title="Weapons">
            <TextField label="Weapons" value={draft.weapons} onChange={v => update(d => { d.weapons = v })} multiline />
          </Section>
          <Section title="Cyberware">
            <TextField label="Cyberware" value={draft.cyberware} onChange={v => update(d => { d.cyberware = v })} multiline />
          </Section>
          <Section title="Notes" className="lg:col-span-2">
            <TextField label="Notes" value={draft.notes} onChange={v => update(d => { d.notes = v })} multiline />
          </Section>
        </div>
      </EditorFrame>
    </form>
  )
}
