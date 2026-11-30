-- Game systems step 2 (DECISIONS.md #53, #54): Cyberpunk RED character sheets
-- (PCs) and stat blocks (NPCs).
--
-- Mirrors the Delta Green sheets (20261118072838_dg_character_sheets.sql):
-- one sheet per character, stored as JSON whose shape is defined by the app
-- (src/features/cpr/sheet/cprModel.ts). The database:
--   * enforces who may read and write, with the same rules as Delta Green
--     sheets (dg_can_read_sheet / dg_can_edit_sheet only look at the
--     character, not at the game);
--   * validates the document (size, numbers 0-1,000,000, text lengths);
--   * calculates the derived values (cpr_derived, exposed through
--     cpr_get_sheet): rules maths is code, never AI;
--   * logs every change for the GM as one 'sheet_edited' history entry.
-- See docs/delta-green/16-cpr-sheet.md and PERMISSIONS.md.
--
-- Reuses the immutable helpers dg__flatten and dg_json_int (pure JSON
-- functions; applied migrations never change).

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------

CREATE TABLE public.cpr_character_sheets (
  character_id UUID PRIMARY KEY REFERENCES public.ext_characters(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX cpr_character_sheets_channel_idx ON public.cpr_character_sheets (channel_id);

ALTER TABLE public.cpr_character_sheets ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 2. Rules maths (Cyberpunk RED core rules): public, pure function
-- ---------------------------------------------------------------------------

-- Derived values from the statistics. NULL where an input is missing.
--   HP max            = 10 + 5 x ((BODY + WILL) / 2, rounded up)
--   Seriously Wounded = HP max / 2, rounded up
--   Death Save        = BODY
--   Humanity max      = EMP x 10
CREATE FUNCTION public.cpr_derived(p_body INTEGER, p_will INTEGER, p_emp INTEGER)
RETURNS TABLE (hp_max INTEGER, seriously_wounded INTEGER, death_save INTEGER, humanity_max INTEGER)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH h AS (
    SELECT CASE WHEN p_body IS NOT NULL AND p_will IS NOT NULL
                THEN 10 + 5 * ceil((p_body + p_will) / 2.0)::integer END AS hp
  )
  SELECT h.hp, ceil(h.hp / 2.0)::integer, p_body, p_emp * 10
  FROM h;
$$;

REVOKE ALL ON FUNCTION public.cpr_derived(INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpr_derived(INTEGER, INTEGER, INTEGER) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Policies and grants (same access as Delta Green sheets)
-- ---------------------------------------------------------------------------

CREATE POLICY "Sheets are readable per character access"
  ON public.cpr_character_sheets FOR SELECT
  USING (dg_can_read_sheet(character_id));

CREATE POLICY "Editors create sheets"
  ON public.cpr_character_sheets FOR INSERT
  WITH CHECK (dg_can_edit_sheet(character_id));

CREATE POLICY "Editors update sheets"
  ON public.cpr_character_sheets FOR UPDATE
  USING (dg_can_edit_sheet(character_id))
  WITH CHECK (dg_can_edit_sheet(character_id));

CREATE POLICY "GM removes sheets"
  ON public.cpr_character_sheets FOR DELETE
  USING (
    is_channel_gm(channel_id)
    AND NOT EXISTS (SELECT 1 FROM public.channels ch WHERE ch.id = channel_id AND ch.is_archived)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cpr_character_sheets TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Triggers: validation, bookkeeping, change log
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.cpr_character_sheets_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bad TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT c.channel_id INTO NEW.channel_id FROM public.ext_characters c WHERE c.id = NEW.character_id;
    IF NEW.channel_id IS NULL THEN
      RAISE EXCEPTION 'Unknown character' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.dg_character_sheets d WHERE d.character_id = NEW.character_id) THEN
      RAISE EXCEPTION 'This character already has a Delta Green sheet' USING ERRCODE = 'P0001';
    END IF;
    NEW.created_at := NOW();
  ELSE
    IF NEW.character_id IS DISTINCT FROM OLD.character_id OR NEW.channel_id IS DISTINCT FROM OLD.channel_id THEN
      RAISE EXCEPTION 'A sheet cannot move to another character' USING ERRCODE = 'P0001';
    END IF;
    NEW.created_at := OLD.created_at;
  END IF;

  IF octet_length(NEW.data::text) > 100000 THEN
    RAISE EXCEPTION 'The sheet is too large' USING ERRCODE = 'P0001';
  END IF;

  -- Eddies can run high, so the limit is wider than on Delta Green sheets.
  SELECT f.path INTO v_bad FROM public.dg__flatten(NEW.data) f
  WHERE f.kind = 'number' AND (f.value::numeric < 0 OR f.value::numeric > 1000000)
  LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Numbers on the sheet must be between 0 and 1,000,000 (%)', v_bad USING ERRCODE = 'P0001';
  END IF;

  SELECT f.path INTO v_bad FROM public.dg__flatten(NEW.data) f
  WHERE f.kind = 'string' AND char_length(f.value) > 4000
  LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Text on the sheet is too long (%; 4000 characters maximum)', v_bad USING ERRCODE = 'P0001';
  END IF;

  NEW.updated_at := NOW();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

CREATE TRIGGER cpr_character_sheets_guard
  BEFORE INSERT OR UPDATE ON public.cpr_character_sheets
  FOR EACH ROW EXECUTE FUNCTION public.cpr_character_sheets_guard();

-- One GM-only history entry per save: created / removed, or the list of
-- changed values (path, from, to), at most 60 of them.
CREATE FUNCTION public.cpr_character_sheets_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_changes JSONB;
  v_count INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.ext_characters WHERE id = OLD.character_id) THEN
      INSERT INTO public.ext_character_events (character_id, channel_id, event_type, details, visibility, actor_id)
      VALUES (OLD.character_id, OLD.channel_id, 'sheet_edited', jsonb_build_object('action', 'removed'), 'gm', auth.uid());
    END IF;
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.ext_character_events (character_id, channel_id, event_type, details, visibility, actor_id)
    VALUES (NEW.character_id, NEW.channel_id, 'sheet_edited', jsonb_build_object('action', 'created'), 'gm', auth.uid());
    RETURN NULL;
  END IF;

  IF NEW.data = OLD.data THEN
    RETURN NULL;
  END IF;

  WITH a AS (SELECT path, value FROM public.dg__flatten(OLD.data)),
       b AS (SELECT path, value FROM public.dg__flatten(NEW.data)),
       d AS (
         SELECT COALESCE(a.path, b.path) AS path, a.value AS old_value, b.value AS new_value
         FROM a FULL OUTER JOIN b ON a.path = b.path
         WHERE a.value IS DISTINCT FROM b.value
       )
  SELECT count(*),
         COALESCE(jsonb_agg(jsonb_build_object('path', path, 'from', LEFT(old_value, 300), 'to', LEFT(new_value, 300))
                            ORDER BY path) FILTER (WHERE rn <= 60), '[]'::jsonb)
  INTO v_count, v_changes
  FROM (SELECT d.*, row_number() OVER (ORDER BY d.path) AS rn FROM d) numbered;

  IF v_count = 0 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.ext_character_events (character_id, channel_id, event_type, details, visibility, actor_id)
  VALUES (NEW.character_id, NEW.channel_id, 'sheet_edited',
          jsonb_build_object('action', 'edited', 'changes', v_changes, 'total', v_count),
          'gm', auth.uid());
  RETURN NULL;
END;
$$;

CREATE TRIGGER cpr_character_sheets_after_change
  AFTER INSERT OR UPDATE OR DELETE ON public.cpr_character_sheets
  FOR EACH ROW EXECUTE FUNCTION public.cpr_character_sheets_after_change();

REVOKE ALL ON FUNCTION public.cpr_character_sheets_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.cpr_character_sheets_after_change() FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Read function with the calculated values
-- ---------------------------------------------------------------------------

-- SECURITY INVOKER: the caller's row-level security applies, so this returns
-- no row for a sheet the caller may not read. (A function, not a view: see
-- CLAUDE.md, "No database views".)
CREATE FUNCTION public.cpr_get_sheet(p_character_id UUID)
RETURNS TABLE (
  character_id UUID,
  data JSONB,
  updated_at TIMESTAMPTZ,
  updated_by UUID,
  hp_max_calc INTEGER,
  seriously_wounded_calc INTEGER,
  death_save_calc INTEGER,
  humanity_max_calc INTEGER
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT s.character_id, s.data, s.updated_at, s.updated_by,
         d.hp_max, d.seriously_wounded, d.death_save, d.humanity_max
  FROM public.cpr_character_sheets s
  CROSS JOIN LATERAL public.cpr_derived(
    public.dg_json_int(s.data #> '{stats,body}'),
    public.dg_json_int(s.data #> '{stats,will}'),
    public.dg_json_int(s.data #> '{stats,emp}')
  ) AS d
  WHERE s.character_id = p_character_id;
$$;

REVOKE ALL ON FUNCTION public.cpr_get_sheet(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpr_get_sheet(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Quick changes from the sheet view (like dg_set_pool)
-- ---------------------------------------------------------------------------

-- Changes one current value without touching the rest of the sheet, so it
-- can't overwrite other edits made in the meantime. Runs with the caller's
-- rights: access rules, validation and the change log apply as for a save.
--   hp, luck, humanity -> <key>.current
--   head_sp, body_sp   -> armor.head.sp / armor.body.sp
CREATE FUNCTION public.cpr_set_value(p_character_id UUID, p_key TEXT, p_value INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_part TEXT;
BEGIN
  IF p_key IN ('hp', 'luck', 'humanity') THEN
    UPDATE public.cpr_character_sheets
    SET data = data || jsonb_build_object(
          p_key,
          CASE WHEN jsonb_typeof(data -> p_key) = 'object' THEN data -> p_key ELSE '{}'::jsonb END
            || jsonb_build_object('current', p_value)
        )
    WHERE character_id = p_character_id;
  ELSIF p_key IN ('head_sp', 'body_sp') THEN
    v_part := split_part(p_key, '_', 1);
    UPDATE public.cpr_character_sheets
    SET data = data || jsonb_build_object(
          'armor',
          CASE WHEN jsonb_typeof(data -> 'armor') = 'object' THEN data -> 'armor' ELSE '{}'::jsonb END
            || jsonb_build_object(
                 v_part,
                 CASE WHEN jsonb_typeof(data -> 'armor' -> v_part) = 'object' THEN data -> 'armor' -> v_part ELSE '{}'::jsonb END
                   || jsonb_build_object('sp', p_value)
               )
        )
    WHERE character_id = p_character_id;
  ELSE
    RAISE EXCEPTION 'Only HP, Luck, Humanity and armour SP can be changed this way' USING ERRCODE = 'P0001';
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can''t change this sheet' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.cpr_set_value(UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpr_set_value(UUID, TEXT, INTEGER) TO authenticated, service_role;
