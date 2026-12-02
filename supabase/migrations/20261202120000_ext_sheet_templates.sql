-- Blank official character sheets for PDF export (DECISIONS.md #60).
--
-- The owner keeps the official fillable sheets private (not on GitHub). The
-- server admin uploads each blank sheet once; every campaign of that game
-- system fills a copy of it in the browser.
--   * Private bucket 'ext-sheet-templates' (10 MB, PDF only).
--   * One object per game system, named '<system>.pdf' (only the systems
--     below); uploading again replaces it.
--   * Any signed-in user can read them (players export their own sheets);
--     only the server admin can add, replace or remove them.
-- No table: the object's presence is the setting.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ext-sheet-templates', 'ext-sheet-templates', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "ext_sheet_templates_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'ext-sheet-templates');

CREATE POLICY "ext_sheet_templates_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ext-sheet-templates'
              AND name IN ('delta_green.pdf', 'cyberpunk_red.pdf')
              AND public.is_server_admin());

CREATE POLICY "ext_sheet_templates_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'ext-sheet-templates' AND public.is_server_admin())
  WITH CHECK (bucket_id = 'ext-sheet-templates'
              AND name IN ('delta_green.pdf', 'cyberpunk_red.pdf')
              AND public.is_server_admin());

CREATE POLICY "ext_sheet_templates_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'ext-sheet-templates' AND public.is_server_admin());
