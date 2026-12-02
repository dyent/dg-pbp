-- Players create their own characters (DECISIONS.md #59).
--
-- Until now only the GM could add characters and hand a PC to a player. A
-- player may now create a PC for themselves at any time (owner decision):
--   * it belongs to them and is in play straight away;
--   * it is Active if they have no active PC yet, so they start posting as it;
--     otherwise it waits in Reserve ('backup') and their current character
--     stays active. The existing limits (one active PC, three in Reserve; see
--     20261119103000_ext_one_active_character.sql) and the posting hand-over
--     are applied by the ext_characters_active_rules trigger as usual;
--   * like any new character it starts hidden from the other players until
--     the GM reveals it, and the GM sees it (and who made it) in the
--     Characters panel and can edit, retire or delete it as usual.
-- Everything else about characters stays GM-only.

CREATE FUNCTION public.ext_create_my_character(p_channel_id UUID, p_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_member public.channel_members%ROWTYPE;
  v_name TEXT := btrim(COALESCE(p_name, ''));
  v_status TEXT;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR is_suspended(v_uid) THEN
    RAISE EXCEPTION 'You can''t create characters' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_member FROM public.channel_members
  WHERE channel_id = p_channel_id AND user_id = v_uid;
  IF v_member.id IS NULL OR v_member.is_blocked THEN
    RAISE EXCEPTION 'You are not a member of this campaign' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.channels WHERE id = p_channel_id AND is_archived) THEN
    RAISE EXCEPTION 'This campaign is archived' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(v_name) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'A character needs a name of 1-100 characters' USING ERRCODE = 'P0001';
  END IF;

  -- Lock the membership row so two quick creations can't both become active.
  PERFORM 1 FROM public.channel_members WHERE id = v_member.id FOR UPDATE;
  v_status := CASE WHEN EXISTS (
    SELECT 1 FROM public.ext_characters
    WHERE channel_id = p_channel_id AND kind = 'pc' AND in_play AND owner_id = v_uid AND status = 'active'
  ) THEN 'backup' ELSE 'active' END;

  PERFORM set_config('ext.allow_role_change', 'on', true);
  INSERT INTO public.ext_characters (channel_id, kind, name, created_by, owner_id, in_play, status)
  VALUES (p_channel_id, 'pc', v_name, v_uid, v_uid, true, v_status)
  RETURNING id INTO v_id;
  PERFORM set_config('ext.allow_role_change', 'off', true);

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ext_create_my_character(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ext_create_my_character(UUID, TEXT) TO authenticated, service_role;
