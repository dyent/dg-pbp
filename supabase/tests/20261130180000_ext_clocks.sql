-- Game systems step 5: Clocks. The GM manages them; players read shared ones.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(16);

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000e1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'clockgm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000e1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'clocksam@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000e1003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'clockout@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code)
VALUES
  ('00000000-0000-0000-0000-0000000e2001', 'Clocks', '00000000-0000-0000-0000-0000000e1001', '0e200001'),
  ('00000000-0000-0000-0000-0000000e2002', 'Clocks Archived', '00000000-0000-0000-0000-0000000e1001', '0e200002');

INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e1002', 'Sam', now(), false),
  ('00000000-0000-0000-0000-0000000e2002', '00000000-0000-0000-0000-0000000e1001', 'GM', now(), false);

INSERT INTO ext_clocks (id, channel_id, name, segments) VALUES ('00000000-0000-0000-0000-0000000e3009', '00000000-0000-0000-0000-0000000e2002', 'Old', 4);
UPDATE channels SET is_archived = true WHERE id = '00000000-0000-0000-0000-0000000e2002';

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;
SET LOCAL ROLE authenticated;

-- ===== GM =====================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e1001","role":"authenticated"}', true);

SELECT lives_ok(
  $$INSERT INTO ext_clocks (id, channel_id, name, segments, direction, visibility)
    VALUES ('00000000-0000-0000-0000-0000000e3001', '00000000-0000-0000-0000-0000000e2001', '  The cult''s ritual ', 6, 'up', 'players'),
           ('00000000-0000-0000-0000-0000000e3002', '00000000-0000-0000-0000-0000000e2001', 'Secret plan', 8, 'down', 'gm')$$,
  'the GM adds a shared clock and a GM-only clock'
);
SELECT is(
  (SELECT name || '|' || created_by::text FROM ext_clocks WHERE id = '00000000-0000-0000-0000-0000000e3001'),
  'The cult''s ritual|00000000-0000-0000-0000-0000000e1001',
  'the name is trimmed and the creator recorded'
);
SELECT lives_ok(
  $$UPDATE ext_clocks SET filled = 3 WHERE id = '00000000-0000-0000-0000-0000000e3001'$$,
  'the GM ticks a clock'
);
SELECT throws_ok(
  $$UPDATE ext_clocks SET filled = 7 WHERE id = '00000000-0000-0000-0000-0000000e3001'$$,
  '23514', NULL, 'a clock cannot be filled past its segments'
);
SELECT throws_ok(
  $$INSERT INTO ext_clocks (channel_id, name, segments) VALUES ('00000000-0000-0000-0000-0000000e2001', 'Odd', 5)$$,
  '23514', NULL, 'only 4, 6 or 8 segments'
);
SELECT throws_ok(
  $$INSERT INTO ext_clocks (channel_id, name, segments, style) VALUES ('00000000-0000-0000-0000-0000000e2001', 'Split four', 4, 'split')$$,
  '23514', NULL, 'the split style is only for 6 segments'
);
SELECT lives_ok(
  $$INSERT INTO ext_clocks (channel_id, name, segments, style) VALUES ('00000000-0000-0000-0000-0000000e2001', 'Split six', 6, 'split')$$,
  'a split 6-segment clock'
);
SELECT throws_ok(
  $$INSERT INTO ext_clocks (channel_id, name, segments) VALUES ('00000000-0000-0000-0000-0000000e2001', '   ', 4)$$,
  '23514', NULL, 'a clock needs a name'
);
SELECT results_eq(
  $$WITH u AS (UPDATE ext_clocks SET channel_id = '00000000-0000-0000-0000-0000000e2002' WHERE id = '00000000-0000-0000-0000-0000000e3001' RETURNING channel_id) SELECT channel_id FROM u$$,
  $$VALUES ('00000000-0000-0000-0000-0000000e2001'::uuid)$$,
  'a clock never moves to another campaign'
);
SELECT results_eq(
  $$WITH u AS (UPDATE ext_clocks SET filled = 1 WHERE id = '00000000-0000-0000-0000-0000000e3009' RETURNING 1) SELECT count(*)::int FROM u$$,
  $$VALUES (0)$$,
  'clocks in an archived campaign are read-only'
);

-- ===== Player =================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e1002","role":"authenticated"}', true);

SELECT results_eq(
  $$SELECT name, filled FROM ext_clocks WHERE channel_id = '00000000-0000-0000-0000-0000000e2001' ORDER BY name$$,
  $$VALUES ('The cult''s ritual'::text, 3)$$,
  'a player sees only shared clocks'
);
SELECT results_eq(
  $$WITH u AS (UPDATE ext_clocks SET filled = 6 WHERE id = '00000000-0000-0000-0000-0000000e3001' RETURNING 1) SELECT count(*)::int FROM u$$,
  $$VALUES (0)$$,
  'a player cannot tick a clock'
);
SELECT throws_ok(
  $$INSERT INTO ext_clocks (channel_id, name, segments) VALUES ('00000000-0000-0000-0000-0000000e2001', 'Mine', 4)$$,
  '42501', NULL, 'a player cannot add a clock'
);
SELECT results_eq(
  $$WITH d AS (DELETE FROM ext_clocks WHERE id = '00000000-0000-0000-0000-0000000e3001' RETURNING 1) SELECT count(*)::int FROM d$$,
  $$VALUES (0)$$,
  'a player cannot remove a clock'
);

-- ===== Outsider and GM removal ================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e1003', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e1003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM ext_clocks), 0, 'an outsider sees no clocks');

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e1001","role":"authenticated"}', true);
SELECT lives_ok($$DELETE FROM ext_clocks WHERE id = '00000000-0000-0000-0000-0000000e3002'$$, 'the GM removes a clock');

SELECT * FROM finish();
ROLLBACK;
