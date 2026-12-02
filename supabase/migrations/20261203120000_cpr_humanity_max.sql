-- Cyberpunk RED: a reduction of maximum Humanity (DECISIONS.md #62).
--
-- Some cyberware lowers maximum Humanity, not just current Humanity. The
-- sheet keeps the total reduction in data.humanity.maxReduction; maximum
-- Humanity = EMP x 10 - reduction (never below 0). cpr_derived stays the
-- plain rules maths; cpr_get_sheet applies the reduction, and cpr_set_value
-- learns the key 'humanity_max_reduction' for the quick -/+ on the sheet.

CREATE OR REPLACE FUNCTION public.cpr_get_sheet(p_character_id UUID)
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
         d.hp_max, d.seriously_wounded, d.death_save,
         greatest(0, d.humanity_max - COALESCE(public.dg_json_int(s.data #> '{humanity,maxReduction}'), 0))
  FROM public.cpr_character_sheets s
  CROSS JOIN LATERAL public.cpr_derived(
    public.dg_json_int(s.data #> '{stats,body}'),
    public.dg_json_int(s.data #> '{stats,will}'),
    public.dg_json_int(s.data #> '{stats,emp}')
  ) AS d
  WHERE s.character_id = p_character_id;
$$;

-- Same as before, plus 'humanity_max_reduction' -> humanity.maxReduction.
CREATE OR REPLACE FUNCTION public.cpr_set_value(p_character_id UUID, p_key TEXT, p_value INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_part TEXT;
BEGIN
  IF p_key IN ('hp', 'luck', 'humanity', 'humanity_max_reduction') THEN
    v_part := CASE WHEN p_key = 'humanity_max_reduction' THEN 'humanity' ELSE p_key END;
    UPDATE public.cpr_character_sheets
    SET data = data || jsonb_build_object(
          v_part,
          CASE WHEN jsonb_typeof(data -> v_part) = 'object' THEN data -> v_part ELSE '{}'::jsonb END
            || jsonb_build_object(CASE WHEN p_key = 'humanity_max_reduction' THEN 'maxReduction' ELSE 'current' END, p_value)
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

REVOKE ALL ON FUNCTION public.cpr_get_sheet(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpr_get_sheet(UUID) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.cpr_set_value(UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpr_set_value(UUID, TEXT, INTEGER) TO authenticated, service_role;
