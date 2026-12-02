-- Initiative tracker: per room, readable by those who see the room; players
-- roll for their own characters, the GM runs the rest. Per-game rules.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(35);

-- ---- Fixtures (database owner) ----------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000a1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ingm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000a1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'insam@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000a1003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'injo@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000a1004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inout@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code, game_system)
VALUES
  ('00000000-0000-0000-0000-0000000a2001', 'Night City', '00000000-0000-0000-0000-0000000a1001', '0a200001', 'cyberpunk_red'),
  ('00000000-0000-0000-0000-0000000a2002', 'Operation', '00000000-0000-0000-0000-0000000a1001', '0a200002', 'delta_green'),
  ('00000000-0000-0000-0000-0000000a2003', 'Other game', '00000000-0000-0000-0000-0000000a1001', '0a200003', 'none');
INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000a2001', '00000000-0000-0000-0000-0000000a1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000a2001', '00000000-0000-0000-0000-0000000a1002', 'Sam', now(), false),
  ('00000000-0000-0000-0000-0000000a2001', '00000000-0000-0000-0000-0000000a1003', 'Jo', now(), false),
  ('00000000-0000-0000-0000-0000000a2002', '00000000-0000-0000-0000-0000000a1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000a2003', '00000000-0000-0000-0000-0000000a1001', 'GM', now(), false);

INSERT INTO sub_channels (id, channel_id, name, created_by, visibility)
VALUES ('00000000-0000-0000-0000-0000000a5001', '00000000-0000-0000-0000-0000000a2001', 'Secret', '00000000-0000-0000-0000-0000000a1001', 'private');
INSERT INTO sub_channel_members (sub_channel_id, user_id, added_by)
VALUES ('00000000-0000-0000-0000-0000000a5001', '00000000-0000-0000-0000-0000000a1002', '00000000-0000-0000-0000-0000000a1001');

SELECT set_config('ext.allow_role_change', 'on', true);
INSERT INTO ext_characters (id, channel_id, kind, name, revealed, created_by, owner_id, in_play)
VALUES
  ('00000000-0000-0000-0000-0000000a3001', '00000000-0000-0000-0000-0000000a2001', 'pc', 'Vex', true, '00000000-0000-0000-0000-0000000a1001', '00000000-0000-0000-0000-0000000a1002', true),
  ('00000000-0000-0000-0000-0000000a3002', '00000000-0000-0000-0000-0000000a2001', 'npc', 'Booster', true, '00000000-0000-0000-0000-0000000a1001', NULL, true),
  ('00000000-0000-0000-0000-0000000a3003', '00000000-0000-0000-0000-0000000a2002', 'npc', 'Agent Hale', true, '00000000-0000-0000-0000-0000000a1001', NULL, true);
SELECT set_config('ext.allow_role_change', 'off', true);

INSERT INTO cpr_character_sheets (character_id, data) VALUES
  ('00000000-0000-0000-0000-0000000a3001', '{"format":"cpr","stats":{"ref":7}}'),
  ('00000000-0000-0000-0000-0000000a3002', '{"format":"cpr_npc","stats":{"ref":5}}');
INSERT INTO dg_character_sheets (character_id, data) VALUES
  ('00000000-0000-0000-0000-0000000a3003', '{"format":"npc","stats":{"dex":{"score":13}}}');

SELECT throws_ok(
  $$INSERT INTO ext_initiative_settings (channel_id, dice) VALUES ('00000000-0000-0000-0000-0000000a2003', 'lots')$$,
  '23514', NULL, 'Dice must look like 1d20'
);

SET LOCAL ROLE authenticated;

-- ===== Player rolls for their own character =====================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1002","role":"authenticated"}', true);

