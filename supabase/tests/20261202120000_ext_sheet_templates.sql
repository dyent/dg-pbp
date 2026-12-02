-- Blank official sheets: signed-in users read, only the server admin writes, fixed names only.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);

-- ---- Fixtures (database owner) ----------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-000000be1001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tpladmin@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000be1002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tplplayer@test.com', '', now(), '{}', '{}', now(), now());

-- Only one server admin may exist: make the fixture the one (rolled back at the end).
UPDATE profiles SET server_admin = false WHERE server_admin;
UPDATE profiles SET server_admin = true WHERE id = '00000000-0000-0000-0000-000000be1001';

-- The Storage API sets this before deleting; direct deletes are blocked otherwise.
SELECT set_config('storage.allow_delete_query', 'true', true);

SET LOCAL ROLE authenticated;

-- ===== Server admin ===============================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000be1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000be1001","role":"authenticated"}', true);

SELECT lives_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
    VALUES ('ext-sheet-templates', 'delta_green.pdf', '00000000-0000-0000-0000-000000be1001', '{"mimetype":"application/pdf","size":5000}')$$,
  'Server admin uploads the Delta Green sheet'
);
SELECT throws_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
    VALUES ('ext-sheet-templates', 'other.pdf', '00000000-0000-0000-0000-000000be1001', '{"mimetype":"application/pdf","size":5000}')$$,
  '42501', NULL,
  'Only the known game systems have a sheet'
);
UPDATE storage.objects SET metadata = '{"mimetype":"application/pdf","size":6000}'
  WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf';
SELECT is(
  (SELECT metadata->>'size' FROM storage.objects WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf'),
  '6000',
  'Server admin replaces it'
);

-- ===== Player (any signed-in user) ================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000be1002', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000be1002","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf'),
  1,
  'Players can read the blank sheet (to export their own)'
);
SELECT throws_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
    VALUES ('ext-sheet-templates', 'cyberpunk_red.pdf', '00000000-0000-0000-0000-000000be1002', '{"mimetype":"application/pdf","size":5000}')$$,
  '42501', NULL,
  'Players cannot upload a sheet'
);
UPDATE storage.objects SET metadata = '{"mimetype":"application/pdf","size":1}'
  WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf';
DELETE FROM storage.objects WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf';

-- ===== Anonymous ==================================================================
RESET ROLE;
SET LOCAL ROLE anon;
SELECT is(
  (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'ext-sheet-templates'),
  0,
  'Signed-out visitors see nothing'
);

-- ===== Checks as the database owner =================================================
RESET ROLE;
SELECT is(
  (SELECT metadata->>'size' FROM storage.objects WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf'),
  '6000',
  'Players cannot replace the sheet'
);
SELECT is(
  (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'ext-sheet-templates'),
  1,
  'Players cannot delete the sheet'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000be1001', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000be1001","role":"authenticated"}', true);
DELETE FROM storage.objects WHERE bucket_id = 'ext-sheet-templates' AND name = 'delta_green.pdf';
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'ext-sheet-templates'),
  0,
  'Server admin removes it'
);
SELECT is(
  (SELECT public FROM storage.buckets WHERE id = 'ext-sheet-templates'),
  false,
  'The bucket is private'
);

SELECT * FROM finish();
ROLLBACK;
