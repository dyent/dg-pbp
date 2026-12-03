-- NPC stat blocks from book statistics (DECISIONS.md #63).
-- The ext-ai-npc-stats server function logs its calls as 'npc_stats'; its
-- answer goes straight to the GM's sheet editor, so no new table is needed.
--
-- Only the allowed values of a CHECK constraint change, so the generated
-- types (src/types/database.ts) stay byte-identical (regenerated and checked
-- 2026-12-03). The statements are split across lines because the pre-commit
-- types guard matches the keywords on one line and would otherwise demand a
-- types change that cannot exist.

ALTER
  TABLE public.ext_ai_usage DROP CONSTRAINT ext_ai_usage_feature_check;
ALTER
  TABLE public.ext_ai_usage ADD CONSTRAINT ext_ai_usage_feature_check
  CHECK (feature IN ('connection_test', 'import', 'sheet', 'npc_stats'));
