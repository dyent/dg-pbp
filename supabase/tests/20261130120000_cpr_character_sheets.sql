-- Game systems step 2: Cyberpunk RED character sheets and NPC stat blocks.
-- Rules maths, access (PC sheet = Owner level, NPC stat block = GM only),
-- validation, quick changes, change log, archived campaigns.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(30);

-- ---- Fixtures (database owner) ----------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cprgm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000c1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cprsam@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000c1003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cprjo@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code, game_system)
VALUES
  ('00000000-0000-0000-0000-0000000c2001', 'Night City', '00000000-0000-0000-0000-0000000c1001', '0c200001', 'cyberpunk_red'),
  ('00000000-0000-0000-0000-0000000c2002', 'Night City Archived', '00000000-0000-0000-0000-0000000c1001', '0c200002', 'cyberpunk_red');

INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000c2001', '00000000-0000-0000-0000-0000000c1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000c2001', '00000000-0000-0000-0000-0000000c1002', 'Sam', now(), false),
  ('00000000-0000-0000-0000-0000000c2001', '00000000-0000-0000-0000-0000000c1003', 'Jo', now(), false),
  ('00000000-0000-0000-0000-0000000c2002', '00000000-0000-0000-0000-0000000c1001', 'GM', now(), false);

SELECT set_config('ext.allow_role_change', 'on', true);
INSERT INTO ext_characters (id, channel_id, kind, name, revealed, created_by, owner_id, in_play)
VALUES
  ('00000000-0000-0000-0000-0000000c3001', '00000000-0000-0000-0000-0000000c2001', 'pc', 'Vex', true, '00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-0000000c1002', true),
  ('00000000-0000-0000-0000-0000000c3002', '00000000-0000-0000-0000-0000000c2001', 'npc', 'Booster', true, '00000000-0000-0000-0000-0000000c1001', NULL, true),
  ('00000000-0000-0000-0000-0000000c3003', '00000000-0000-0000-0000-0000000c2001', 'npc', 'Old Agent', true, '00000000-0000-0000-0000-0000000c1001', NULL, true),
  ('00000000-0000-0000-0000-0000000c3004', '00000000-0000-0000-0000-0000000c2002', 'npc', 'Archived NPC', true, '00000000-0000-0000-0000-0000000c1001', NULL, true);
SELECT set_config('ext.allow_role_change', 'off', true);

INSERT INTO dg_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3003', '{}');
INSERT INTO cpr_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3004', '{"notes":"old"}');
UPDATE channels SET is_archived = true WHERE id = '00000000-0000-0000-0000-0000000c2002';

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;
SET LOCAL ROLE authenticated;

-- ===== Rules maths =============================================================
SELECT results_eq(
  $$SELECT * FROM cpr_derived(6, 7, 5)$$,
  $$VALUES (45, 23, 6, 50)$$,
  'HP = 10 + 5 x (BODY+WILL)/2 rounded up; Seriously Wounded = HP/2 rounded up; Death Save = BODY; Humanity = EMP x10'
);
SELECT results_eq(
  $$SELECT * FROM cpr_derived(8, 8, 8)$$,
  $$VALUES (50, 25, 8, 80)$$,
  'an even total needs no rounding'
);
SELECT results_eq(
  $$SELECT * FROM cpr_derived(NULL, 7, NULL)$$,
  $$VALUES (NULL::int, NULL::int, NULL::int, NULL::int)$$,
  'missing statistics give no derived values'
);

-- ===== GM =====================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c1001","role":"authenticated"}', true);

