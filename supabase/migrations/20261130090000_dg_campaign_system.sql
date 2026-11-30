-- FORK-EXT: Delta Green as a game system (DECISIONS.md #53).
--
-- From now on a campaign's game system decides which character sheet the app
-- shows. Campaigns made before Delta Green was a choice are on 'none'; those
-- that already have Delta Green sheets switch to 'delta_green' so their sheets
-- stay visible. Data only: no schema change, nothing else is touched.
UPDATE public.channels c
SET game_system = 'delta_green'
WHERE c.game_system = 'none'
  AND EXISTS (SELECT 1 FROM public.dg_character_sheets s WHERE s.channel_id = c.id);
