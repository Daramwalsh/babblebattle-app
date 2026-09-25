CREATE OR REPLACE FUNCTION public.theme_players_used(p_theme_id uuid, p_user_ids uuid[])
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT gp.user_id), '{}')
  FROM game_participants gp JOIN games g ON g.id = gp.game_id
  WHERE g.theme_id = p_theme_id AND gp.user_id = ANY(p_user_ids) AND gp.status <> 'declined';
$$;
REVOKE EXECUTE ON FUNCTION public.theme_players_used(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.theme_players_used(uuid, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_theme_once()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_theme uuid;
BEGIN
  SELECT theme_id INTO v_theme FROM games WHERE id = NEW.game_id;
  IF v_theme IS NULL OR NEW.status = 'declined' THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM game_participants gp JOIN games g ON g.id = gp.game_id
    WHERE g.theme_id = v_theme AND gp.user_id = NEW.user_id
      AND gp.game_id <> NEW.game_id AND gp.status <> 'declined'
  ) THEN
    RAISE EXCEPTION 'theme_already_played' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_theme_once_trg ON public.game_participants;
CREATE TRIGGER enforce_theme_once_trg BEFORE INSERT OR UPDATE OF status ON public.game_participants
FOR EACH ROW EXECUTE FUNCTION public.enforce_theme_once();