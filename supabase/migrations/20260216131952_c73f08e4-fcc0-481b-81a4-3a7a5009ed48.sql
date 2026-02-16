
-- Create player_stats table
CREATE TABLE public.player_stats (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  draws integer NOT NULL DEFAULT 0,
  total_points integer NOT NULL DEFAULT 0,
  games_played integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.player_stats ENABLE ROW LEVEL SECURITY;

-- Anyone can view stats (for leaderboards)
CREATE POLICY "Anyone can view player stats"
  ON public.player_stats FOR SELECT
  USING (true);

-- Only system (via SECURITY DEFINER functions) can modify stats
-- No direct INSERT/UPDATE/DELETE policies for users

-- Trigger for updated_at
CREATE TRIGGER update_player_stats_updated_at
  BEFORE UPDATE ON public.player_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Function to record stats for a completed game
CREATE OR REPLACE FUNCTION public.record_game_stats(p_game_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_game games%ROWTYPE;
  v_max_score integer;
  v_winners uuid[];
  v_participant RECORD;
BEGIN
  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL OR v_game.stats_recorded = true THEN
    RETURN;
  END IF;

  -- Find max score
  SELECT MAX(score) INTO v_max_score
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  -- Find all winners (could be a draw)
  SELECT array_agg(user_id) INTO v_winners
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted' AND score = v_max_score;

  -- Count participants with max score to detect draws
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
$$;

-- Update submit_game_guess to record stats when game completes
CREATE OR REPLACE FUNCTION public.submit_game_guess(p_game_id uuid, p_word_id uuid, p_guess text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
  v_word game_words%ROWTYPE;
  v_game games%ROWTYPE;
  v_is_correct boolean;
  v_feedback jsonb;
  v_participant_count int;
  v_next_user_id uuid;
BEGIN
  IF p_guess IS NULL OR length(p_guess) > 20 OR p_guess !~ '^[a-zA-Z]+$' THEN
    RETURN jsonb_build_object('error', 'invalid_input');
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL THEN
    RETURN jsonb_build_object('error', 'game_not_found');
  END IF;

  SELECT * INTO v_word FROM game_words WHERE id = p_word_id AND game_id = p_game_id;
  IF v_word IS NULL THEN
    RETURN jsonb_build_object('error', 'word_not_found');
  END IF;

  IF length(p_guess) != length(v_word.word) THEN
    RETURN jsonb_build_object('error', 'invalid_guess_length');
  END IF;

  v_is_correct := upper(p_guess) = upper(v_word.word);

  v_feedback := '[]'::jsonb;
  FOR i IN 1..length(p_guess) LOOP
    IF upper(substring(p_guess from i for 1)) = upper(substring(v_word.word from i for 1)) THEN
      v_feedback := v_feedback || '"correct"'::jsonb;
    ELSIF position(upper(substring(p_guess from i for 1)) in upper(v_word.word)) > 0 THEN
      v_feedback := v_feedback || '"present"'::jsonb;
    ELSE
      v_feedback := v_feedback || '"absent"'::jsonb;
    END IF;
  END LOOP;

  INSERT INTO game_guesses (game_id, word_id, user_id, guess, feedback, is_correct)
  VALUES (p_game_id, p_word_id, v_user_id, p_guess, v_feedback, v_is_correct);

  IF v_is_correct THEN
    UPDATE game_words SET is_solved = true, solved_by_user_id = v_user_id WHERE id = p_word_id;
    UPDATE game_participants SET score = score + v_word.points WHERE game_id = p_game_id AND user_id = v_user_id;
  END IF;

  SELECT count(*) INTO v_participant_count FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';
  IF v_participant_count > 1 THEN
    SELECT user_id INTO v_next_user_id FROM game_participants
      WHERE game_id = p_game_id AND user_id != v_user_id AND status = 'accepted' LIMIT 1;
    IF v_next_user_id IS NOT NULL THEN
      UPDATE games SET current_turn_user_id = v_next_user_id WHERE id = p_game_id;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM game_words WHERE game_id = p_game_id AND is_solved = false) THEN
    UPDATE games SET status = 'completed' WHERE id = p_game_id;
    -- Record stats when game completes naturally
    PERFORM record_game_stats(p_game_id);
  END IF;

  RETURN jsonb_build_object('is_correct', v_is_correct, 'points', v_word.points);
END;
$$;

-- Update expire_stale_games to record stats
CREATE OR REPLACE FUNCTION public.expire_stale_games()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_game RECORD;
  v_winner_id uuid;
  v_max_score int;
BEGIN
  FOR v_game IN
    SELECT id FROM games
    WHERE status = 'active'
    AND updated_at < now() - interval '48 hours'
  LOOP
    SELECT user_id, score INTO v_winner_id, v_max_score
    FROM game_participants
    WHERE game_id = v_game.id AND status = 'accepted'
    ORDER BY score DESC LIMIT 1;

    IF v_winner_id IS NOT NULL THEN
      UPDATE game_participants
      SET score = score + COALESCE((
        SELECT SUM(points) FROM game_words
        WHERE game_id = v_game.id AND is_solved = false
      ), 0)
      WHERE game_id = v_game.id AND user_id = v_winner_id;
    END IF;

    UPDATE games SET status = 'completed' WHERE id = v_game.id;
    PERFORM record_game_stats(v_game.id);
  END LOOP;
END;
$$;

-- Update cleanup to record stats for any unrecorded games before deleting
CREATE OR REPLACE FUNCTION public.cleanup_expired_games()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_game_id uuid;
BEGIN
  -- Record stats for any games that weren't recorded yet
  FOR v_game_id IN
    SELECT id FROM games
    WHERE status IN ('completed', 'resigned')
    AND stats_recorded = false
    AND updated_at < now() - interval '7 days'
  LOOP
    PERFORM record_game_stats(v_game_id);
  END LOOP;

  -- Now delete old game data
  DELETE FROM game_guesses WHERE game_id IN (
    SELECT id FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days'
  );
  DELETE FROM game_words WHERE game_id IN (
    SELECT id FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days'
  );
  DELETE FROM game_participants WHERE game_id IN (
    SELECT id FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days'
  );
  DELETE FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days';
END;
$$;
