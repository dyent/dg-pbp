-- Game systems step 5 (DECISIONS.md #57): Clocks.
--
-- A clock is a circle split into segments (4, 6 or 8, or the "split" 6: three
-- quarters plus a quarter cut in three) that the GM fills in to track progress
-- towards something, or empties to count down. It works for any game system.
-- The pictures are the owner's hand-drawn set in public/ext-clocks/.
--
--   filled      segments shaded now (0..segments)
--   direction   'up' fills towards complete; 'down' starts full and empties
--   visibility  'gm' (only the GM sees it) or 'players' (everyone sees it)
--
-- Only the GM creates, changes or removes clocks; players read the shared
-- ones. Changes reach everyone live.

CREATE TABLE public.ext_clocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
  style TEXT NOT NULL DEFAULT 'even' CHECK (style IN ('even', 'split')),
  segments INTEGER NOT NULL CHECK (segments IN (4, 6, 8)),
  filled INTEGER NOT NULL DEFAULT 0,
  direction TEXT NOT NULL DEFAULT 'up' CHECK (direction IN ('up', 'down')),
  visibility TEXT NOT NULL DEFAULT 'gm' CHECK (visibility IN ('gm', 'players')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (filled BETWEEN 0 AND segments),
  CHECK (style = 'even' OR segments = 6)
);

CREATE INDEX ext_clocks_channel_idx ON public.ext_clocks (channel_id, sort_order, created_at);

ALTER TABLE public.ext_clocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "GM sees all clocks; members see shared ones"
  ON public.ext_clocks FOR SELECT TO authenticated
  USING (is_channel_gm(channel_id) OR (visibility = 'players' AND is_channel_member(channel_id)));

CREATE POLICY "GM adds clocks"
  ON public.ext_clocks FOR INSERT TO authenticated
  WITH CHECK (
    is_channel_gm(channel_id)
    AND NOT EXISTS (SELECT 1 FROM public.channels c WHERE c.id = channel_id AND c.is_archived)
  );

CREATE POLICY "GM changes clocks"
  ON public.ext_clocks FOR UPDATE TO authenticated
  USING (is_channel_gm(channel_id) AND NOT EXISTS (SELECT 1 FROM public.channels c WHERE c.id = channel_id AND c.is_archived))
  WITH CHECK (is_channel_gm(channel_id));

CREATE POLICY "GM removes clocks"
  ON public.ext_clocks FOR DELETE TO authenticated
  USING (is_channel_gm(channel_id) AND NOT EXISTS (SELECT 1 FROM public.channels c WHERE c.id = channel_id AND c.is_archived));

REVOKE ALL ON public.ext_clocks FROM anon;
GRANT SELECT, INSERT, DELETE ON public.ext_clocks TO authenticated;
-- The campaign, creator and timestamps are kept by the guard below.
GRANT UPDATE (name, notes, style, segments, filled, direction, visibility, sort_order) ON public.ext_clocks TO authenticated;
GRANT ALL ON public.ext_clocks TO service_role;

-- Bookkeeping: who created it, when it last changed; a clock never moves campaign.
CREATE FUNCTION public.ext_clocks_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.created_at := NOW();
  ELSE
    NEW.channel_id := OLD.channel_id;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.name := trim(NEW.name);
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER ext_clocks_guard
  BEFORE INSERT OR UPDATE ON public.ext_clocks
  FOR EACH ROW EXECUTE FUNCTION public.ext_clocks_guard();

REVOKE ALL ON FUNCTION public.ext_clocks_guard() FROM PUBLIC, anon, authenticated, service_role;

-- Live updates: the app reloads the clocks whenever one changes.
ALTER PUBLICATION supabase_realtime ADD TABLE public.ext_clocks;
