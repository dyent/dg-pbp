# Delta Green Sheet: How to Use It

*Phase 2a step 4c, built 2026-11-18. Design: `03-step4-characters-design.md`. Decisions: #23–#24
and #27 (quick HP / WP / SAN).
Access: `PERMISSIONS.md`.*

## Where to find it

The sheet appears only in campaigns whose game system is **Delta Green** (campaign **Settings → Game
System**; DECISIONS.md #53). In other campaigns there is no *My sheet* button and no *Sheet* tab.

- **Players:** **My sheet** in the campaign header (the page icon next to Whispers). It opens on
  the character you're posting as; with more than one PC, tabs switch between them. Retired PCs
  are read-only.
- **GM:** in the **Characters** panel, open a character and choose the **Sheet** tab (PCs) or the
  **Stats** tab (NPCs).

## Who sees and edits it

| | GM | The PC's player | Other players |
|---|---|---|---|
| PC sheet, PC active or reserve | Sees, edits | Sees, edits | No |
| PC sheet, PC retired | Sees, edits | Sees (read-only) | Sees (read-only) |
| NPC stat block | Sees, edits | No | No |

A PC turned into an NPC keeps its full sheet, which becomes GM-only. Only the GM can remove a sheet.
Archived campaigns are read-only.

## Creating and editing

- **Create Delta Green sheet** starts a sheet with every skill at its base value. **Add stats**
  starts a short NPC stat block (statistics, HP/WP/SAN, armour, skills, attacks, notes as free text);
  leave out whatever you don't need.
- **Edit sheet** → change anything → **Save** (or **Cancel**). While editing, the window can't be
  closed by accident.
- Typed skills (Art, Craft, Foreign Language, Military Science, Pilot, Science): choose the skill,
  type the specialisation (e.g. *Russian*) and **+ Add skill**. Each can be added several times.
- Tick the box beside a skill when it fails this session, for improvement rolls.
- **+ Bond** starts the new Bond at the current CHA score.

## Quick HP, WP and SAN

Without opening the editor, anyone who can edit the sheet (the GM, or the PC's player) can change
the **current** HP, WP and SAN (on NPC stat blocks too):

- **− / +** change the value by one. Clicks within a moment of each other are saved together, as
  one change. If the value is empty, they start from the maximum (HP, WP) or the starting SAN.
- **Click the number** to type a value; **Enter** or clicking elsewhere saves it, **Escape** cancels,
  and an empty box clears the value.
- Each change saves straight away and appears in the GM's change log. Only that one value is
  written, so it can't overwrite other changes to the sheet.

## Calculated values

Worked out by database functions (shown live while editing):

| Value | Rule |
|---|---|
| ×5 column | Statistic × 5 |
| Maximum HP | (STR + CON) ÷ 2, rounded up |
| Maximum WP | POW |
| Starting SAN | POW × 5 (**Start at** button) |
| Maximum SAN | 99 − Unnatural (a warning shows if current SAN is above it) |
| Breaking Point | Starts at SAN − POW; **Recalculate** sets it to current SAN − POW once it's reached |

Maximum HP and WP can be overridden (e.g. after permanent injury); the sheet then shows
"calculated: X" beside it. The sheet flags **reached** when SAN is at or below the Breaking Point.

## Change log

Every save adds one GM-only entry to the character's **History**: "Sheet edited (N changes)" with
**Show the changes** listing each value, e.g. *POW: 12 → 11*, *Bond 1 name: (empty) → Maya*. Up to 60
changes are listed per save.

## Rolling from the sheet

Whoever can edit the sheet (the GM, or the PC's player while the PC is in play) sees a small dice
button beside each statistic (rolls the ×5 value), each skill, SAN and Luck (50%). The button opens
a short window: choose a modifier (−40, −20, +20, +40), and the GM can tick **Secret roll**.
**Roll** posts the result in the room that is open in the chat, like any other roll, with
*Success*, *Failure*, *Critical success* (01 or matching digits that succeed) or *Fumble* (00 or
matching digits that fail).

- The database reads the number from the saved sheet and rolls; nobody can fake a result.
- A **failed skill roll ticks that skill's box** for the improvement roll.
- A **secret roll** is only visible to the GM and isn't added to the roll history.
- NPC stat blocks roll their statistics (×5), SAN and Luck; their skills are free text.

## Roll shortcuts in the chat

In a Delta Green campaign, writing **Roll** followed by a skill or statistic (DECISIONS.md #62), or
a skill or statistic followed by **roll** (the older wording, #56), turns it into a button. Whoever clicks it rolls with **their own** character: the one they
are posting as right now. Handy for the GM: "Everyone **roll Search**."

| Write | Rolls |
|---|---|
| `Roll Firearms`, `Firearms roll` | Firearms |
| `Roll Firearms +20`, `Stealth roll at -40%` | with that modifier already chosen (±20 or ±40) |
| `Foreign Language (Russian) roll` | a skill with a specialisation |
| `Roll DEX`, `roll dexterity`, `SAN roll`, `Roll Sanity`, `Roll Luck` | DEX ×5, current SAN, Luck 50%; statistics by short or full name (Strength, Constitution, Dexterity, Intelligence, Power, Charisma) |
| `Roll initiative`, `roll init` | into the room's initiative tracker (see `19-initiative.md`) |

Capitals don't matter. Text in `code` stays plain. Dice like `2d6` still work; upstream's d20
"DEX Check" buttons are switched off in Delta Green campaigns. If the clicker's character doesn't
have that skill, or they aren't playing a character, a message says so.

## Known limits

- If the GM and a player edit the same sheet at the same moment, the last save wins (each save is
  logged, so nothing is lost silently).
- The profile's standard *Motivations* field still exists for story notes; mechanical motivations
  belong on the sheet.

## Files

| Code | Purpose |
|---|---|
| `supabase/migrations/20261118072838_dg_character_sheets.sql` | Table, access rules, validation, calculations, change log |
| `src/features/dg/sheet/sheetModel.ts` | Sheet shape, skill list with base values, calculations (mirror), validation, change-log labels |
| `src/features/dg/sheet/sheetApi.ts`, `useSheet.ts` | Database calls and hook |
| `SheetView.tsx`, `SheetEditor.tsx` | Read-only sheet and editor (Agent sheet and NPC stat block) |
| `PoolAdjuster.tsx` | − / + and click-to-type for current HP, WP and SAN (`dg_set_pool`, migration `20261118100841_dg_sheet_quick_pools.sql`) |
| `CharacterSheet.tsx` | Loads one character's sheet: create, view, edit, remove |
| `MySheetButton.tsx` | Header button + pop-up (the only thing `ChannelView` renders) |

<!-- cspell:locale en-GB,en -->
