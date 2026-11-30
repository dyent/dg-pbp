-- Game systems step 3 (DECISIONS.md #55): rolling from character sheets.
--
-- A click on a sheet asks the database to roll. The database reads the number
-- from the saved sheet (never from the browser), rolls, and posts the result
-- as upstream's own 'dice_roll' chat message in the room the roller is in, so
-- the chat shows it like any other roll. Rules maths is code, never AI.
--
--   dg_roll   Delta Green: d100 against a skill, statistic x5, SAN or Luck,
--             with -40..+40 modifiers; criticals and fumbles; a failed skill
--             roll ticks the skill's improvement box.
--   cpr_roll  Cyberpunk RED: d10 + STAT + skill level (+ modifier, + Luck
--             spent), exploding 10 / imploding 1, optional DV; weapon damage
--             (critical injury on two or more 6s); Death Save.
--
-- Who may roll: whoever may edit the sheet (the GM, or the PC's player while
-- the PC is in play; never in an archived campaign). The GM may roll secretly:
-- the message is a whisper to themselves, which only they (and so only the GM)
-- can read under upstream's message policy.

-- ---------------------------------------------------------------------------
-- 1. Shared: post a sheet roll in the chat (internal, no API access)
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.ext__post_sheet_roll(
  p_character_id UUID,
  p_sub_channel_id UUID,
  p_content TEXT,
  p_success BOOLEAN,
  p_secret BOOLEAN,
  p_notation TEXT,
  p_total INTEGER,
  p_rolls INTEGER[],
  p_modifier INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_channel UUID;
  v_msg UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF is_suspended(v_uid) THEN
    RAISE EXCEPTION 'Account suspended.' USING ERRCODE = '42501';
  END IF;

  SELECT c.channel_id INTO v_channel FROM public.ext_characters c WHERE c.id = p_character_id;
  IF v_channel IS NULL THEN
    RAISE EXCEPTION 'Unknown character' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.channel_members
    WHERE channel_id = v_channel AND user_id = v_uid AND NOT is_blocked
  ) THEN
    RAISE EXCEPTION 'You are not a member of this campaign.' USING ERRCODE = '42501';
  END IF;

  IF p_sub_channel_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sub_channels WHERE id = p_sub_channel_id AND channel_id = v_channel
  ) THEN
    RAISE EXCEPTION 'Room not found in this campaign.' USING ERRCODE = 'P0001';
  END IF;
  IF p_sub_channel_id IS NOT NULL AND NOT can_view_sub_channel(p_sub_channel_id) THEN
    RAISE EXCEPTION 'You can''t post in that room.' USING ERRCODE = '42501';
  END IF;

  IF p_secret AND NOT is_channel_gm(v_channel) THEN
    RAISE EXCEPTION 'Only the GM can roll secretly.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.messages (channel_id, sender_id, type, content, roll_success, sub_channel_id, whisper_to)
  VALUES (v_channel, v_uid, 'dice_roll', p_content, p_success, p_sub_channel_id,
          CASE WHEN p_secret THEN v_uid END)
  RETURNING id INTO v_msg;

  -- Public rolls also go into upstream's roll history (secret ones don't, so
  -- the history can't reveal them).
  IF NOT p_secret THEN
    INSERT INTO public.dice_rolls (message_id, channel_id, roller_id, notation, result, breakdown)
    VALUES (v_msg, v_channel, v_uid, p_notation, p_total,
            jsonb_build_object('rolls', to_jsonb(p_rolls), 'modifier', p_modifier, 'mode', 'sum'));
  END IF;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.ext__post_sheet_roll(UUID, UUID, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER[], INTEGER)
  FROM PUBLIC, anon, authenticated, service_role;

