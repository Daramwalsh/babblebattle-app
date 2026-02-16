
-- Create a function to auto-expire games that haven't been played in 48 hours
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
    -- Find the participant with the highest score
    SELECT user_id, score INTO v_winner_id, v_max_score
    FROM game_participants 
    WHERE game_id = v_game.id AND status = 'accepted'
    ORDER BY score DESC
    LIMIT 1;

    -- Award remaining unsolved word points to the winner
    IF v_winner_id IS NOT NULL THEN
      UPDATE game_participants 
      SET score = score + COALESCE((
        SELECT SUM(points) FROM game_words 
        WHERE game_id = v_game.id AND is_solved = false
      ), 0)
      WHERE game_id = v_game.id AND user_id = v_winner_id;
    END IF;

    -- Mark game as completed (expired)
    UPDATE games SET status = 'completed' WHERE id = v_game.id;
  END LOOP;
END;
$$;

-- Enable pg_cron extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- Schedule the function to run every 15 minutes
SELECT cron.schedule(
  'expire-stale-games',
  '*/15 * * * *',
  $$SELECT public.expire_stale_games()$$
);