SELECT lives_ok($$SELECT ext_roll_initiative('00000000-0000-0000-0000-0000000a2001', NULL, '00000000-0000-0000-0000-0000000a3001', NULL, 2)$$, 'A player rolls for their own character (starting the tracker)');
SELECT ok((SELECT value BETWEEN 10 AND 19 FROM ext_initiative_entries WHERE name = 'Vex'), 'Cyberpunk RED: 1d10 + REF 7 + bonus 2');
SELECT ok((SELECT detail ~ '^1d10 \d+ \+ REF 7 \+ 2$' AND tiebreak = 7 FROM ext_initiative_entries WHERE name = 'Vex'), 'with how it was worked out, REF breaking ties');
SELECT is((SELECT count(*)::int FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000a2001' AND type = 'dice_roll'), 1, 'The roll is posted in the room');
SELECT lives_ok($$SELECT ext_roll_initiative('00000000-0000-0000-0000-0000000a2001', NULL, '00000000-0000-0000-0000-0000000a3001')$$, 'Rolling again');
SELECT is((SELECT count(*)::int FROM ext_initiative_entries WHERE name = 'Vex'), 1, 'replaces the number instead of adding a second entry');
SELECT throws_ok($$SELECT ext_roll_initiative('00000000-0000-0000-0000-0000000a2001', NULL, '00000000-0000-0000-0000-0000000a3002')$$, '42501', NULL, 'Players cannot roll for NPCs');
SELECT throws_ok($$SELECT ext_roll_initiative('00000000-0000-0000-0000-0000000a2001', NULL, NULL, 'Ghost')$$, '42501', NULL, 'or roll for a bare name');
SELECT throws_ok($$SELECT ext_add_initiative_entry('00000000-0000-0000-0000-0000000a2001', NULL, 'Ghost', 30)$$, '42501', NULL, 'or add set numbers');
SELECT throws_ok($$SELECT ext_next_initiative_turn('00000000-0000-0000-0000-0000000a2001')$$, '42501', NULL, 'or run the turns');
SELECT throws_ok($$INSERT INTO ext_initiative_entries (initiative_id, channel_id, name, value) SELECT id, channel_id, 'X', 1 FROM ext_initiative$$, '42501', NULL, 'Nobody writes the tables directly');

-- ===== GM ==========================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1001","role":"authenticated"}', true);

SELECT lives_ok($$SELECT ext_roll_initiative('00000000-0000-0000-0000-0000000a2001', NULL, '00000000-0000-0000-0000-0000000a3002')$$, 'The GM rolls for an NPC from its stat block');
SELECT ok((SELECT value BETWEEN 6 AND 15 FROM ext_initiative_entries WHERE name = 'Booster'), 'with its REF 5');
SELECT lives_ok($$SELECT ext_add_initiative_entry('00000000-0000-0000-0000-0000000a2001', NULL, 'Sniper', 30)$$, 'The GM adds a name with a set number');
SELECT lives_ok($$SELECT ext_add_initiative_entry('00000000-0000-0000-0000-0000000a2001', NULL, 'Goon', 1)$$, 'and another');
SELECT is((SELECT array_agg(name ORDER BY sort_order) FROM ext_initiative_entries)[1:1], ARRAY['Sniper'], 'Highest number first');
SELECT is((SELECT name FROM ext_initiative_entries ORDER BY sort_order DESC LIMIT 1), 'Goon', 'lowest last');

SELECT lives_ok($$SELECT ext_move_initiative_entry((SELECT id FROM ext_initiative_entries WHERE name = 'Goon'), -1)$$, 'The GM moves an entry up');
SELECT is((SELECT name FROM ext_initiative_entries ORDER BY sort_order DESC LIMIT 1) <> 'Goon', true, 'and it is no longer last');

SELECT lives_ok($$SELECT ext_next_initiative_turn('00000000-0000-0000-0000-0000000a2001')$$, 'The first Next turn starts round 1');
SELECT results_eq(
  $$SELECT i.round, e.name FROM ext_initiative i JOIN ext_initiative_entries e ON e.id = i.current_entry_id$$,
  $$VALUES (1, 'Sniper'::text)$$, 'with the first in the order'
);
SELECT ext_next_initiative_turn('00000000-0000-0000-0000-0000000a2001');
SELECT ext_next_initiative_turn('00000000-0000-0000-0000-0000000a2001');
SELECT ext_next_initiative_turn('00000000-0000-0000-0000-0000000a2001');
SELECT ext_next_initiative_turn('00000000-0000-0000-0000-0000000a2001');
SELECT results_eq(
  $$SELECT i.round, e.name FROM ext_initiative i JOIN ext_initiative_entries e ON e.id = i.current_entry_id$$,
  $$VALUES (2, 'Sniper'::text)$$, 'After the last entry, round 2 starts at the top'
);
SELECT lives_ok($$SELECT ext_remove_initiative_entry((SELECT id FROM ext_initiative_entries WHERE name = 'Sniper'))$$, 'Removing whoever''s turn it is');
SELECT isnt((SELECT current_entry_id FROM ext_initiative), NULL, 'passes the turn on');
SELECT lives_ok($$SELECT ext_update_initiative_entry((SELECT id FROM ext_initiative_entries WHERE name = 'Goon'), 'Goon boss', 99)$$, 'The GM changes a name and number');
SELECT is((SELECT name FROM ext_initiative_entries ORDER BY sort_order LIMIT 1), 'Goon boss', 'and it moves to where the number belongs');

-- A private room's tracker
SELECT lives_ok($$SELECT ext_start_initiative('00000000-0000-0000-0000-0000000a2001', '00000000-0000-0000-0000-0000000a5001')$$, 'The GM starts initiative in a private room');

-- Delta Green: DEX, no roll posted. Other games: the campaign's dice.
SELECT is((ext_roll_initiative('00000000-0000-0000-0000-0000000a2002', NULL, '00000000-0000-0000-0000-0000000a3003') ->> 'value')::int, 13, 'Delta Green uses DEX');
SELECT is((SELECT count(*)::int FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000a2002'), 0, 'and posts no roll');
SELECT ext_set_initiative_dice('00000000-0000-0000-0000-0000000a2003', '2d6');
SELECT ok((ext_roll_initiative('00000000-0000-0000-0000-0000000a2003', NULL, NULL, 'Orc', 1) ->> 'value')::int BETWEEN 3 AND 13, 'Other games roll the GM''s dice (2d6 + 1)');

-- ===== Another player =============================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1003', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM ext_initiative), 1, 'Players see the main room''s tracker but not a private room''s they aren''t in');

-- ===== Outsider ===================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1004', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1004","role":"authenticated"}', true);
SELECT is_empty($$SELECT 1 FROM ext_initiative_entries$$, 'Outsiders see nothing');

-- ===== GM ends it ================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT ext_end_initiative('00000000-0000-0000-0000-0000000a2001')$$, 'The GM ends initiative');
SELECT is((SELECT count(*)::int FROM ext_initiative_entries WHERE channel_id = '00000000-0000-0000-0000-0000000a2001'
           AND initiative_id NOT IN (SELECT id FROM ext_initiative WHERE sub_channel_id IS NOT NULL)), 0, 'and its order is gone');

SELECT * FROM finish();
ROLLBACK;
