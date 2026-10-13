CREATE TABLE public.match_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid UNIQUE REFERENCES public.games(id) ON DELETE SET NULL,
  player_a_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player_b_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player_a_score integer NOT NULL DEFAULT 0,
  player_b_score integer NOT NULL DEFAULT 0,
  player_a_words integer NOT NULL DEFAULT 0,
  player_b_words integer NOT NULL DEFAULT 0,
  winner_id uuid,
  ended_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.match_history TO authenticated;
GRANT ALL ON public.match_history TO service_role;
ALTER TABLE public.match_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players view own matches" ON public.match_history FOR SELECT TO authenticated
  USING (auth.uid() = player_a_id OR auth.uid() = player_b_id);
CREATE INDEX match_history_pair_idx ON public.match_history (player_a_id, player_b_id);

CREATE OR REPLACE FUNCTION public._record_match_history(p_game_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_ids uuid[]; v_a uuid; v_b uuid; v_sa int; v_sb int; v_wa int; v_wb int; v_ended timestamptz;
BEGIN
  SELECT array_agg(user_id ORDER BY user_id) INTO v_ids
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';
  IF v_ids IS NULL OR array_length(v_ids, 1) <> 2 THEN RETURN; END IF;
  v_a := v_ids[1]; v_b := v_ids[2];
  SELECT score INTO v_sa FROM game_participants WHERE game_id = p_game_id AND user_id = v_a AND status='accepted';
  SELECT score INTO v_sb FROM game_participants WHERE game_id = p_game_id AND user_id = v_b AND status='accepted';
  SELECT count(*) INTO v_wa FROM game_words WHERE game_id = p_game_id AND solved_by_user_id = v_a;
  SELECT count(*) INTO v_wb FROM game_words WHERE game_id = p_game_id AND solved_by_user_id = v_b;
  SELECT updated_at INTO v_ended FROM games WHERE id = p_game_id;
  INSERT INTO match_history (game_id, player_a_id, player_b_id, player_a_score, player_b_score, player_a_words, player_b_words, winner_id, ended_at)
  VALUES (p_game_id, v_a, v_b, COALESCE(v_sa,0), COALESCE(v_sb,0), v_wa, v_wb,
    CASE WHEN COALESCE(v_sa,0) > COALESCE(v_sb,0) THEN v_a WHEN COALESCE(v_sb,0) > COALESCE(v_sa,0) THEN v_b ELSE NULL END,
    COALESCE(v_ended, now()))
  ON CONFLICT (game_id) DO NOTHING;
END; $$;
REVOKE ALL ON FUNCTION public._record_match_history(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_game_stats(p_game_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_game games%ROWTYPE; v_max_score integer; v_winners uuid[]; v_participant RECORD;
  v_caller_id uuid; v_correct_count integer;
BEGIN
  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL THEN RETURN; END IF;
  IF v_game.status NOT IN ('completed', 'resigned') THEN RETURN; END IF;

  v_caller_id := auth.uid();
  IF v_caller_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM game_participants WHERE game_id = p_game_id AND user_id = v_caller_id AND status = 'accepted') THEN
      RETURN;
    END IF;
  END IF;

  PERFORM _record_match_history(p_game_id);

  IF v_game.stats_recorded = true THEN RETURN; END IF;

  SELECT MAX(score) INTO v_max_score FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';
  SELECT array_agg(user_id) INTO v_winners FROM game_participants WHERE game_id = p_game_id AND status = 'accepted' AND score = v_max_score;

  FOR v_participant IN SELECT user_id, score FROM game_participants WHERE game_id = p_game_id AND status = 'accepted'
  LOOP
    SELECT count(*) INTO v_correct_count FROM game_words WHERE game_id = p_game_id AND solved_by_user_id = v_participant.user_id;
    INSERT INTO player_stats (user_id, wins, losses, draws, total_points, games_played, best_score, correct_guesses)
    VALUES (
      v_participant.user_id,
      CASE WHEN array_length(v_winners, 1) = 1 AND v_participant.user_id = ANY(v_winners) THEN 1 ELSE 0 END,
      CASE WHEN NOT (v_participant.user_id = ANY(v_winners)) THEN 1 ELSE 0 END,
      CASE WHEN array_length(v_winners, 1) > 1 AND v_participant.user_id = ANY(v_winners) THEN 1 ELSE 0 END,
      v_participant.score, 1, v_participant.score, COALESCE(v_correct_count, 0))
    ON CONFLICT (user_id) DO UPDATE SET
      wins = player_stats.wins + EXCLUDED.wins,
      losses = player_stats.losses + EXCLUDED.losses,
      draws = player_stats.draws + EXCLUDED.draws,
      total_points = player_stats.total_points + EXCLUDED.total_points,
      games_played = player_stats.games_played + 1,
      best_score = GREATEST(player_stats.best_score, EXCLUDED.best_score),
      correct_guesses = player_stats.correct_guesses + EXCLUDED.correct_guesses;
  END LOOP;

  UPDATE games SET stats_recorded = true WHERE id = p_game_id;
END;
$function$;

DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM games WHERE status IN ('completed','resigned') LOOP
    PERFORM public._record_match_history(r.id);
  END LOOP;
END $$;