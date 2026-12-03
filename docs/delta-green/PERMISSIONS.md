# Who Can See and Do What: Characters

Enforced by the database (row-level security and functions), so it holds no matter which screen
or tool is used. Every row below is covered by pgTAP tests
(`supabase/tests/*_ext_characters.sql`, `*_ext_character_roles.sql`,
`*_ext_posting_identities.sql`, `*_dg_character_sheets.sql`, `*_ext_character_reserve.sql`,
`*_dg_sheet_quick_pools.sql`, `*_cpr_character_sheets.sql`, `*_ext_npc_roster_merge.sql`). Current as of the step 5a follow-ups
(2026-11-19). Every "Speak as NPC" name is an NPC character (GM only until revealed).

"In play" covers **active** and **reserve** PCs (reserve = in play with a status other than
Active); "out of play" is shown in the app as **retired**.

**Viewers:** **GM** (the campaign's GM) · **Owner** (the player who owns this PC) · **Former owner**
(owned it before it left play) · **Other player** (any other campaign member) · **Outsider** (not in
the campaign, or blocked).

## Seeing characters

| What | GM | Owner | Other player | Outsider |
|---|---|---|---|---|
| Character exists in the list | All | Own PCs + revealed characters | Revealed characters | No |
| Name, portrait, role (in play / out of play / NPC) | Yes | Yes | If revealed | No |
| Status | Yes | Always, for own PCs | If revealed **and** "players see status" is on | No |
| Aliases, NPC tags, NPC stat blocks | Yes | No | No | No |
| PC's Delta Green or Cyberpunk RED sheet | Yes | Yes | Only when the PC is **out of play** (and revealed) | No |

## Seeing profile fields and history entries

| Field / entry visibility | GM | Owner (PC in play) | Former owner (PC out of play) | Other player | Outsider |
|---|---|---|---|---|---|
| **Everyone** | Yes | Yes | Yes | If character revealed | No |
| **Owner** | Yes | Yes | Yes | Only when the PC is **out of play** and the field is **not Private** | No |
| **Owner + Private** | Yes | Yes | Yes | No | No |
| **GM only** | Yes | No | No | No | No |

NPCs have no Owner level: when a PC becomes an NPC, its Owner fields become GM-only and the former
owner loses access to them. A PC with no owner (not yet given to a player) counts as hidden until
revealed (fixed 2026-11-23, `*_ext_fix_unowned_pc_visibility.sql`).

## Changing things

| Action | GM | Owner (PC in play) | Former owner | Other player |
|---|---|---|---|---|
| Create / delete characters | Yes (delete only if it never posted) | No | No | No |
| Role and player (active / reserve / retired / NPC); 1 active and up to 3 reserve PCs per player | Yes (`ext_set_role`) | No | No | No |
| Status: Active, Backup, Temporarily unavailable, Incapacitated (making one Active moves the player's other active PC to Backup) | Yes | Yes (`ext_set_my_status`, own PC in play, only from one of these) | No | No |
| Status: Missing, Insane, Retired, Deceased; reveal, status visibility, aliases, tags | Yes | No | No | No |
| Name and portrait | Yes | Yes (`ext_update_my_character`) | No | No |
| Edit Everyone / Owner fields, toggle Private | Yes | Yes | No | No |
| Add custom fields and headings | Yes (any visibility) | Yes (Everyone / Owner only) | No | No |
| Delete fields | Yes | Own custom fields only (not standard fields) | No | No |
| GM-only fields | Yes | No (can't see, add, or move fields into GM-only) | No | No |
| Which PC a player posts as | Follows the active PC | Their one active PC, or their own name when none is active | No | No |
| Tick boxes on the sheet (failed skills, SAN-loss incidents, first aid) from the view | Yes | Yes (PC in play) | No | No |
| Add history notes | Yes | No | No | No |
| Create a PC for themselves (`ext_create_my_character`: theirs, in play, hidden until revealed) | Yes (any PC, any NPC) | Yes (own PCs, any time) | No | No |
| Create / edit a PC's sheet; quick HP / WP / SAN (`dg_set_pool`) or HP / Luck / Humanity / armour SP (`cpr_set_value`) | Yes | Yes (PC in play) | No | No |
| NPC stat block; remove any sheet | Yes | No | No | No |
| Import a PC sheet from a filled-in official PDF (read in the browser, opens in the editor; saved like an edit) | Yes; a scan or photos read by AI only as the server admin (see AI) | Yes (fillable PDF only) | No | No |
| Export a sheet as the official PDF (filled in the browser) | Yes | Yes | If they can still see the sheet | Only sheets they can see |
| Blank official sheets (`ext-sheet-templates` storage): download / upload or replace | Download; upload only as server admin | Download | Download | Download (signed-out visitors: nothing) |
| Clocks: see | All | Shared (*Everyone*) clocks | Shared clocks | No |
| Clocks: add, tick, edit, remove, post in chat | Yes | No | No | No |
| Initiative: see a room's tracker | Yes | If they can see the room | If they can see the room | If they can see the room |
| Initiative: roll into a room's tracker (`ext_roll_initiative`) | Yes (any character, or a bare name) | Yes (own PC in play) | No | No |
| Initiative: start, end, add with a set number, edit, re-order, remove, next turn, set the dice | Yes | No | No | No |
| Roll from a sheet (`dg_roll`, `cpr_roll`), posted in a room they can see | Yes (any sheet; may roll secretly) | Yes (own PC in play; never secretly) | No | No |

Every field addition, edit (old and new text), removal and visibility change is logged as a GM-only
history entry, and so is every sheet save (the list of changed values). A PC that becomes an NPC
keeps its sheet, which becomes GM-only. Archived campaigns are read-only for everyone.

## Character notes and activity

Tests: `supabase/tests/*_ext_character_activity.sql`. How to use: `09-activity-log.md`.

| What | GM | Writer | Other player | Outsider |
|---|---|---|---|---|
| Read a **GM only** note (GM's) | Yes | (the GM) | No | No |
| Read a **Me and the GM** note (player's) | Yes | Yes | No | No |
| Read an **Everyone** note | Yes | Yes | If they can see the character | No |
| Add a note | Any character | Players: characters they can see | Same | No |
| Edit a note | Own notes only | Yes | No | No |
| Delete a note | Any note | Yes | No | No |
| Posts and mentions in the Activity tab | Everything in the campaign, aliases included | Only posts they can read in the chat; the name only | Same | Nothing |

Notes belong to the player who wrote them, even after their PC retires (DECISIONS.md #35). A note that tags another
NPC or record also shows in that one's Activity, to exactly the people who can read the note itself
(`*_ext_tagged_notes.sql`, DECISIONS.md #45).

## NPC tags in posts

Tests: `supabase/tests/*_ext_npc_tags.sql`, `*_ext_npc_alias_tags.sql`. How to use: `10-npc-tags.md`.

| What | GM | Player | Outsider |
|---|---|---|---|
| Tag an NPC when writing | Any NPC | NPCs they can see (revealed) | No |
| Tag by alias | Yes (aliases are GM only) | No | No |
| Which NPC an alias tag points to (`ext_npc_alias_tags`) | Yes | No: they see the alias as written, nothing else | No |
| Name and portrait of an NPC tagged in a post | Yes | Yes, even for a hidden NPC (only the name and portrait, and only for NPC ids asked for, which they learn from posts) | No |
| Open the profile from a tag | Yes, alias tags included | Only NPCs they can see, never from an alias tag | No |
| Alias tags in the Activity tab | Yes (mentions) | No | No |

Posts themselves keep upstream's rules: a tag only shows where the post is already readable.
Archived campaigns are read-only.

## Campaign files

Tests: `supabase/tests/*_ext_campaign_files.sql`. How to use: `06-campaign-files.md`.

| What | GM | Player the file is shared with | Other player | Outsider |
|---|---|---|---|---|
| See and open a **GM only** file | Yes | No | No | No |
| See and open an **All players** file | Yes | Yes | Yes | No |
| See and open a **Chosen players** file | Yes | Yes | No | No |
| Earlier versions | Yes | Same as the file | Same as the file | No |
| Who a file is shared with; file history | Yes | No | No | No |
| Add, replace, edit, share, delete | Yes (not in archived campaigns) | No | No | No |

## Campaign records (Case file)

Tests: `supabase/tests/*_ext_campaign_records.sql`. How to use: `12-case-file.md`.

| What | GM | Player the record is shown to | Other player | Outsider |
|---|---|---|---|---|
| See a **GM only** record (the default for new records) | Yes | No | No | No |
| See an **All players** record | Yes | Yes | Yes | No |
| See a **Chosen players** record | Yes | Yes | No | No |
| Read *Everyone* fields | Yes | Yes | Only of *All players* records | No |
| Read *GM only* fields (GM notes always) | Yes | No | No | No |
| Who a record is shown to; tags; history | Yes | No | No | No |
| Create, edit, share, tag, delete | Yes (not in archived campaigns) | No | No | No |
| Aliases and alias tags | Yes | No | No | No |
| Tag the record in a post (`@Name`) | Yes (also by alias) | Yes | Only if shown to everyone | No |
| See a record tag in a post as a chip that opens it | Yes | Yes | Plain text unless shown to everyone | No |
| See a record alias tag | As a chip (*Alias of …*) | Plain text | Plain text | No |
| Activity: posts that tag or mention it | All | Posts they can read (tags and name only) | Same, if shown to everyone | No |
| Read notes | All | Their own, and *Everyone* notes | *Everyone* notes, if shown to everyone | No |
| Add notes; edit own; delete own | Yes (GM only / Everyone; may delete any) | Yes (Me and the GM / Everyone) | If shown to everyone | No |
| Clue status | Sees and changes | Sees | Sees, if shown to everyone | No |
| Clue *found by / at / when* | Sees and changes | Sees (a PC or location name only if they can see it) | Same, if shown to everyone | No |
| Clue GM checklist (`ext_clue_points`) | Yes | No | No | No |
| Files attached to a record (`ext_record_files`) | All; attach and remove (not in archived campaigns) | Those they may open, on a record shown to them | Same, on a record shown to everyone | No |

Clue tests: `supabase/tests/*_ext_clue_extras.sql`.

## Links between records and characters

Tests: `supabase/tests/*_ext_links.sql`, `*_ext_link_history.sql`. How to use: `12-case-file.md` (*Links*).

| What | GM | Player who can see both ends | Player who can't see one end | Outsider |
|---|---|---|---|---|
| See a **GM only** link (the default) | Yes | No | No | No |
| See a **Shown** link (and the other end's name) | Yes | Yes | No | No |
| Add, relabel, show / hide, reverse, remove links | Yes (not in archived campaigns) | No | No | No |
| Link changes in the history of both ends | Yes | No | No | No |

Players never read the links table itself; `ext_links_for` gives them only what the rules allow.

## Sources (adventure PDFs)

Tests: `supabase/tests/*_ext_sources.sql`. How to use: `12-case-file.md` (*Sources*).

| What | GM | Player | Outsider |
|---|---|---|---|
| See the list of sources (titles included) | Yes | No | No |
| Open a source PDF | Yes (also in archived campaigns) | No | No |
| Add, rename, delete | Yes (not in archived campaigns) | No | No |

There is no way to share a source: they live in their own storage, apart from campaign files.

## AI (adventure import and later features)

Tests: `supabase/tests/*_ext_ai_usage.sql`, `*_ext_import_runs.sql`, `*_ext_import_review.sql`, `*_ext_sheet_reads.sql`, `*_ext_ai_npc_stats.sql`. How to set up: `14-ai-setup.md`.

| What | Server admin who GMs the campaign | Other GM | Player | Outsider |
|---|---|---|---|---|
| Use AI (test the connection, import pages, read a scanned or photographed PC sheet, make an NPC stat block from book statistics) | Yes, until the monthly cap is reached | No | No | No |
| See AI sheet reads (`ext_sheet_reads`: what Claude read from a scan, before the GM saves it) | Yes | Yes, in campaigns they GM (no new reads) | No (not even of their own PC) | No |
| See import runs and their suggestions | Yes | Yes, in campaigns they GM (no new imports) | No | No |
| Remove an import run | Yes | Yes, in campaigns they GM | No | No |
| Approve, edit, merge or reject suggestions (adds hidden NPCs, GM-only records, links and handout files) | Yes (not in archived campaigns) | Yes, in campaigns they GM | No | No |
| See this month's spending and the cap | Yes | No (told only that AI is not available) | No | No |
| Change the monthly cap | Yes | No | No | No |
| Read the usage log (`ext_ai_usage`) | Yes | No | No | No |
| Write the usage log | Only the server function (service role) | No | No | No |

The Anthropic API key is a server secret: nobody can read it from the app or the database.

## In-game calendar

Tests: `supabase/tests/*_ext_in_game_calendar.sql`. How to use: `08-in-game-calendar.md`.

| What | GM | Player | Outsider |
|---|---|---|---|
| See the campaign date and its changes | Yes | Yes | No |
| See a room's own date and its changes | Yes | If they can see the room (private rooms: invited players only) | No |
| Set, move, clear a room's date, undo the last change | Yes (not in archived campaigns) | No | No |

Sharing is with the player, not a character (DECISIONS.md #29). The stored files themselves follow
the same rules (storage policies), so a copied storage path is useless without access. An "Open" or
"Download" link already shown to a player keeps working for up to an hour, even if the file is
unshared in the meantime.

<!-- cspell:locale en-GB,en -->
