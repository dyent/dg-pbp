-- Cyberpunk RED maximum Humanity reduction: applied by cpr_get_sheet, changed
-- with cpr_set_value by whoever may edit the sheet, refused for others.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);

-- ---- Fixtures (database owner) ----------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000e1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hmgm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000e1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hmsam@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000e1003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hmjo@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code, game_system)
VALUES ('00000000-0000-0000-0000-0000000e2001', 'Humanity', '00000000-0000-0000-0000-0000000e1001', '0e200001', 'cyberpunk_red');
INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e1002', 'Sam', now(), false),
  ('00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e1003', 'Jo', now(), false);

SELECT set_config('ext.allow_role_change', 'on', true);
INSERT INTO ext_characters (id, channel_id, kind, name, revealed, created_by, owner_id, in_play)
VALUES ('00000000-0000-0000-0000-0000000e3001', '00000000-0000-0000-0000-0000000e2001', 'pc', 'Vex', true, '00000000-0000-0000-0000-0000000e1001', '00000000-0000-0000-0000-0000000e1002', true);
SELECT set_config('ext.allow_role_change', 'off', true);

INSERT INTO cpr_character_sheets (character_id, data)
VALUES ('00000000-0000-0000-0000-0000000e3001', '{"format":"cpr","stats":{"emp":6},"humanity":{"current":55}}');

SET LOCAL ROLE authenticated;

-- ===== Owner =======================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e1002","role":"authenticated"}', true);

SELECT is((SELECT humanity_max_calc FROM cpr_get_sheet('00000000-0000-0000-0000-0000000e3001')), 60, 'No reduction: EMP x 10');
SELECT lives_ok($$SELECT cpr_set_value('00000000-0000-0000-0000-0000000e3001', 'humanity_max_reduction', 4)$$, 'The owner sets a reduction');
SELECT is((SELECT humanity_max_calc FROM cpr_get_sheet('00000000-0000-0000-0000-0000000e3001')), 56, 'Maximum = EMP x 10 - reduction');
SELECT is((SELECT data #> '{humanity}' FROM cpr_get_sheet('00000000-0000-0000-0000-0000000e3001')), '{"current":55,"maxReduction":4}'::jsonb, 'Current Humanity is untouched');
SELECT lives_ok($$SELECT cpr_set_value('00000000-0000-0000-0000-0000000e3001', 'humanity_max_reduction', 90)$$, 'A large reduction is accepted');
SELECT is((SELECT humanity_max_calc FROM cpr_get_sheet('00000000-0000-0000-0000-0000000e3001')), 0, 'but the maximum never goes below 0');

-- ===== Another player ==============================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e1003', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e1003","role":"authenticated"}', true);

SELECT throws_ok(
  $$SELECT cpr_set_value('00000000-0000-0000-0000-0000000e3001', 'humanity_max_reduction', 0)$$,
  '42501', 'You can''t change this sheet', 'Other players cannot change it'
);

SELECT * FROM finish();
ROLLBACK;
