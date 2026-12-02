-- AI reading of scanned or photographed character sheets (DECISIONS.md #61).
--
-- A sheet with no form boxes (a scan, or photos of a paper sheet) can be read
-- by Claude, for the server admin in campaigns they GM, as a fallback for
-- "Import PDF" (#60). One row = one read.
--   * The browser turns photos into a PDF, uploads it to the private
--     'ext-sources' bucket as '<channel>/sheetscan-<uuid>.pdf' and calls the
--     'ext-ai-sheet' server function, which removes the upload when done.
--   * Claude's answer (the official sheet's box names and values) is stored
--     here, never on the character: the GM opens it in the sheet editor and
--     only Save there changes the sheet.
--   * GM only to read; written only by the server function (service role).

CREATE TABLE public.ext_sheet_reads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  character_id UUID NOT NULL REFERENCES public.ext_characters(id) ON DELETE CASCADE,
  system TEXT NOT NULL CHECK (system IN ('delta_green', 'cyberpunk_red')),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  -- { "values": { "<box name>": "text" | true | false }, "notes": ["..."] }
  result JSONB,
  error TEXT CHECK (error IS NULL OR char_length(error) <= 500),
  model TEXT,
  cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX ext_sheet_reads_character_idx ON public.ext_sheet_reads (character_id, created_at DESC);
CREATE INDEX ext_sheet_reads_running_idx ON public.ext_sheet_reads (channel_id) WHERE status = 'running';

ALTER TABLE public.ext_sheet_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "GM reads sheet reads"
  ON public.ext_sheet_reads FOR SELECT TO authenticated
  USING (is_channel_gm(channel_id));

REVOKE ALL ON public.ext_sheet_reads FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ext_sheet_reads TO authenticated;
GRANT ALL ON public.ext_sheet_reads TO service_role;

-- The usage log learns the new feature name.
ALTER TABLE public.ext_ai_usage DROP CONSTRAINT ext_ai_usage_feature_check;
ALTER TABLE public.ext_ai_usage ADD CONSTRAINT ext_ai_usage_feature_check
  CHECK (feature IN ('connection_test', 'import', 'sheet'));
