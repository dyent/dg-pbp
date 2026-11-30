# Clocks: How to Use Them

*Game systems step 5, built 2026-11-30. Decision: #57. Works in any campaign, whatever the game
system. The pictures are the owner's own hand-drawn clocks.*

A clock is a circle split into segments that the GM shades in to track progress towards something
(a ritual, a manhunt closing in, an alarm) or empties to count down (time before the bomb goes
off, the cult's patience).

## Where to find them

**Clocks** in the campaign sidebar, under *Table*, after *Case files*.

| | GM | Players |
|---|---|---|
| See clocks | All of them | Only clocks shared with *Everyone* |
| Add, tick, edit, remove, post in chat | Yes | No |

Archived campaigns are read-only.

## Adding a clock

**+ New clock**, then:

- **Name**, e.g. *The ritual is completed*.
- **Segments**: 4, 6, 8, or the *split 6* (three quarters plus a quarter cut into three slices,
  so the last steps come quickly).
- **Counts**: *Up* starts empty and fills in towards something happening. *Down* starts full and
  runs out.
- **Who sees it**: *GM only* or *Everyone*. You can change this at any time, e.g. reveal a clock
  when the players learn about the threat.
- **Notes** (optional): what happens when it completes, what ticks it.

## Using it

- **Tick** moves the clock one step on (fills a segment counting up, empties one counting down);
  **← Back** undoes a step. A finished clock shows **Complete**.
- **Edit** changes the name, segments, direction, visibility or notes. A smaller clock keeps as
  much progress as fits.
- **Post in chat** puts the clock into the room that's open in the chat. It stays **live**: when
  you tick it later, every post of it updates. A GM-only clock shows players only its name.
- Every change reaches everyone straight away.

## Files

| Code | Purpose |
|---|---|
| `supabase/migrations/20261130180000_ext_clocks.sql` | Table `ext_clocks`, access rules, live updates |
| `public/ext-clocks/` | The pictures: `<style>-<segments>-<filled>.png`, e.g. `even-6-2.png`, `split-6-4.png` |
| `src/features/ext/clocks/clockModel.ts` | Shapes, stepping, progress text, chat links |
| `clockApi.ts`, `clocksContext.tsx`, `useClockChanges.ts` | Database calls; the campaign's clocks, loaded when first needed and kept live |
| `ClocksPanel.tsx`, `ClocksEntry.tsx`, `ClockFace.tsx` | The panel, the sidebar entry, the picture and the chat clock |

<!-- cspell:locale en-GB,en -->
