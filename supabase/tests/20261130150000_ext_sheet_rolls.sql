-- Game systems step 3: rolling from character sheets (dg_roll, cpr_roll).
-- Rolls are random, so the tests use set-ups with a known outcome (a 0% skill
-- always fails, a Death Save under BODY 1 always fails) and ranges.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(35);

-- ---- Fixtures (database owner) ----------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000d1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rollgm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000d1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rollsam@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000d1003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rolljo@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code, game_system)
VALUES
  ('00000000-0000-0000-0000-0000000d2001', 'DG Rolls', '00000000-0000-0000-0000-0000000d1001', '0d200001', 'delta_green'),
  ('00000000-0000-0000-0000-0000000d2002', 'CPR Rolls', '00000000-0000-0000-0000-0000000d1001', '0d200002', 'cyberpunk_red');

INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d1002', 'Sam', now(), false),
  ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d1003', 'Jo', now(), false),
  ('00000000-0000-0000-0000-0000000d2002', '00000000-0000-0000-0000-0000000d1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000d2002', '00000000-0000-0000-0000-0000000d1002', 'Sam', now(), false);

INSERT INTO sub_channels (id, channel_id, name)
VALUES ('00000000-0000-0000-0000-0000000d4001', '00000000-0000-0000-0000-0000000d2001', 'The Farm');

SELECT set_config('ext.allow_role_change', 'on', true);
INSERT INTO ext_characters (id, channel_id, kind, name, revealed, created_by, owner_id, in_play)
VALUES
  ('00000000-0000-0000-0000-0000000d3001', '00000000-0000-0000-0000-0000000d2001', 'pc', 'Agent Reyes', true, '00000000-0000-0000-0000-0000000d1001', '00000000-0000-0000-0000-0000000d1002', true),
  ('00000000-0000-0000-0000-0000000d3002', '00000000-0000-0000-0000-0000000d2002', 'pc', 'Vex', true, '00000000-0000-0000-0000-0000000d1001', '00000000-0000-0000-0000-0000000d1002', true),
  ('00000000-0000-0000-0000-0000000d3003', '00000000-0000-0000-0000-0000000d2002', 'npc', 'Booster', true, '00000000-0000-0000-0000-0000000d1001', NULL, true);
SELECT set_config('ext.allow_role_change', 'off', true);

INSERT INTO dg_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000d3001',
  '{"format":"agent","stats":{"dex":{"score":12}},"san":{"current":55},
    "skills":{"firearms":{"key":"firearms","type":"","value":40,"failed":false},"unnatural":{"key":"unnatural","type":"","value":0,"failed":false}}}');
INSERT INTO cpr_character_sheets (character_id, data) VALUES
  ('00000000-0000-0000-0000-0000000d3002',
   '{"format":"cpr","stats":{"ref":7,"body":1},"luck":{"current":3},"skills":{"handgun":{"key":"handgun","type":"","level":6}},
     "weapons":[{"name":"Heavy Pistol","skill":"handgun","damage":"3d6"},{"name":"Fists","damage":"punch"}]}'),
  ('00000000-0000-0000-0000-0000000d3003', '{"format":"cpr_npc","stats":{"ref":6}}');

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;
SET LOCAL ROLE authenticated;

-- ===== Delta Green outcome rules ==============================================
SELECT results_eq($$SELECT * FROM dg_roll_outcome(37, 40)$$, $$VALUES (true, false, false)$$, '37 against 40 succeeds');
SELECT results_eq($$SELECT * FROM dg_roll_outcome(41, 40)$$, $$VALUES (false, false, false)$$, '41 against 40 fails');
SELECT results_eq($$SELECT * FROM dg_roll_outcome(1, 5)$$, $$VALUES (true, true, false)$$, '01 is a critical');
SELECT results_eq($$SELECT * FROM dg_roll_outcome(33, 40)$$, $$VALUES (true, true, false)$$, 'matching digits that succeed are a critical');
SELECT results_eq($$SELECT * FROM dg_roll_outcome(55, 40)$$, $$VALUES (false, false, true)$$, 'matching digits that fail are a fumble');
SELECT results_eq($$SELECT * FROM dg_roll_outcome(100, 99)$$, $$VALUES (false, false, true)$$, '00 always fails and is a fumble');

