-- Players create their own characters (ext_create_my_character).
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(13);

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000a1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pcgm@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000a1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pcsam@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000a1003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pcout@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code)
VALUES
  ('00000000-0000-0000-0000-0000000a2001', 'Own PCs', '00000000-0000-0000-0000-0000000a1001', '0a200001'),
  ('00000000-0000-0000-0000-0000000a2002', 'Own PCs Archived', '00000000-0000-0000-0000-0000000a1001', '0a200002');

INSERT INTO channel_members (channel_id, user_id, character_name, joined_at, is_blocked)
VALUES
  ('00000000-0000-0000-0000-0000000a2001', '00000000-0000-0000-0000-0000000a1001', 'GM', now(), false),
  ('00000000-0000-0000-0000-0000000a2001', '00000000-0000-0000-0000-0000000a1002', 'Sam', now() - interval '1 day', false),
  ('00000000-0000-0000-0000-0000000a2002', '00000000-0000-0000-0000-0000000a1002', 'Sam', now(), false);
UPDATE channels SET is_archived = true WHERE id = '00000000-0000-0000-0000-0000000a2002';

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;
SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1002","role":"authenticated"}', true);

SELECT lives_ok(
  $$SELECT ext_create_my_character('00000000-0000-0000-0000-0000000a2001', '  Vex  ')$$,
  'a player creates their own character'
);

SET LOCAL ROLE postgres;
SELECT is(
  (SELECT kind || '|' || name || '|' || owner_id::text || '|' || in_play::text || '|' || status || '|' || revealed::text
   FROM ext_characters WHERE channel_id = '00000000-0000-0000-0000-0000000a2001'),
  'pc|Vex|00000000-0000-0000-0000-0000000a1002|true|active|false',
  'it is their active PC, in play, hidden from others until the GM reveals it'
);
SELECT is(
  (SELECT count(*)::int FROM ext_posting_periods p JOIN ext_characters c ON c.id = p.character_id
   WHERE c.name = 'Vex' AND c.channel_id = '00000000-0000-0000-0000-0000000a2001' AND p.user_id = '00000000-0000-0000-0000-0000000a1002' AND p.ended_at IS NULL),
  1, 'the player starts posting as it'
);
SELECT ok(
  (SELECT p.started_at < now() - interval '12 hours' FROM ext_posting_periods p JOIN ext_characters c ON c.id = p.character_id WHERE c.name = 'Vex' AND c.channel_id = '00000000-0000-0000-0000-0000000a2001'),
  'their first posting period starts when they joined'
);
SELECT is(
  (SELECT actor_id FROM ext_character_events e JOIN ext_characters c ON c.id = e.character_id WHERE c.name = 'Vex' AND c.channel_id = '00000000-0000-0000-0000-0000000a2001' AND e.event_type = 'created'),
  '00000000-0000-0000-0000-0000000a1002'::uuid,
  'the history records who created it'
);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT ext_create_my_character('00000000-0000-0000-0000-0000000a2001', 'Second')$$,
  'a player may create more characters'
);

SET LOCAL ROLE postgres;
SELECT is(
  (SELECT string_agg(name || '=' || status, ',' ORDER BY name) FROM ext_characters WHERE channel_id = '00000000-0000-0000-0000-0000000a2001'),
  'Second=backup,Vex=active', 'a further character waits in Reserve and the active one stays active'
);
SELECT is(
  (SELECT count(*)::int FROM ext_posting_periods WHERE user_id = '00000000-0000-0000-0000-0000000a1002' AND ended_at IS NULL),
  1, 'later characters do not take over posting'
);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT ext_create_my_character('00000000-0000-0000-0000-0000000a2001', '   ')$$,
  'P0001', 'A character needs a name of 1-100 characters', 'a character needs a name'
);
SELECT throws_ok(
  $$SELECT ext_create_my_character('00000000-0000-0000-0000-0000000a2002', 'Late')$$,
  'P0001', 'This campaign is archived', 'not in an archived campaign'
);
SELECT throws_ok(
  $$INSERT INTO ext_characters (channel_id, kind, name, created_by) VALUES ('00000000-0000-0000-0000-0000000a2001', 'npc', 'Sneaky', '00000000-0000-0000-0000-0000000a1002')$$,
  '42501', NULL, 'players still cannot add characters directly (e.g. NPCs)'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000a1003', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000a1003","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT ext_create_my_character('00000000-0000-0000-0000-0000000a2001', 'Intruder')$$,
  '42501', 'You are not a member of this campaign', 'outsiders cannot create characters'
);

SET LOCAL ROLE postgres;
SELECT is((SELECT count(*)::int FROM ext_characters WHERE name = 'Intruder'), 0, 'nothing was created for the outsider');

SELECT * FROM finish();
ROLLBACK;
