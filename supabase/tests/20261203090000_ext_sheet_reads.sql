-- AI sheet reads: GM only to read, written by the server function.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(9);

-- ---- Fixtures (database owner) ----------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000d1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'srgm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000d1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'srsam@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code)
VALUES ('00000000-0000-0000-0000-0000000d2001', 'Sheet reads', '00000000-0000-0000-0000-0000000d1001', 'd2000001');
INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d1002', 'Sam', now(), false);

INSERT INTO ext_characters (id, channel_id, kind, name, created_by)
VALUES ('00000000-0000-0000-0000-0000000d3001', '00000000-0000-0000-0000-0000000d2001', 'pc', 'Agent Reyes', '00000000-0000-0000-0000-0000000d1002');

INSERT INTO ext_sheet_reads (id, channel_id, character_id, system, status, result, created_by)
VALUES ('00000000-0000-0000-0000-0000000d4001', '00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d3001', 'delta_green', 'done', '{"values":{"STR":"12"},"notes":[]}', '00000000-0000-0000-0000-0000000d1001');

SELECT throws_ok(
  $$INSERT INTO ext_sheet_reads (channel_id, character_id, system) VALUES ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d3001', 'pathfinder')$$,
  '23514', NULL, 'Only known game systems'
);
SELECT throws_ok(
  $$INSERT INTO ext_sheet_reads (channel_id, character_id, system, status) VALUES ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d3001', 'delta_green', 'maybe')$$,
  '23514', NULL, 'Only known statuses'
);
SELECT lives_ok(
  $$INSERT INTO ext_ai_usage (feature, model, outcome) VALUES ('sheet', 'claude-sonnet-5-5', 'ok')$$,
  'The usage log accepts sheet reads'
);

SET LOCAL ROLE authenticated;

-- ===== GM =========================================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1001","role":"authenticated"}', true);

SELECT is((SELECT result->'values'->>'STR' FROM ext_sheet_reads), '12', 'GM reads the result');
SELECT throws_ok(
  $$INSERT INTO ext_sheet_reads (channel_id, character_id, system) VALUES ('00000000-0000-0000-0000-0000000d2001', '00000000-0000-0000-0000-0000000d3001', 'delta_green')$$,
  '42501', NULL, 'GM cannot write reads directly (the server function does)'
);
SELECT throws_ok($$UPDATE ext_sheet_reads SET status = 'failed'$$, '42501', NULL, 'or change them');

-- ===== Player (owns the character) ================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000d1002","role":"authenticated"}', true);

SELECT is_empty($$SELECT 1 FROM ext_sheet_reads$$, 'Players see no reads, even of their own character');
SELECT throws_ok($$DELETE FROM ext_sheet_reads$$, '42501', NULL, 'and cannot delete them');

RESET ROLE;
DELETE FROM ext_characters WHERE id = '00000000-0000-0000-0000-0000000d3001';
SELECT is_empty($$SELECT 1 FROM ext_sheet_reads$$, 'Reads go when the character is deleted');

SELECT * FROM finish();
ROLLBACK;