-- ===== Delta Green: the owner rolls ===========================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1002","role":"authenticated"}', true);

SELECT lives_ok(
  $$SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'skill', 'unnatural', 'Unnatural', 0, false, '00000000-0000-0000-0000-0000000d4001')$$,
  'the owner rolls a skill in a room'
);
SELECT is(
  (SELECT type || '|' || COALESCE(roll_success::text, '-') || '|' || COALESCE(sub_channel_id::text, '-') || '|' || COALESCE(whisper_to::text, '-')
   FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000d2001' ORDER BY created_at DESC LIMIT 1),
  'dice_roll|false|00000000-0000-0000-0000-0000000d4001|-',
  'the roll is posted as a dice roll in that room, a 0% skill fails, and everyone can see it'
);
SELECT matches(
  (SELECT content FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000d2001' ORDER BY created_at DESC LIMIT 1),
  '^\*\*Agent Reyes\*\*: Unnatural 0%\n\nRolled \*\*\d\d\*\*: \*\*(Failure|Fumble)\*\*$',
  'the message names the character, the skill and the outcome'
);
SELECT is(
  (SELECT data #>> '{skills,unnatural,failed}' FROM dg_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000d3001'),
  'true', 'a failed skill roll ticks its improvement box'
);
SELECT is(
  (SELECT notation || ' ' || (result BETWEEN 1 AND 100)::text FROM dice_rolls WHERE channel_id = '00000000-0000-0000-0000-0000000d2001'),
  '1d100 true', 'public rolls go into the roll history'
);
SELECT matches(
  (SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'stat', 'dex', 'DEX ×5', 20) ->> 'target'),
  '^80$', 'a statistic rolls at score ×5, with the modifier added'
);
SELECT is(
  (SELECT (dg_roll('00000000-0000-0000-0000-0000000d3001', 'luck', NULL, 'Luck') ->> 'target')::int), 50, 'Luck is 50%'
);
SELECT is(
  (SELECT (dg_roll('00000000-0000-0000-0000-0000000d3001', 'san', NULL, 'SAN', -40) ->> 'target')::int), 15, 'SAN rolls against current SAN'
);
SELECT throws_ok(
  $$SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'skill', 'firearms', 'Firearms', 10)$$,
  'P0001', 'The modifier must be -40, -20, 0, +20 or +40.', 'only Delta Green modifiers are allowed'
);
SELECT throws_ok(
  $$SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'skill', 'surgery', 'Surgery')$$,
  'P0001', 'That value isn''t on the sheet yet.', 'a skill that is not on the sheet cannot be rolled'
);
SELECT throws_ok(
  $$SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'skill', 'firearms', 'Firearms', 0, true)$$,
  '42501', 'Only the GM can roll secretly.', 'players cannot roll secretly'
);

-- ===== Delta Green: someone else ==============================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1003', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1003","role":"authenticated"}', true);

SELECT throws_ok(
  $$SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'skill', 'firearms', 'Firearms')$$,
  '42501', 'You can''t roll for this character.', 'another player cannot roll for someone else''s character'
);

-- ===== GM: secret roll ========================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1001","role":"authenticated"}', true);

