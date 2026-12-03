# Cyberpunk RED Sheet: How to Use It

*Game systems step 2, built 2026-11-30. Decisions: #53 (game systems), #54 (this sheet).
Access: `PERMISSIONS.md`.*

## Where to find it

The sheet appears only in campaigns whose game system is **Cyberpunk RED** (campaign **Settings →
Game System**). It sits in the same places as the Delta Green sheet:

- **Players:** **My sheet** in the campaign header.
- **GM:** in the **Characters** panel, open a character and choose the **Sheet** tab (PCs) or the
  **Stats** tab (NPCs).

Who can see and edit it is exactly as for the Delta Green sheet: the GM and the PC's player edit
it while the PC is in play; everyone can read it once the PC is out of play; NPC stat blocks are
GM-only; archived campaigns are read-only.

## Creating and editing

- **Create Cyberpunk RED sheet** lists every skill. The 13 basic skills start at level 2
  (including *Language (Streetslang)* and *Local Expert (Your Home)*); everything else at 0.
- **Add stats** on an NPC starts a short stat block: statistics, HP, armour, and free text for
  skills, weapons, cyberware and notes.
- **Edit sheet** → change anything → **Save** (or **Cancel**).
- **Skills** are grouped by category in tables with **LVL / STAT / BASE** columns, like the paper
  sheet. Type the LVL; STAT comes from the statistics and BASE (STAT +
  level), which is what you add to a d10. Skills marked **×2** cost double to improve.
- Skills with a specialisation (Language, Local Expert, Science, Martial Arts, Play Instrument):
  choose the skill, type the specialisation (e.g. *Spanish*) and **+ Add skill**.
- **Weapons** pick their skill from a list, so the sheet shows the weapon's base.
- **Cyberware** follows the paper sheet's sections. Body parts (Cyberaudio Suite, Right/Left
  Cybereye, Right/Left Cyberarm, Neural Link, Right/Left Cyberleg) have a **Fitted** box and the
  Humanity loss of the part itself, then **+ Option** rows. Internal, External, Fashionware and
  Borgware are lists (**+ Add**). Each row has a name, its **Data** and the Humanity loss actually
  taken; the view shows only the sections in use. Cyberware saved before the sections existed
  appears under *Internal Cyberware*: move it by adding it to the right section and removing the old
  row. In the editor, **Set to … − cyberware**
  sets Humanity to the maximum minus the total.

## Quick changes without the editor

The GM or the PC's player can change these straight from the sheet with **− / +** (or click the
number to type): **current HP**, **Luck points left**, **Humanity**, **head SP** and **body SP**
(for armour that's been hit), and **max reduced by**, for cyberware that lowers maximum Humanity
(also in the editor as *Maximum Humanity reduction*). Each change is saved at once, logged for the GM, and can't
overwrite other edits.

## Calculated values

Worked out by a database function (`cpr_derived`), also shown live while editing:

| Value | Rule |
|---|---|
| Maximum HP | 10 + 5 × (BODY + WILL) ÷ 2, rounded up (can be overridden) |
| Seriously Wounded | Below half of maximum HP, rounded up |
| Death Save | BODY |
| Maximum Humanity | EMP × 10, minus any reduction (see *Quick changes*) |
| Current EMP | Humanity ÷ 10, rounded down (never above the EMP statistic) |

The sheet shows a wound badge: *Unhurt*, *Lightly Wounded*, *Seriously Wounded* or *Mortally
Wounded* (0 HP or less).

## Change log

Every save adds one GM-only entry to the character's history, as for Delta Green sheets, with the
changed values named (e.g. *Handgun: 4 → 5*, *Body armour SP: 11 → 9*).

## Please check

The skill list (names, linked statistics, ×2 and basic skills) was written from the core rules.
If something doesn't match your book, tell Claude; it's one list in `cprModel.ts`.

## Rolling from the sheet

Whoever can edit the sheet (the GM, or the PC's player while the PC is in play) sees roll buttons:

- **Skills and statistics** (dice button beside each): d10 + STAT (+ skill level). Optional
  modifier (−20 to +20), optional **DV** (the roll succeeds when the total beats it) and **Luck**
  to spend (taken off *Luck points left*). A natural **10** adds another d10 (critical success); a
  natural **1** takes one away (critical failure).
- **Weapons**: **Attack** rolls the weapon's skill (same options); **Damage** rolls the weapon's
  dice (e.g. 3d6) and flags a **critical injury** on two or more 6s.
- **Death Save** (beside the Death Save value): d10 + the Death Save penalty must be **under BODY**;
  a 10 always fails. *Please check this rule against your book; it's one line to change.*

The result is posted in the room open in the chat. The GM can tick **Secret roll**: only the GM
sees it, and it isn't added to the roll history. NPC stat blocks roll statistics and Death Saves.

## Roll shortcuts in the chat

In a Cyberpunk RED campaign, writing **Roll** followed by a skill or statistic (DECISIONS.md #62),
or a skill or statistic followed by **check** (the older wording, #56), turns it into a button. Whoever clicks it rolls with **their own** character, the one
they are posting as right now, and can still change the options before rolling.

| Write | Rolls |
|---|---|
| `Roll Evasion`, `Handgun check` | that skill (STAT + level) |
| `Roll Handgun DV 15`, `DV 15 Handgun check` | with DV 15 already filled in |
| `Language (Spanish) check` | a skill with a specialisation |
| `Roll REF`, `roll reflexes`, `COOL check` | a statistic on its own, by short or full name (Intelligence, Reflex(es), Dexterity, Technique, Willpower, Movement, Empathy) |
| `Roll a Death Save`, `Death Save` | a Death Save |
| `Roll initiative`, `roll init` | into the room's initiative tracker (see `19-initiative.md`) |

Capitals don't matter. Text in `code` stays plain. Dice like `3d6` still work; upstream's d20
"DEX Check" buttons are replaced by these in Cyberpunk RED campaigns.

## Known limits

- Role Ability details (e.g. a Netrunner's programs) go in *Role notes* as free text.

## Files

| Code | Purpose |
|---|---|
| `supabase/migrations/20261130120000_cpr_character_sheets.sql` | Table, access rules, validation, calculations, quick changes, change log |
| `src/features/cpr/sheet/cprModel.ts` | Sheet shape, skill list, Roles, calculations (mirror), validation, change-log labels |
| `src/features/cpr/sheet/cprApi.ts`, `useCprSheet.ts` | Database calls and hook |
| `CprSheetView.tsx`, `CprSheetEditor.tsx` | Read-only sheet and editor (player sheet and NPC stat block) |
| `CprCharacterSheet.tsx` | Loads one character's sheet: create, view, edit, remove |
| `src/features/ext/systems/SystemSheet.tsx` | Picks the Delta Green or Cyberpunk RED sheet for the campaign |

<!-- cspell:locale en-GB,en -->
<!-- cspell:words Streetslang cyberware Cyberware cyberdeck Netrunner Cyberaudio Cybereye Cyberarm Cyberleg Fashionware Borgware -->
