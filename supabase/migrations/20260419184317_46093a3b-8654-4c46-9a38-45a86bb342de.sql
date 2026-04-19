-- Add richer stat columns
ALTER TABLE public.player_stats
  ADD COLUMN IF NOT EXISTS best_score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS correct_guesses integer NOT NULL DEFAULT 0;

-- Update record_game_stats to also track best_score and correct_guesses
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
    -- Count this participant's correct guesses (excluding chain-solved auto-completions)
    SELECT count(*) INTO v_correct_count
    FROM game_guesses
    WHERE game_id = p_game_id
      AND user_id = v_participant.user_id
      AND is_correct = true
      AND is_chain_solved = false;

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

-- Backfill best_score from existing finished games
UPDATE public.player_stats ps
SET best_score = sub.max_score
FROM (
  SELECT gp.user_id, MAX(gp.score) AS max_score
  FROM public.game_participants gp
  JOIN public.games g ON g.id = gp.game_id
  WHERE g.status IN ('completed','resigned')
    AND g.stats_recorded = true
    AND gp.status = 'accepted'
  GROUP BY gp.user_id
) sub
WHERE ps.user_id = sub.user_id
  AND sub.max_score > ps.best_score;

-- Backfill correct_guesses from existing finished games
UPDATE public.player_stats ps
SET correct_guesses = sub.cnt
FROM (
  SELECT gg.user_id, count(*)::int AS cnt
  FROM public.game_guesses gg
  JOIN public.games g ON g.id = gg.game_id
  WHERE g.status IN ('completed','resigned')
    AND g.stats_recorded = true
    AND gg.is_correct = true
    AND gg.is_chain_solved = false
  GROUP BY gg.user_id
) sub
WHERE ps.user_id = sub.user_id;
