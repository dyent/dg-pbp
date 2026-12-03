# Character Sheets as PDFs: Import and Export

*Built 2026-12-02. Decision: #60. Delta Green and Cyberpunk RED player-character sheets.*

Players and GMs can fill a sheet from the **official fillable PDF**, and download any sheet as that
same PDF, filled in and still editable.

## Setting up (server admin, once)

The blank official sheets are not in the code (the owner keeps them private, off GitHub). The
first time anyone presses **Export PDF** for a game system, the server admin sees **Upload blank
sheet**: choose the official fillable PDF (the same one players download from the publisher).
The app checks that it is the right sheet, stores it privately, and every campaign of that system
uses it from then on. Players who get there first see "PDF export isn't set up yet".

Only signed-in users can download the blank sheet; only the server admin can upload or replace it.
To replace it later (e.g. a new printing), remove `delta_green.pdf` or `cyberpunk_red.pdf` from the
`ext-sheet-templates` bucket in the Supabase dashboard, then upload again from the app.

## Import PDF

On a PC's **Sheet** tab (Characters panel or My sheet), next to **Edit sheet**, or next to
**Create … sheet** when there is none yet.

1. Choose a filled-in official sheet (filled on a computer, so its boxes hold the text).
2. The sheet editor opens with everything read from the PDF, and a note of anything to check
   (e.g. "Saved as Foreign Languages: Russian", or a skill with no specialisation).
3. **Save** replaces the current sheet (or creates it); **Cancel** changes nothing. The sheet's
   history records the save like any edit.

Who: the GM, and the owner of a PC in play. Not in archived campaigns.

Scanned or printed-then-photographed sheets have no form boxes to read. For players and other GMs
the app says so; the server admin can have them read by AI (next section).

## Scans and photos, read by AI (server admin)

*Built 2026-12-03. Decision: #61.* For the server admin, in campaigns they GM, with AI set up
(`14-ai-setup.md`) and the blank official sheet uploaded (see *Setting up*).

1. Press **Import PDF** and choose a scanned PDF, or **photos** of the paper sheet (JPG or PNG, up
   to 6, e.g. front and back; pick them together).
2. The app offers **Read with AI**, showing this month's spending against the cap. A sheet usually
   costs under $0.10. Nothing is sent or paid for until you press it; **Cancel** stops here.
3. Reading takes up to a minute or two. The sheet editor then opens with what Claude read, and a
   note to check every entry against the paper (plus any boxes Claude found hard to read).
4. **Save** makes it the sheet; **Cancel** changes nothing.

How it works: photos are shrunk and turned into one PDF in the browser, uploaded privately, and
deleted again once read. Claude gets the scan and the list of the blank sheet's boxes, and answers
as if filling in the fillable PDF, so the same mapping as a normal import builds the sheet. It is
told to copy what's written, never to work anything out. What it read is kept, GM only, in
`ext_sheet_reads`; every call is logged with its cost in the AI usage log.

Handwriting can be misread: check numbers carefully, especially skills and Bond scores.

## NPC stat blocks from book statistics (server admin)

*Built 2026-12-03. Decision: #63.* Adventure import keeps an NPC's printed statistics as text in a
GM-only profile field, **Statistics (from the book)**. In Delta Green and Cyberpunk RED campaigns
the server admin (in campaigns they GM, with AI set up) gets **From book stats** on that NPC's
stat block, whether or not it has one yet.

1. Press **From book stats**. It shows this month's spending against the cap; a block usually
   costs well under a cent (it uses the cheap model, Claude Haiku). **Cancel** stops here.
2. **Make stat block** sends just that field's text. A few seconds later the NPC stat block editor
   opens with the statistics, HP / WP (only where the book differs from the usual calculation),
   SAN, armour, skills, attacks or weapons, cyberware, and anything else under notes.
3. Check every entry, then **Save** (it replaces an existing block); **Cancel** changes nothing.

Claude is told to copy, never to work anything out; a value the book doesn't give stays empty.
Nothing is stored until Save, and the call is logged with its cost in the AI usage log.

## Export PDF

Downloads `<character name> - <system>.pdf`: a copy of the official sheet with the boxes filled
in. It stays a fillable form, so it can be edited further in any PDF reader. Anyone who can see a
sheet can export it. If something doesn't fit, a message lists what was left off.

## What goes where

The mapping is in `src/features/dg/sheet/dgPdf.ts` and `src/features/cpr/sheet/cprPdf.ts`;
everything round-trips (export, then import, gives the same sheet), except as noted.

### Delta Green

- Name and alias boxes: the character's name and aliases (not part of the sheet).
- Skills: the printed rows; extra specialisations (a second Art…) and Foreign Languages go in the
  seven "Foreign Languages and Other Skills" rows. A plain word there ("Russian") is read as a
  Foreign Language; "Craft (Carpentry)" as that skill.
- Breaking Point: when none is set, export writes the starting value (POW × 4).
- No box on the official sheet for Employer, Physical description, Home and family and Special
  training: they go in **Notes and personal details** under those headings, and come back out on
  import. Seven Bonds, five Motivations and seven weapons fit.

### Cyberpunk RED

- Stats, skills (LVL, STAT and BASE columns), HP, Humanity, Luck, armour, weapons, cyberware
  (with the foundation tick boxes), gear, lifepath, housing.
- The official sheet has no weapon *skill* column: after importing, set each weapon's skill to roll
  from it. Humanity loss per piece of cyberware isn't on the sheet either.
- Lifepath: our Lifepath text uses "Label: value" lines (`Cultural origins: …`, `Friend: …`,
  `Enemy: who / cause / what they can throw at you / what happens`); export puts each in its box
  and anything else in *Role-specific lifepath*. General **Notes** travel there under a `Notes:`
  heading.
- The official sheet wrongly shares one BASE box between Dance and Pilot Sea Vehicle, and between
  Endurance and Riding; export separates them so each row shows its own number.

<!-- cspell:locale en-GB,en -->
<!-- cspell:words Lifepath lifepath -->