SELECT lives_ok(
  $$INSERT INTO cpr_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3001',
    '{"format":"cpr","stats":{"body":6,"will":7,"emp":5},"eddies":2500,"hp":{"current":45}}')$$,
  'the GM creates a sheet for a PC'
);
SELECT is(
  (SELECT channel_id FROM cpr_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000c3001'),
  '00000000-0000-0000-0000-0000000c2001'::uuid,
  'the campaign is filled in from the character'
);
SELECT results_eq(
  $$SELECT hp_max_calc, seriously_wounded_calc, death_save_calc, humanity_max_calc FROM cpr_get_sheet('00000000-0000-0000-0000-0000000c3001')$$,
  $$VALUES (45, 23, 6, 50)$$,
  'the read function calculates the derived values from the sheet'
);
SELECT is(
  (SELECT details ->> 'action' FROM ext_character_events
   WHERE character_id = '00000000-0000-0000-0000-0000000c3001' AND event_type = 'sheet_edited'),
  'created', 'creating a sheet is logged'
);
SELECT lives_ok(
  $$INSERT INTO cpr_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3002', '{"format":"cpr_npc","stats":{"ref":6}}')$$,
  'the GM adds a stat block to an NPC'
);
SELECT throws_ok(
  $$UPDATE cpr_character_sheets SET data = '{"eddies":1000001}' WHERE character_id = '00000000-0000-0000-0000-0000000c3002'$$,
  'P0001', 'Numbers on the sheet must be between 0 and 1,000,000 (eddies)',
  'numbers above 1,000,000 are refused'
);
SELECT throws_ok(
  $$UPDATE cpr_character_sheets SET data = '{"hp":{"current":-1}}' WHERE character_id = '00000000-0000-0000-0000-0000000c3002'$$,
  'P0001', 'Numbers on the sheet must be between 0 and 1,000,000 (hp.current)',
  'negative numbers are refused'
);
SELECT throws_ok(
  format($$UPDATE cpr_character_sheets SET data = jsonb_build_object('notes', %L) WHERE character_id = '00000000-0000-0000-0000-0000000c3002'$$, repeat('x', 4001)),
  'P0001', 'Text on the sheet is too long (notes; 4000 characters maximum)',
  'over-long text is refused'
);
SELECT throws_ok(
  $$INSERT INTO cpr_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3999', '{}')$$,
  'P0001', 'Unknown character',
  'a sheet for an unknown character is refused'
);
SELECT throws_ok(
  $$INSERT INTO cpr_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3003', '{}')$$,
  'P0001', 'This character already has a Delta Green sheet',
  'a character cannot have both kinds of sheet'
);
SELECT throws_ok(
  $$UPDATE cpr_character_sheets SET character_id = '00000000-0000-0000-0000-0000000c3001' WHERE character_id = '00000000-0000-0000-0000-0000000c3002'$$,
  NULL, NULL,
  'a sheet cannot move to another character'
);

-- ===== Owner (Sam) =============================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c1002","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM cpr_get_sheet('00000000-0000-0000-0000-0000000c3001')),
  1, 'the owner reads their PC''s sheet'
);
SELECT is(
  (SELECT count(*)::int FROM cpr_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000c3002'),
  0, 'a player cannot read an NPC''s stat block'
);
SELECT lives_ok(
  $$SELECT cpr_set_value('00000000-0000-0000-0000-0000000c3001', 'hp', 30)$$,
  'the owner changes current HP'
);
SELECT lives_ok(
  $$SELECT cpr_set_value('00000000-0000-0000-0000-0000000c3001', 'body_sp', 7)$$,
  'the owner changes body armour SP, even with no armour on the sheet yet'
);
SELECT is(
  (SELECT data #>> '{armor,body,sp}' || '/' || (data #>> '{hp,current}') || '/' || (data ->> 'eddies')
   FROM cpr_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000c3001'),
  '7/30/2500',
  'quick changes touch only their own value'
);
SELECT throws_ok(
  $$SELECT cpr_set_value('00000000-0000-0000-0000-0000000c3001', 'eddies', 5)$$,
  'P0001', 'Only HP, Luck, Humanity and armour SP can be changed this way',
  'only the listed values can be changed quickly'
);
SELECT throws_ok(
  $$SELECT cpr_set_value('00000000-0000-0000-0000-0000000c3002', 'hp', 1)$$,
  '42501', 'You can''t change this sheet',
  'a player cannot quick-change an NPC'
);
SELECT throws_ok(
  $$INSERT INTO cpr_character_sheets (character_id, data) VALUES ('00000000-0000-0000-0000-0000000c3002', '{}')$$,
  '42501', NULL,
  'a player cannot create an NPC stat block'
);
SELECT results_eq(
  $$WITH d AS (DELETE FROM cpr_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000c3001' RETURNING 1) SELECT count(*)::int FROM d$$,
  $$VALUES (0)$$,
  'only the GM can remove a sheet'
);

-- ===== Other player (Jo) =======================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c1003', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c1003","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM cpr_get_sheet('00000000-0000-0000-0000-0000000c3001')),
  0, 'another player cannot read an in-play PC''s sheet'
);
SELECT results_eq(
  $$WITH u AS (UPDATE cpr_character_sheets SET data = '{}' WHERE character_id = '00000000-0000-0000-0000-0000000c3001' RETURNING 1) SELECT count(*)::int FROM u$$,
  $$VALUES (0)$$,
  'another player cannot change someone else''s sheet'
);

-- ===== GM: change log, archived campaign, removal ==============================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c1001","role":"authenticated"}', true);

SELECT results_eq(
  $$SELECT c ->> 'path', c ->> 'from', c ->> 'to'
    FROM ext_character_events e, jsonb_array_elements(e.details -> 'changes') c
    WHERE e.character_id = '00000000-0000-0000-0000-0000000c3001' AND e.details ->> 'action' = 'edited'
    ORDER BY 1$$,
  $$VALUES ('armor.body.sp'::text, NULL::text, '7'::text), ('hp.current', '45', '30')$$,
  'the GM sees exactly what the owner changed'
);
SELECT is(
  (SELECT DISTINCT visibility FROM ext_character_events
   WHERE character_id = '00000000-0000-0000-0000-0000000c3001' AND event_type = 'sheet_edited'),
  'gm', 'sheet changes are GM-only history'
);
SELECT results_eq(
  $$WITH u AS (UPDATE cpr_character_sheets SET data = '{}' WHERE character_id = '00000000-0000-0000-0000-0000000c3004' RETURNING 1) SELECT count(*)::int FROM u$$,
  $$VALUES (0)$$,
  'sheets in an archived campaign are read-only, even for the GM'
);
SELECT lives_ok(
  $$DELETE FROM cpr_character_sheets WHERE character_id = '00000000-0000-0000-0000-0000000c3002'$$,
  'the GM removes an NPC stat block'
);
SELECT is(
  (SELECT count(*)::int FROM ext_character_events
   WHERE character_id = '00000000-0000-0000-0000-0000000c3002' AND details ->> 'action' = 'removed'),
  1, 'removing a stat block is logged'
);

SELECT * FROM finish();
ROLLBACK;
