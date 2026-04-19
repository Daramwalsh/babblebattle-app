-- Update record_game_stats to count solved words via game_words.solved_by_user_id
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
  v_correct_count integer;
BEGIN
  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL OR v_game.stats_recorded = true THEN
    RETURN;
  END IF;

  IF v_game.status NOT IN ('completed', 'resigned') THEN
    RETURN;
  END IF;

  v_caller_id := auth.uid();
  IF v_caller_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM game_participants
      WHERE game_id = p_game_id AND user_id = v_caller_id AND status = 'accepted'
    ) THEN
      RETURN;
    END IF;
  END IF;

  SELECT MAX(score) INTO v_max_score
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  SELECT array_agg(user_id) INTO v_winners
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted' AND score = v_max_score;

  FOR v_participant IN
    SELECT user_id, score FROM game_participants WHERE game_id = p_game_id AND status = 'accepted'
  LOOP
    -- Count every word this participant solved in this game (includes chain-solved)
    SELECT count(*) INTO v_correct_count
    FROM game_words
    WHERE game_id = p_game_id
      AND solved_by_user_id = v_participant.user_id;

    INSERT INTO player_stats (
      user_id, wins, losses, draws, total_points, games_played, best_score, correct_guesses
    )
    VALUES (
      v_participant.user_id,
      CASE WHEN array_length(v_winners, 1) = 1 AND v_participant.user_id = ANY(v_winners) THEN 1 ELSE 0 END,
      CASE WHEN NOT (v_participant.user_id = ANY(v_winners)) THEN 1 ELSE 0 END,
      CASE WHEN array_length(v_winners, 1) > 1 AND v_participant.user_id = ANY(v_winners) THEN 1 ELSE 0 END,
      v_participant.score,
      1,
      v_participant.score,
      COALESCE(v_correct_count, 0)
    )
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

-- Backfill correct_guesses for all players based on game_words.solved_by_user_id
-- across finished games (completed/resigned).
WITH solved_counts AS (
  SELECT gw.solved_by_user_id AS user_id, COUNT(*) AS cnt
  FROM game_words gw
  JOIN games g ON g.id = gw.game_id
  WHERE g.status IN ('completed', 'resigned')
    AND gw.solved_by_user_id IS NOT NULL
  GROUP BY gw.solved_by_user_id
)
UPDATE player_stats ps
SET correct_guesses = sc.cnt,
    updated_at = now()
FROM solved_counts sc
WHERE ps.user_id = sc.user_id;