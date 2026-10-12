CREATE TABLE public.user_suspensions (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  suspended_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.user_suspensions TO authenticated;
GRANT ALL ON public.user_suspensions TO service_role;
ALTER TABLE public.user_suspensions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own suspension, admins see all" ON public.user_suspensions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.is_suspended(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_suspensions WHERE user_id = _user_id)
$$;

-- Server-side resign of a given player (used by suspension)
CREATE OR REPLACE FUNCTION public._force_resign(p_game_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_game games%ROWTYPE;
  v_active_count int;
  v_total_unsolved int;
  v_opponent_id uuid;
  v_next_user_id uuid;
BEGIN
  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL OR v_game.status != 'active' THEN RETURN; END IF;
  SELECT count(*) INTO v_active_count FROM game_participants
    WHERE game_id = p_game_id AND status = 'accepted' AND resigned = false;
  IF v_active_count > 2 THEN
    v_next_user_id := public.next_turn_user_id(p_game_id, p_user_id);
    UPDATE game_participants SET resigned = true WHERE game_id = p_game_id AND user_id = p_user_id;
    IF v_game.current_turn_user_id = p_user_id AND v_next_user_id IS NOT NULL THEN
      UPDATE games SET current_turn_user_id = v_next_user_id, updated_at = now() WHERE id = p_game_id;
    ELSE
      UPDATE games SET updated_at = now() WHERE id = p_game_id;
    END IF;
    RETURN;
  END IF;
  IF v_active_count > 1 THEN
    SELECT COALESCE(SUM(points),0) INTO v_total_unsolved FROM game_words WHERE game_id = p_game_id AND is_solved = false;
    SELECT user_id INTO v_opponent_id FROM game_participants
      WHERE game_id = p_game_id AND user_id != p_user_id AND status = 'accepted' AND resigned = false LIMIT 1;
    IF v_opponent_id IS NOT NULL AND v_total_unsolved > 0 THEN
      UPDATE game_participants SET score = score + v_total_unsolved WHERE game_id = p_game_id AND user_id = v_opponent_id;
    END IF;
  END IF;
  UPDATE game_participants SET resigned = true WHERE game_id = p_game_id AND user_id = p_user_id;
  UPDATE games SET status = 'resigned', updated_at = now() WHERE id = p_game_id;
  PERFORM record_game_stats(p_game_id);
END;
$$;
REVOKE ALL ON FUNCTION public._force_resign(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_suspension(p_user_id uuid, p_suspend boolean, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_count int := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;
  IF NOT p_suspend THEN
    DELETE FROM user_suspensions WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', true);
  END IF;
  IF p_user_id = auth.uid() THEN
    RETURN jsonb_build_object('error', 'cannot_suspend_self');
  END IF;
  IF coalesce(length(trim(p_reason)),0) = 0 THEN
    RETURN jsonb_build_object('error', 'reason_required');
  END IF;
  INSERT INTO user_suspensions (user_id, reason, suspended_by)
  VALUES (p_user_id, left(trim(p_reason), 500), auth.uid())
  ON CONFLICT (user_id) DO UPDATE SET reason = EXCLUDED.reason, suspended_by = EXCLUDED.suspended_by, created_at = now();

  FOR r IN
    SELECT gp.game_id FROM game_participants gp JOIN games g ON g.id = gp.game_id
    WHERE gp.user_id = p_user_id AND gp.status = 'accepted' AND gp.resigned = false AND g.status = 'active'
  LOOP
    PERFORM public._force_resign(r.game_id, p_user_id);
    v_count := v_count + 1;
  END LOOP;

  UPDATE game_participants SET status = 'declined'
    WHERE user_id = p_user_id AND status = 'pending';
  DELETE FROM push_subscriptions WHERE user_id = p_user_id;

  RETURN jsonb_build_object('success', true, 'resigned_games', v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_suspension(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_suspension(uuid, boolean, text) TO authenticated;

-- Block suspended users from creating games, joining, chatting, and adding friends
CREATE POLICY "Suspended users cannot create games" ON public.games AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (NOT public.is_suspended(auth.uid()));
CREATE POLICY "Suspended users cannot join games" ON public.game_participants AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (NOT public.is_suspended(auth.uid()));
CREATE POLICY "Suspended users cannot update participation" ON public.game_participants AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (NOT public.is_suspended(auth.uid()));
CREATE POLICY "Suspended users cannot chat" ON public.game_messages AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (NOT public.is_suspended(auth.uid()));
CREATE POLICY "Suspended users cannot add friends" ON public.friendships AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (NOT public.is_suspended(auth.uid()));