SELECT lives_ok(
  $$SELECT dg_roll('00000000-0000-0000-0000-0000000d3001', 'skill', 'firearms', 'Firearms', 0, true)$$,
  'the GM rolls secretly'
);
SELECT is(
  (SELECT whisper_to FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000d2001' AND content LIKE '%Secret roll%'),
  '00000000-0000-0000-0000-0000000d1001'::uuid, 'a secret roll is a whisper to the GM'
);
SELECT is(
  (SELECT count(*)::int FROM dice_rolls dr JOIN messages m ON m.id = dr.message_id WHERE m.content LIKE '%Secret roll%'),
  0, 'a secret roll stays out of the roll history'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1002","role":"authenticated"}', true);
SELECT is(
  (SELECT count(*)::int FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000d2001' AND content LIKE '%Secret roll%'),
  0, 'players cannot read a secret roll'
);

-- ===== Cyberpunk RED: the owner rolls =========================================
SELECT is(
  (WITH r AS MATERIALIZED (SELECT (cpr_roll('00000000-0000-0000-0000-0000000d3002', 'skill', 'handgun', 'ref', 'Handgun', 2, 15, 2) ->> 'total')::int AS t)
   SELECT t BETWEEN 1 - 10 + 17 AND 10 + 10 + 17 FROM r),
  true, 'a check adds d10, STAT, level, modifier and Luck (with a 10 adding and a 1 taking away another d10)'
);
SELECT is(
  (SELECT data #>> '{luck,current}' FROM cpr_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000d3002'),
  '1', 'spent Luck is taken from the Luck points left'
);
SELECT matches(
  (SELECT content FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000d2002' ORDER BY created_at DESC LIMIT 1),
  '^\*\*Vex\*\*: Handgun \(REF 7 \+ 6 \+ 2 modifier \+ 2 Luck\)\n\nRolled .+: total \*\*-?\d+\*\* vs DV 15: \*\*(Success|Failure)\*\*$',
  'the message shows the parts of the check and the result against the DV'
);
SELECT is(
  (SELECT roll_success IS NOT NULL FROM messages WHERE channel_id = '00000000-0000-0000-0000-0000000d2002' ORDER BY created_at DESC LIMIT 1),
  true, 'a check against a DV marks success or failure'
);
SELECT throws_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3002', 'skill', 'handgun', 'ref', 'Handgun', 0, NULL, 5)$$,
  'P0001', 'Not enough Luck points left.', 'cannot spend more Luck than is left'
);
SELECT is(
  (WITH r AS MATERIALIZED (SELECT (cpr_roll('00000000-0000-0000-0000-0000000d3002', 'damage', '0', NULL, 'Heavy Pistol') ->> 'total')::int AS t)
   SELECT t BETWEEN 3 AND 18 FROM r),
  true, 'weapon damage rolls the weapon''s dice'
);
SELECT throws_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3002', 'damage', '1', NULL, 'Fists')$$,
  'P0001', 'Give the weapon a damage like 3d6 first.', 'a weapon without dice damage cannot roll damage'
);
SELECT is(
  (SELECT cpr_roll('00000000-0000-0000-0000-0000000d3002', 'death_save') ->> 'success'),
  'false', 'a Death Save under BODY 1 always fails'
);
SELECT throws_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3002', 'stat', NULL, 'luck', 'LUCK')$$,
  'P0001', 'That statistic isn''t on the sheet yet.', 'an empty statistic cannot be rolled'
);
SELECT throws_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3002', 'skill', 'handgun', 'ref', 'Handgun', 30)$$,
  'P0001', 'The modifier must be between -20 and +20.', 'modifiers are limited'
);
SELECT throws_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3003', 'stat', NULL, 'ref', 'REF')$$,
  '42501', 'You can''t roll for this character.', 'a player cannot roll for an NPC'
);

-- ===== GM rolls for an NPC ====================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1001","role":"authenticated"}', true);

SELECT lives_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3003', 'stat', NULL, 'ref', 'REF', 0, NULL, 0, true)$$,
  'the GM rolls an NPC''s statistic secretly'
);
SELECT throws_ok(
  $$SELECT cpr_roll('00000000-0000-0000-0000-0000000d3002', 'stat', NULL, 'ref', 'REF', 0, NULL, 0, false, '00000000-0000-0000-0000-0000000d4001')$$,
  'P0001', 'Room not found in this campaign.', 'a roll cannot go to another campaign''s room'
);

SELECT * FROM finish();
ROLLBACK;
