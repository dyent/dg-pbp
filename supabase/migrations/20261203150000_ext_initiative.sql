-- Initiative tracker (DECISIONS.md #62): any game, per room, only while in use.
--
--   * ext_initiative: one row per room (main room = sub_channel_id NULL) while
--     initiative is running there: round and whose turn it is.
--   * ext_initiative_entries: the order. An entry is a character (rolled from
--     its sheet) or just a name with a number (GM).
--   * ext_initiative_settings: the dice for games without their own rule
--     (default 1d20). Cyberpunk RED rolls 1d10 + REF; Delta Green uses DEX.
--   * Everyone who can see the room reads its tracker (live, via Realtime).
--     Every change goes through the functions below: players roll for the
--     characters they may roll for; the GM runs everything else.
--   * Rolls (not Delta Green's DEX) are posted in the room as dice messages.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.ext_initiative_settings (
  channel_id UUID PRIMARY KEY REFERENCES public.channels(id) ON DELETE CASCADE,
  dice TEXT NOT NULL DEFAULT '1d20' CHECK (dice ~ '^[1-9]d([2-9]|[1-9][0-9]{1,2})$'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ext_initiative (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  sub_channel_id UUID REFERENCES public.sub_channels(id) ON DELETE CASCADE,
  round INTEGER NOT NULL DEFAULT 0 CHECK (round BETWEEN 0 AND 9999),
  current_entry_id UUID,
  started_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ext_initiative_one_per_room UNIQUE NULLS NOT DISTINCT (channel_id, sub_channel_id)
);

CREATE TABLE public.ext_initiative_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  initiative_id UUID NOT NULL REFERENCES public.ext_initiative(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  character_id UUID REFERENCES public.ext_characters(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  value INTEGER NOT NULL CHECK (value BETWEEN -99 AND 999),
  -- Breaks ties (REF or DEX); 0 for set numbers.
  tiebreak INTEGER NOT NULL DEFAULT 0 CHECK (tiebreak BETWEEN -99 AND 999),
  -- How the number came about, e.g. "d10 7 + REF 6"; NULL for set numbers.
  detail TEXT CHECK (detail IS NULL OR char_length(detail) <= 200),
  sort_order INTEGER NOT NULL DEFAULT 0,
  added_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ext_initiative_entries_order_idx ON public.ext_initiative_entries (initiative_id, sort_order);
CREATE UNIQUE INDEX ext_initiative_entries_character_idx ON public.ext_initiative_entries (initiative_id, character_id) WHERE character_id IS NOT NULL;

ALTER TABLE public.ext_initiative
  ADD CONSTRAINT ext_initiative_current_fk FOREIGN KEY (current_entry_id) REFERENCES public.ext_initiative_entries(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 2. Reading: whoever can see the room
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.ext_can_see_room(p_channel_id UUID, p_sub_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT is_channel_member(p_channel_id)
     AND (p_sub_channel_id IS NULL OR can_view_sub_channel(p_sub_channel_id));
$$;

-- Policies run as the caller, so this needs EXECUTE (hence one underscore).
REVOKE ALL ON FUNCTION public.ext_can_see_room(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ext_can_see_room(UUID, UUID) TO authenticated, service_role;

ALTER TABLE public.ext_initiative_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ext_initiative ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ext_initiative_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read the initiative dice"
  ON public.ext_initiative_settings FOR SELECT TO authenticated
  USING (is_channel_member(channel_id));

CREATE POLICY "Room viewers read its initiative"
  ON public.ext_initiative FOR SELECT TO authenticated
  USING (ext_can_see_room(channel_id, sub_channel_id));

CREATE POLICY "Room viewers read its initiative order"
  ON public.ext_initiative_entries FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.ext_initiative i
    WHERE i.id = initiative_id AND ext_can_see_room(i.channel_id, i.sub_channel_id)
  ));

REVOKE ALL ON public.ext_initiative_settings, public.ext_initiative, public.ext_initiative_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ext_initiative_settings, public.ext_initiative, public.ext_initiative_entries TO authenticated;
GRANT ALL ON public.ext_initiative_settings, public.ext_initiative, public.ext_initiative_entries TO service_role;

-- Full row identity so live "removed" events can be filtered by campaign.
ALTER TABLE public.ext_initiative REPLICA IDENTITY FULL;
ALTER TABLE public.ext_initiative_entries REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ext_initiative;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ext_initiative_entries;

-- ---------------------------------------------------------------------------
-- 3. Internal helpers
-- ---------------------------------------------------------------------------

-- The room's tracker, checked: caller can see the room, campaign not archived,
-- and (p_gm) the caller is its GM. Creates it when p_create.
CREATE FUNCTION public.ext__initiative_for(p_channel_id UUID, p_sub_channel_id UUID, p_gm BOOLEAN, p_create BOOLEAN)
RETURNS public.ext_initiative
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.ext_initiative;
BEGIN
  IF auth.uid() IS NULL OR NOT ext_can_see_room(p_channel_id, p_sub_channel_id) THEN
    RAISE EXCEPTION 'You can''t see that room.' USING ERRCODE = '42501';
  END IF;
  IF p_sub_channel_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sub_channels WHERE id = p_sub_channel_id AND channel_id = p_channel_id
  ) THEN
    RAISE EXCEPTION 'Room not found in this campaign.' USING ERRCODE = 'P0001';
  END IF;
  IF p_gm AND NOT is_channel_gm(p_channel_id) THEN
    RAISE EXCEPTION 'Only the GM can do that.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.channels WHERE id = p_channel_id AND is_archived) THEN
    RAISE EXCEPTION 'This campaign is archived.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO r FROM public.ext_initiative
  WHERE channel_id = p_channel_id AND sub_channel_id IS NOT DISTINCT FROM p_sub_channel_id;
  IF r.id IS NULL AND p_create THEN
    INSERT INTO public.ext_initiative (channel_id, sub_channel_id, started_by)
    VALUES (p_channel_id, p_sub_channel_id, auth.uid())
    ON CONFLICT ON CONSTRAINT ext_initiative_one_per_room DO NOTHING;
    SELECT * INTO r FROM public.ext_initiative
    WHERE channel_id = p_channel_id AND sub_channel_id IS NOT DISTINCT FROM p_sub_channel_id;
  END IF;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Initiative isn''t running in this room.' USING ERRCODE = 'P0001';
  END IF;
  RETURN r;
END;
$$;

-- The tracker an entry belongs to, checked as above (GM only).
CREATE FUNCTION public.ext__initiative_of_entry(p_entry_id UUID)
RETURNS public.ext_initiative
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_channel UUID;
  v_sub UUID;
BEGIN
  SELECT i.channel_id, i.sub_channel_id INTO v_channel, v_sub
  FROM public.ext_initiative_entries e JOIN public.ext_initiative i ON i.id = e.initiative_id
  WHERE e.id = p_entry_id;
  IF v_channel IS NULL THEN
    RAISE EXCEPTION 'That entry was not found.' USING ERRCODE = 'P0001';
  END IF;
  RETURN ext__initiative_for(v_channel, v_sub, true, false);
END;
$$;

-- Puts one entry where its number belongs, leaving the others (and any
-- manual moves among them) in their order; then numbers the list 1, 2, 3…
CREATE FUNCTION public.ext__initiative_place(p_entry_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e public.ext_initiative_entries;
  v_pos INTEGER;
BEGIN
  SELECT * INTO e FROM public.ext_initiative_entries WHERE id = p_entry_id;
  WITH ordered AS (
    SELECT id, row_number() OVER (ORDER BY sort_order, created_at) * 2 AS pos
    FROM public.ext_initiative_entries
    WHERE initiative_id = e.initiative_id AND id <> e.id
  )
  UPDATE public.ext_initiative_entries x SET sort_order = o.pos FROM ordered o WHERE x.id = o.id;

  SELECT min(sort_order) INTO v_pos FROM public.ext_initiative_entries
  WHERE initiative_id = e.initiative_id AND id <> e.id
    AND (value < e.value OR (value = e.value AND tiebreak < e.tiebreak));
  UPDATE public.ext_initiative_entries
  SET sort_order = COALESCE(v_pos - 1, (SELECT COALESCE(max(sort_order), 0) + 1 FROM public.ext_initiative_entries WHERE initiative_id = e.initiative_id AND id <> e.id))
  WHERE id = e.id;

  WITH ordered AS (
    SELECT id, row_number() OVER (ORDER BY sort_order, created_at) AS pos
    FROM public.ext_initiative_entries WHERE initiative_id = e.initiative_id
  )
  UPDATE public.ext_initiative_entries x SET sort_order = o.pos FROM ordered o WHERE x.id = o.id;
END;
$$;

-- A roll posted in the room like any dice roll (and kept in the roll history).
CREATE FUNCTION public.ext__post_initiative_roll(
  p_channel_id UUID, p_sub_channel_id UUID, p_content TEXT, p_notation TEXT, p_total INTEGER, p_rolls INTEGER[], p_modifier INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_msg UUID;
BEGIN
  INSERT INTO public.messages (channel_id, sender_id, type, content, sub_channel_id)
  VALUES (p_channel_id, auth.uid(), 'dice_roll', p_content, p_sub_channel_id)
  RETURNING id INTO v_msg;
  INSERT INTO public.dice_rolls (message_id, channel_id, roller_id, notation, result, breakdown)
  VALUES (v_msg, p_channel_id, auth.uid(), p_notation, p_total,
          jsonb_build_object('rolls', to_jsonb(p_rolls), 'modifier', p_modifier, 'mode', 'sum'));
  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.ext__initiative_for(UUID, UUID, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ext__initiative_of_entry(UUID) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ext__initiative_place(UUID) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ext__post_initiative_roll(UUID, UUID, TEXT, TEXT, INTEGER, INTEGER[], INTEGER) FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Functions for the app
-- ---------------------------------------------------------------------------

-- GM: start initiative in a room (no-op when it is already running). Returns its id.
CREATE FUNCTION public.ext_start_initiative(p_channel_id UUID, p_sub_channel_id UUID DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (ext__initiative_for(p_channel_id, p_sub_channel_id, true, true)).id;
END;
$$;

-- Roll initiative into the room's tracker (starting it if needed).
--   * With a character: the GM, or whoever may roll for that character
--     (same rule as sheet rolls). Rolling again replaces its number.
--   * Without one (a name only): GM only.
-- Cyberpunk RED: 1d10 + REF (from the sheet) + bonus. Delta Green: DEX score,
-- no roll. Other games: the campaign's dice + bonus.
CREATE FUNCTION public.ext_roll_initiative(
  p_channel_id UUID,
  p_sub_channel_id UUID DEFAULT NULL,
  p_character_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_bonus INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_init public.ext_initiative;
  v_system TEXT;
  v_name TEXT;
  v_bonus INTEGER := COALESCE(p_bonus, 0);
  v_stat INTEGER;
  v_dice TEXT;
  v_count INTEGER;
  v_sides INTEGER;
  v_rolls INTEGER[] := '{}';
  v_sum INTEGER := 0;
  v_value INTEGER;
  v_tiebreak INTEGER := 0;
  v_detail TEXT;
  v_notation TEXT;
  v_entry UUID;
  v_i INTEGER;
BEGIN
  IF v_bonus < -20 OR v_bonus > 20 THEN
    RAISE EXCEPTION 'The bonus must be between -20 and +20.' USING ERRCODE = 'P0001';
  END IF;
  SELECT game_system INTO v_system FROM public.channels WHERE id = p_channel_id;

  IF p_character_id IS NOT NULL THEN
    SELECT name INTO v_name FROM public.ext_characters WHERE id = p_character_id AND channel_id = p_channel_id;
    IF v_name IS NULL THEN
      RAISE EXCEPTION 'Unknown character' USING ERRCODE = 'P0001';
    END IF;
    IF NOT is_channel_gm(p_channel_id) AND NOT dg_can_edit_sheet(p_character_id) THEN
      RAISE EXCEPTION 'You can''t roll for this character.' USING ERRCODE = '42501';
    END IF;
    v_init := ext__initiative_for(p_channel_id, p_sub_channel_id, false, true);
  ELSE
    v_name := left(regexp_replace(btrim(COALESCE(p_name, '')), '[\r\n*_`\[\]]+', ' ', 'g'), 80);
    IF v_name = '' THEN
      RAISE EXCEPTION 'Give a name.' USING ERRCODE = 'P0001';
    END IF;
    v_init := ext__initiative_for(p_channel_id, p_sub_channel_id, true, true);
  END IF;

  IF v_system = 'delta_green' THEN
    v_stat := dg_json_int((SELECT data FROM public.dg_character_sheets WHERE character_id = p_character_id) #> '{stats,dex,score}');
    IF v_stat IS NULL THEN
      RAISE EXCEPTION 'Delta Green initiative uses DEX: this needs a character with DEX on its sheet (or add a set number).' USING ERRCODE = 'P0001';
    END IF;
    v_value := v_stat + v_bonus;
    v_tiebreak := v_stat;
    v_detail := 'DEX ' || v_stat || CASE WHEN v_bonus <> 0 THEN CASE WHEN v_bonus > 0 THEN ' + ' ELSE ' − ' END || abs(v_bonus) ELSE '' END;
  ELSE
    IF v_system = 'cyberpunk_red' THEN
      v_count := 1;
      v_sides := 10;
      v_stat := dg_json_int((SELECT data FROM public.cpr_character_sheets WHERE character_id = p_character_id) #> '{stats,ref}');
    ELSE
      SELECT dice INTO v_dice FROM public.ext_initiative_settings WHERE channel_id = p_channel_id;
      v_dice := COALESCE(v_dice, '1d20');
      v_count := split_part(v_dice, 'd', 1)::integer;
      v_sides := split_part(v_dice, 'd', 2)::integer;
    END IF;
    FOR v_i IN 1..v_count LOOP
      v_rolls := v_rolls || (floor(random() * v_sides)::integer + 1);
    END LOOP;
    SELECT sum(x) INTO v_sum FROM unnest(v_rolls) x;
    v_value := v_sum + COALESCE(v_stat, 0) + v_bonus;
    v_tiebreak := COALESCE(v_stat, 0);
    v_detail := v_count || 'd' || v_sides || ' ' || array_to_string(v_rolls, ', ')
      || CASE WHEN v_stat IS NOT NULL THEN ' + REF ' || v_stat ELSE '' END
      || CASE WHEN v_bonus <> 0 THEN CASE WHEN v_bonus > 0 THEN ' + ' ELSE ' − ' END || abs(v_bonus) ELSE '' END;
    v_notation := v_count || 'd' || v_sides || CASE WHEN COALESCE(v_stat, 0) + v_bonus <> 0 THEN '+' || (COALESCE(v_stat, 0) + v_bonus) ELSE '' END;
  END IF;

  IF p_character_id IS NOT NULL THEN
    SELECT id INTO v_entry FROM public.ext_initiative_entries WHERE initiative_id = v_init.id AND character_id = p_character_id;
  END IF;
  IF v_entry IS NULL THEN
    INSERT INTO public.ext_initiative_entries (initiative_id, channel_id, character_id, name, value, tiebreak, detail, added_by)
    VALUES (v_init.id, p_channel_id, p_character_id, v_name, v_value, v_tiebreak, v_detail, auth.uid())
    RETURNING id INTO v_entry;
  ELSE
    UPDATE public.ext_initiative_entries SET value = v_value, tiebreak = v_tiebreak, detail = v_detail, name = v_name WHERE id = v_entry;
  END IF;
  PERFORM ext__initiative_place(v_entry);

  IF v_notation IS NOT NULL THEN
    PERFORM ext__post_initiative_roll(
      p_channel_id, p_sub_channel_id,
      '**' || v_name || E'**: Initiative (' || v_detail || E')\n\nRolled: **' || v_value || '**',
      v_notation, v_value, v_rolls, COALESCE(v_stat, 0) + v_bonus);
  END IF;

  RETURN jsonb_build_object('entry_id', v_entry, 'value', v_value, 'detail', v_detail);
END;
$$;

-- GM: add a name (and optionally its character) with a set number.
CREATE FUNCTION public.ext_add_initiative_entry(
  p_channel_id UUID, p_sub_channel_id UUID, p_name TEXT, p_value INTEGER, p_character_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_init public.ext_initiative := ext__initiative_for(p_channel_id, p_sub_channel_id, true, true);
  v_name TEXT := left(regexp_replace(btrim(COALESCE(p_name, '')), '[\r\n]+', ' ', 'g'), 80);
  v_entry UUID;
BEGIN
  IF p_character_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(v_name, ''), name) INTO v_name FROM public.ext_characters WHERE id = p_character_id AND channel_id = p_channel_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unknown character' USING ERRCODE = 'P0001';
    END IF;
    SELECT id INTO v_entry FROM public.ext_initiative_entries WHERE initiative_id = v_init.id AND character_id = p_character_id;
  END IF;
  IF COALESCE(v_name, '') = '' THEN
    RAISE EXCEPTION 'Give a name.' USING ERRCODE = 'P0001';
  END IF;
  IF p_value IS NULL OR p_value < -99 OR p_value > 999 THEN
    RAISE EXCEPTION 'The number must be between -99 and 999.' USING ERRCODE = 'P0001';
  END IF;
  IF v_entry IS NULL THEN
    INSERT INTO public.ext_initiative_entries (initiative_id, channel_id, character_id, name, value, added_by)
    VALUES (v_init.id, p_channel_id, p_character_id, v_name, p_value, auth.uid())
    RETURNING id INTO v_entry;
  ELSE
    UPDATE public.ext_initiative_entries SET name = v_name, value = p_value, tiebreak = 0, detail = NULL WHERE id = v_entry;
  END IF;
  PERFORM ext__initiative_place(v_entry);
  RETURN v_entry;
END;
$$;

-- GM: change an entry's name or number (it moves to where the number belongs).
CREATE FUNCTION public.ext_update_initiative_entry(p_entry_id UUID, p_name TEXT, p_value INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := left(regexp_replace(btrim(COALESCE(p_name, '')), '[\r\n]+', ' ', 'g'), 80);
  v_old INTEGER;
BEGIN
  PERFORM ext__initiative_of_entry(p_entry_id);
  IF v_name = '' THEN
    RAISE EXCEPTION 'Give a name.' USING ERRCODE = 'P0001';
  END IF;
  IF p_value IS NULL OR p_value < -99 OR p_value > 999 THEN
    RAISE EXCEPTION 'The number must be between -99 and 999.' USING ERRCODE = 'P0001';
  END IF;
  SELECT value INTO v_old FROM public.ext_initiative_entries WHERE id = p_entry_id;
  UPDATE public.ext_initiative_entries
  SET name = v_name, value = p_value,
      detail = CASE WHEN p_value = v_old THEN detail ELSE NULL END
  WHERE id = p_entry_id;
  IF p_value <> v_old THEN
    PERFORM ext__initiative_place(p_entry_id);
  END IF;
END;
$$;

-- GM: move an entry one place up (-1) or down (+1), e.g. to settle a tie.
CREATE FUNCTION public.ext_move_initiative_entry(p_entry_id UUID, p_direction INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e public.ext_initiative_entries;
  v_other UUID;
  v_other_order INTEGER;
BEGIN
  PERFORM ext__initiative_of_entry(p_entry_id);
  IF p_direction NOT IN (-1, 1) THEN
    RAISE EXCEPTION 'Move up (-1) or down (1).' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO e FROM public.ext_initiative_entries WHERE id = p_entry_id;
  SELECT id, sort_order INTO v_other, v_other_order FROM public.ext_initiative_entries
  WHERE initiative_id = e.initiative_id
    AND CASE WHEN p_direction < 0 THEN sort_order < e.sort_order ELSE sort_order > e.sort_order END
  ORDER BY CASE WHEN p_direction < 0 THEN -sort_order ELSE sort_order END
  LIMIT 1;
  IF v_other IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.ext_initiative_entries SET sort_order = v_other_order WHERE id = e.id;
  UPDATE public.ext_initiative_entries SET sort_order = e.sort_order WHERE id = v_other;
END;
$$;

-- GM: remove an entry. If it was its turn, the turn passes to the next one.
CREATE FUNCTION public.ext_remove_initiative_entry(p_entry_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_init public.ext_initiative := ext__initiative_of_entry(p_entry_id);
  v_order INTEGER;
  v_next UUID;
BEGIN
  IF v_init.current_entry_id = p_entry_id THEN
    SELECT sort_order INTO v_order FROM public.ext_initiative_entries WHERE id = p_entry_id;
    SELECT id INTO v_next FROM public.ext_initiative_entries
    WHERE initiative_id = v_init.id AND id <> p_entry_id
    ORDER BY (sort_order < v_order), sort_order
    LIMIT 1;
    UPDATE public.ext_initiative SET current_entry_id = v_next WHERE id = v_init.id;
  END IF;
  DELETE FROM public.ext_initiative_entries WHERE id = p_entry_id;
END;
$$;

-- GM: next turn. The first press starts round 1; after the last entry a new round starts.
CREATE FUNCTION public.ext_next_initiative_turn(p_channel_id UUID, p_sub_channel_id UUID DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_init public.ext_initiative := ext__initiative_for(p_channel_id, p_sub_channel_id, true, false);
  v_order INTEGER;
  v_next UUID;
  v_first UUID;
BEGIN
  SELECT id INTO v_first FROM public.ext_initiative_entries WHERE initiative_id = v_init.id ORDER BY sort_order LIMIT 1;
  IF v_first IS NULL THEN
    RAISE EXCEPTION 'Nobody is in the initiative order yet.' USING ERRCODE = 'P0001';
  END IF;
  IF v_init.current_entry_id IS NULL THEN
    UPDATE public.ext_initiative SET current_entry_id = v_first, round = greatest(round, 1) WHERE id = v_init.id;
    RETURN;
  END IF;
  SELECT sort_order INTO v_order FROM public.ext_initiative_entries WHERE id = v_init.current_entry_id;
  SELECT id INTO v_next FROM public.ext_initiative_entries
  WHERE initiative_id = v_init.id AND sort_order > v_order ORDER BY sort_order LIMIT 1;
  IF v_next IS NULL THEN
    UPDATE public.ext_initiative SET current_entry_id = v_first, round = round + 1 WHERE id = v_init.id;
  ELSE
    UPDATE public.ext_initiative SET current_entry_id = v_next WHERE id = v_init.id;
  END IF;
END;
$$;

-- GM: end initiative in a room (the tracker and its order are removed).
CREATE FUNCTION public.ext_end_initiative(p_channel_id UUID, p_sub_channel_id UUID DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- Looked up once: checked inside the DELETE it would run again per row.
  v_id UUID := (ext__initiative_for(p_channel_id, p_sub_channel_id, true, false)).id;
BEGIN
  DELETE FROM public.ext_initiative WHERE id = v_id;
END;
$$;

-- GM: the dice for games without their own initiative rule (e.g. '1d20', '2d6').
CREATE FUNCTION public.ext_set_initiative_dice(p_channel_id UUID, p_dice TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_channel_gm(p_channel_id) THEN
    RAISE EXCEPTION 'Only the GM can do that.' USING ERRCODE = '42501';
  END IF;
  IF p_dice IS NULL OR lower(btrim(p_dice)) !~ '^[1-9]d([2-9]|[1-9][0-9]{1,2})$' THEN
    RAISE EXCEPTION 'Dice like 1d20 or 2d6, please.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ext_initiative_settings (channel_id, dice) VALUES (p_channel_id, lower(btrim(p_dice)))
  ON CONFLICT (channel_id) DO UPDATE SET dice = EXCLUDED.dice, updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.ext_start_initiative(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_roll_initiative(UUID, UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_add_initiative_entry(UUID, UUID, TEXT, INTEGER, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_update_initiative_entry(UUID, TEXT, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_move_initiative_entry(UUID, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_remove_initiative_entry(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_next_initiative_turn(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_end_initiative(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ext_set_initiative_dice(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ext_start_initiative(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_roll_initiative(UUID, UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_add_initiative_entry(UUID, UUID, TEXT, INTEGER, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_update_initiative_entry(UUID, TEXT, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_move_initiative_entry(UUID, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_remove_initiative_entry(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_next_initiative_turn(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_end_initiative(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext_set_initiative_dice(UUID, TEXT) TO authenticated, service_role;