-- Display text from the browser (a skill's name) is only ever shown, never
-- trusted for numbers. Keep it short and on one line.
CREATE FUNCTION public.ext__roll_label(p_label TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT left(regexp_replace(COALESCE(NULLIF(trim(p_label), ''), 'Roll'), '[\r\n*_`\[\]]+', ' ', 'g'), 80);
$$;

REVOKE ALL ON FUNCTION public.ext__roll_label(TEXT) FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Delta Green: d100 roll-under
-- ---------------------------------------------------------------------------

-- Outcome of a d100 roll against a target (1-100 roll; 100 reads as "00").
--   success  roll <= target
--   critical 01, or matching digits (11, 22 ... 99) that succeed
--   fumble   100, or matching digits that fail
CREATE FUNCTION public.dg_roll_outcome(p_roll INTEGER, p_target INTEGER)
RETURNS TABLE (success BOOLEAN, critical BOOLEAN, fumble BOOLEAN)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_roll <= p_target,
         p_roll = 1 OR (p_roll < 100 AND p_roll % 11 = 0 AND p_roll <= p_target),
         p_roll = 100 OR (p_roll % 11 = 0 AND p_roll > p_target);
$$;

REVOKE ALL ON FUNCTION public.dg_roll_outcome(INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dg_roll_outcome(INTEGER, INTEGER) TO authenticated, service_role;

-- p_kind: 'skill' (p_key = skill id on the sheet), 'stat' (p_key = str..cha,
-- target = score x5), 'san' (current SAN), 'luck' (50%).
CREATE FUNCTION public.dg_roll(
  p_character_id UUID,
  p_kind TEXT,
  p_key TEXT DEFAULT NULL,
  p_label TEXT DEFAULT NULL,
  p_modifier INTEGER DEFAULT 0,
  p_secret BOOLEAN DEFAULT false,
  p_sub_channel_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_data JSONB;
  v_name TEXT;
  v_base INTEGER;
  v_target INTEGER;
  v_roll INTEGER;
  v_out RECORD;
  v_result TEXT;
  v_label TEXT := ext__roll_label(p_label);
  v_content TEXT;
  v_msg UUID;
BEGIN
  IF NOT dg_can_edit_sheet(p_character_id) THEN
    RAISE EXCEPTION 'You can''t roll for this character.' USING ERRCODE = '42501';
  END IF;
  IF p_modifier IS NULL OR p_modifier NOT IN (-40, -20, 0, 20, 40) THEN
    RAISE EXCEPTION 'The modifier must be -40, -20, 0, +20 or +40.' USING ERRCODE = 'P0001';
  END IF;

  SELECT s.data, c.name INTO v_data, v_name
  FROM public.dg_character_sheets s JOIN public.ext_characters c ON c.id = s.character_id
  WHERE s.character_id = p_character_id;
  IF v_data IS NULL THEN
    RAISE EXCEPTION 'This character has no sheet.' USING ERRCODE = 'P0001';
  END IF;

  IF p_kind = 'skill' THEN
    v_base := dg_json_int(v_data -> 'skills' -> p_key -> 'value');
  ELSIF p_kind = 'stat' AND p_key IN ('str', 'con', 'dex', 'int', 'pow', 'cha') THEN
    v_base := dg_json_int(v_data -> 'stats' -> p_key -> 'score') * 5;
  ELSIF p_kind = 'san' THEN
    v_base := dg_json_int(v_data -> 'san' -> 'current');
  ELSIF p_kind = 'luck' THEN
    v_base := 50;
  ELSE
    RAISE EXCEPTION 'Unknown kind of roll.' USING ERRCODE = 'P0001';
  END IF;
  IF v_base IS NULL THEN
    RAISE EXCEPTION 'That value isn''t on the sheet yet.' USING ERRCODE = 'P0001';
  END IF;

  v_target := LEAST(GREATEST(v_base + p_modifier, 0), 99);
  v_roll := floor(random() * 100)::integer + 1;
  SELECT * INTO v_out FROM dg_roll_outcome(v_roll, v_target);

  v_result := CASE
    WHEN v_out.critical THEN 'Critical success'
    WHEN v_out.fumble THEN 'Fumble'
    WHEN v_out.success THEN 'Success'
    ELSE 'Failure' END;

  v_content := '**' || v_name || '**: ' || v_label || ' ' || v_base || '%'
    || CASE WHEN p_modifier <> 0 THEN ' ' || CASE WHEN p_modifier > 0 THEN '+' ELSE '' END || p_modifier || ' → ' || v_target || '%' ELSE '' END
    || E'\n\nRolled **' || lpad(CASE WHEN v_roll = 100 THEN '00' ELSE v_roll::text END, 2, '0') || '**: **' || v_result || '**'
    || CASE WHEN p_secret THEN E'\n\n*Secret roll: only the GM sees this.*' ELSE '' END;

  v_msg := ext__post_sheet_roll(p_character_id, p_sub_channel_id, v_content, v_out.success, COALESCE(p_secret, false),
                                '1d100', v_roll, ARRAY[v_roll], 0);

  -- A failed skill roll ticks the skill's box for the improvement roll.
  IF p_kind = 'skill' AND NOT v_out.success AND jsonb_typeof(v_data -> 'skills' -> p_key) = 'object' THEN
    UPDATE public.dg_character_sheets
    SET data = jsonb_set(data, ARRAY['skills', p_key, 'failed'], 'true'::jsonb)
    WHERE character_id = p_character_id
      AND (data -> 'skills' -> p_key ->> 'failed') IS DISTINCT FROM 'true';
  END IF;

  RETURN jsonb_build_object('message_id', v_msg, 'roll', v_roll, 'target', v_target, 'result', v_result,
                            'success', v_out.success);
END;
$$;

REVOKE ALL ON FUNCTION public.dg_roll(UUID, TEXT, TEXT, TEXT, INTEGER, BOOLEAN, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dg_roll(UUID, TEXT, TEXT, TEXT, INTEGER, BOOLEAN, UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Cyberpunk RED: d10 + STAT + skill
-- ---------------------------------------------------------------------------

-- p_kind:
--   'skill'      p_key = skill id on the sheet, p_stat = its linked statistic
--   'stat'       p_stat = the statistic alone
--   'damage'     p_key = weapon number on the sheet (0-based); its damage, e.g. 3d6
--   'death_save' d10 + p_modifier (the Death Save penalty) must be under BODY;
--                a natural 10 always fails
-- p_modifier: -20..+20 for checks, 0..20 penalty for Death Saves.
-- p_luck: Luck points to spend (checks only); taken from "Luck points left".
-- p_dv: optional Difficulty Value; the check succeeds when the total beats it.
CREATE FUNCTION public.cpr_roll(
  p_character_id UUID,
  p_kind TEXT,
  p_key TEXT DEFAULT NULL,
  p_stat TEXT DEFAULT NULL,
  p_label TEXT DEFAULT NULL,
  p_modifier INTEGER DEFAULT 0,
  p_dv INTEGER DEFAULT NULL,
  p_luck INTEGER DEFAULT 0,
  p_secret BOOLEAN DEFAULT false,
  p_sub_channel_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_data JSONB;
  v_name TEXT;
  v_label TEXT := ext__roll_label(p_label);
  v_stat INTEGER;
  v_level INTEGER := 0;
  v_base INTEGER;
  v_luck_left INTEGER;
  v_d1 INTEGER;
  v_d2 INTEGER;
  v_total INTEGER;
  v_success BOOLEAN;
  v_rolls INTEGER[];
  v_dice TEXT;
  v_count INTEGER;
  v_sides INTEGER;
  v_bonus INTEGER;
  v_sixes INTEGER;
  v_i INTEGER;
  v_detail TEXT;
  v_content TEXT;
  v_msg UUID;
  v_notation TEXT;
  v_mod INTEGER := COALESCE(p_modifier, 0);
  v_spend INTEGER := COALESCE(p_luck, 0);
BEGIN
  IF NOT dg_can_edit_sheet(p_character_id) THEN
    RAISE EXCEPTION 'You can''t roll for this character.' USING ERRCODE = '42501';
  END IF;

  SELECT s.data, c.name INTO v_data, v_name
  FROM public.cpr_character_sheets s JOIN public.ext_characters c ON c.id = s.character_id
  WHERE s.character_id = p_character_id;
  IF v_data IS NULL THEN
    RAISE EXCEPTION 'This character has no sheet.' USING ERRCODE = 'P0001';
  END IF;

  IF p_dv IS NOT NULL AND (p_dv < 1 OR p_dv > 99) THEN
    RAISE EXCEPTION 'The DV must be between 1 and 99.' USING ERRCODE = 'P0001';
  END IF;

  -- ---- Checks: d10 + STAT (+ skill level) ----------------------------------
  IF p_kind IN ('skill', 'stat') THEN
    IF v_mod < -20 OR v_mod > 20 THEN
      RAISE EXCEPTION 'The modifier must be between -20 and +20.' USING ERRCODE = 'P0001';
    END IF;
    IF p_stat IS NULL OR p_stat NOT IN ('int', 'ref', 'dex', 'tech', 'cool', 'will', 'luck', 'move', 'body', 'emp') THEN
      RAISE EXCEPTION 'Unknown statistic.' USING ERRCODE = 'P0001';
    END IF;
    v_stat := dg_json_int(v_data -> 'stats' -> p_stat);
    IF v_stat IS NULL THEN
      RAISE EXCEPTION 'That statistic isn''t on the sheet yet.' USING ERRCODE = 'P0001';
    END IF;
    IF p_kind = 'skill' THEN
      IF jsonb_typeof(v_data -> 'skills' -> p_key) <> 'object' OR v_data -> 'skills' -> p_key IS NULL THEN
        RAISE EXCEPTION 'That skill isn''t on the sheet.' USING ERRCODE = 'P0001';
      END IF;
      v_level := COALESCE(dg_json_int(v_data -> 'skills' -> p_key -> 'level'), 0);
    END IF;
    v_base := v_stat + v_level;

    IF v_spend < 0 OR v_spend > 20 THEN
      RAISE EXCEPTION 'Luck to spend must be between 0 and 20.' USING ERRCODE = 'P0001';
    END IF;
    IF v_spend > 0 THEN
      v_luck_left := dg_json_int(v_data -> 'luck' -> 'current');
      IF v_luck_left IS NULL OR v_luck_left < v_spend THEN
        RAISE EXCEPTION 'Not enough Luck points left.' USING ERRCODE = 'P0001';
      END IF;
    END IF;

    v_d1 := floor(random() * 10)::integer + 1;
    v_rolls := ARRAY[v_d1];
    v_total := v_d1;
    v_detail := v_d1::text;
    IF v_d1 = 10 THEN
      v_d2 := floor(random() * 10)::integer + 1;
      v_rolls := v_rolls || v_d2;
      v_total := v_total + v_d2;
      v_detail := '10 + ' || v_d2 || ' (critical success)';
    ELSIF v_d1 = 1 THEN
      v_d2 := floor(random() * 10)::integer + 1;
      v_rolls := v_rolls || v_d2;
      v_total := v_total - v_d2;
      v_detail := '1 − ' || v_d2 || ' (critical failure)';
    END IF;
    v_total := v_total + v_base + v_mod + v_spend;
    v_success := CASE WHEN p_dv IS NOT NULL THEN v_total > p_dv END;

    v_content := '**' || v_name || '**: ' || v_label || ' ('
      || upper(p_stat) || ' ' || v_stat
      || CASE WHEN p_kind = 'skill' THEN ' + ' || v_level ELSE '' END
      || CASE WHEN v_mod <> 0 THEN CASE WHEN v_mod > 0 THEN ' + ' ELSE ' − ' END || abs(v_mod) || ' modifier' ELSE '' END
      || CASE WHEN v_spend > 0 THEN ' + ' || v_spend || ' Luck' ELSE '' END
      || E')\n\nRolled ' || v_detail || ': total **' || v_total || '**'
      || CASE WHEN p_dv IS NOT NULL THEN ' vs DV ' || p_dv || ': **' || CASE WHEN v_success THEN 'Success' ELSE 'Failure' END || '**' ELSE '' END;
    v_notation := '1d10+' || (v_base + v_mod + v_spend);

  -- ---- Weapon damage --------------------------------------------------------
  ELSIF p_kind = 'damage' THEN
    IF p_key IS NULL OR p_key !~ '^\d{1,2}$' THEN
      RAISE EXCEPTION 'Unknown weapon.' USING ERRCODE = 'P0001';
    END IF;
    v_dice := lower(replace(COALESCE(v_data -> 'weapons' -> p_key::int ->> 'damage', ''), ' ', ''));
    IF v_dice !~ '^\d{1,2}d\d{1,3}([+-]\d{1,3})?$' THEN
      RAISE EXCEPTION 'Give the weapon a damage like 3d6 first.' USING ERRCODE = 'P0001';
    END IF;
    v_count := split_part(v_dice, 'd', 1)::int;
    v_sides := substring(v_dice FROM 'd(\d+)')::int;
    v_bonus := COALESCE(substring(v_dice FROM '([+-]\d+)$')::int, 0);
    IF v_count < 1 OR v_count > 20 OR v_sides < 2 THEN
      RAISE EXCEPTION 'Give the weapon a damage like 3d6 first.' USING ERRCODE = 'P0001';
    END IF;
    v_rolls := '{}';
    FOR v_i IN 1..v_count LOOP
      v_rolls := v_rolls || (floor(random() * v_sides)::integer + 1);
    END LOOP;
    v_total := (SELECT sum(x) FROM unnest(v_rolls) x)::int + v_bonus;
    v_sixes := CASE WHEN v_sides = 6 THEN (SELECT count(*) FROM unnest(v_rolls) x WHERE x = 6)::int ELSE 0 END;
    v_content := '**' || v_name || '**: ' || v_label || ' damage (' || v_dice || E')\n\nRolled '
      || array_to_string(v_rolls, ', ') || CASE WHEN v_bonus <> 0 THEN ' ' || CASE WHEN v_bonus > 0 THEN '+' ELSE '' END || v_bonus ELSE '' END
      || ': **' || v_total || '** damage'
      || CASE WHEN v_sixes >= 2 THEN E'\n\n**Critical injury!** (two or more 6s)' ELSE '' END;
    v_notation := v_dice;
    v_mod := v_bonus;

  -- ---- Death Save -----------------------------------------------------------
  ELSIF p_kind = 'death_save' THEN
    IF v_mod < 0 OR v_mod > 20 THEN
      RAISE EXCEPTION 'The Death Save penalty must be between 0 and 20.' USING ERRCODE = 'P0001';
    END IF;
    v_stat := dg_json_int(v_data -> 'stats' -> 'body');
    IF v_stat IS NULL THEN
      RAISE EXCEPTION 'BODY isn''t on the sheet yet.' USING ERRCODE = 'P0001';
    END IF;
    v_d1 := floor(random() * 10)::integer + 1;
    v_rolls := ARRAY[v_d1];
    v_total := v_d1 + v_mod;
    v_success := v_d1 <> 10 AND v_total < v_stat;
    v_content := '**' || v_name || '**: Death Save (under BODY ' || v_stat
      || CASE WHEN v_mod > 0 THEN ', penalty +' || v_mod ELSE '' END
      || E')\n\nRolled ' || v_d1 || CASE WHEN v_mod > 0 THEN ' + ' || v_mod || ' = ' || v_total ELSE '' END
      || ': **' || CASE WHEN v_success THEN 'Survives' ELSE 'Fails' END || '**'
      || CASE WHEN v_d1 = 10 THEN ' (a 10 always fails)' ELSE '' END;
    v_notation := '1d10+' || v_mod;
  ELSE
    RAISE EXCEPTION 'Unknown kind of roll.' USING ERRCODE = 'P0001';
  END IF;

  IF p_secret THEN
    v_content := v_content || E'\n\n*Secret roll: only the GM sees this.*';
  END IF;

  v_msg := ext__post_sheet_roll(p_character_id, p_sub_channel_id, v_content, v_success, COALESCE(p_secret, false),
                                v_notation, v_total, v_rolls, v_mod);

  IF v_spend > 0 THEN
    UPDATE public.cpr_character_sheets
    SET data = jsonb_set(data, '{luck,current}', to_jsonb(v_luck_left - v_spend))
    WHERE character_id = p_character_id;
  END IF;

  RETURN jsonb_build_object('message_id', v_msg, 'total', v_total, 'rolls', to_jsonb(v_rolls), 'success', v_success);
END;
$$;

REVOKE ALL ON FUNCTION public.cpr_roll(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, BOOLEAN, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpr_roll(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, BOOLEAN, UUID) TO authenticated, service_role;
