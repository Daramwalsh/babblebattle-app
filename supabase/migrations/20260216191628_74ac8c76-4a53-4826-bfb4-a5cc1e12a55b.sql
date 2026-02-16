
CREATE OR REPLACE FUNCTION public.record_game_stats(p_game_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_game games%ROWTYPE;
  v_max_score integer;
  v_winners uuid[];
  v_participant RECORD;
  v_caller_id uuid;
  v_is_internal boolean;
BEGIN
  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL OR v_game.stats_recorded = true THEN
    RETURN;
  END IF;

  -- Only allow recording stats for completed or resigned games
  IF v_game.status NOT IN ('completed', 'resigned') THEN
    RETURN;
  END IF;

  -- Check caller is a participant (unless called internally by another SECURITY DEFINER function where auth.uid() is null)
  v_caller_id := auth.uid();
  IF v_caller_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM game_participants
      WHERE game_id = p_game_id AND user_id = v_caller_id AND status = 'accepted'
    ) THEN
      RETURN;
    END IF;
  END IF;

  -- Find max score
  SELECT MAX(score) INTO v_max_score
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  -- Find all winners (could be a draw)
  SELECT array_agg(user_id) INTO v_winners
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted' AND score = v_max_score;

  FOR v_participant IN
    SELECT user_id, score FROM game_participants WHERE game_id = p_game_id AND status = 'accepted'
  LOOP
    INSERT INTO player_stats (user_id, wins, losses, draws, total_points, games_played)
    VALUES (
      v_participant.user_id,
      CASE WHEN array_length(v_winners, 1) = 1 AND v_participant.user_id = ANY(v_winners) THEN 1 ELSE 0 END,
      CASE WHEN NOT (v_participant.user_id = ANY(v_winners)) THEN 1 ELSE 0 END,
      CASE WHEN array_length(v_winners, 1) > 1 AND v_participant.user_id = ANY(v_winners) THEN 1 ELSE 0 END,
      v_participant.score,
      1
    )
    ON CONFLICT (user_id) DO UPDATE SET
      wins = player_stats.wins + EXCLUDED.wins,
      losses = player_stats.losses + EXCLUDED.losses,
      draws = player_stats.draws + EXCLUDED.draws,
      total_points = player_stats.total_points + EXCLUDED.total_points,
      games_played = player_stats.games_played + 1;
  END LOOP;

  UPDATE games SET stats_recorded = true WHERE id = p_game_id;
END;
$function$;
