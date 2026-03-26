
-- 1. Add last_expiry_warning_at column to games
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS last_expiry_warning_at timestamptz DEFAULT NULL;

-- 2. Update expire_stale_games to use 72 hours instead of 48
CREATE OR REPLACE FUNCTION public.expire_stale_games()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_game RECORD;
  v_winner_id uuid;
  v_max_score int;
BEGIN
  FOR v_game IN
    SELECT id FROM games
    WHERE status = 'active'
    AND updated_at < now() - interval '72 hours'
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
$function$;

-- 3. Create warn_expiring_games function
CREATE OR REPLACE FUNCTION public.warn_expiring_games()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_game RECORD;
  v_opponent_name text;
  v_url text;
BEGIN
  v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

  FOR v_game IN
    SELECT g.id, g.current_turn_user_id
    FROM games g
    WHERE g.status = 'active'
      AND g.updated_at < now() - interval '48 hours'
      AND g.updated_at >= now() - interval '72 hours'
      AND g.last_expiry_warning_at IS NULL
      AND g.current_turn_user_id IS NOT NULL
  LOOP
    -- Get opponent name
    SELECT p.display_name INTO v_opponent_name
    FROM game_participants gp
    JOIN profiles p ON p.id = gp.user_id
    WHERE gp.game_id = v_game.id
      AND gp.user_id != v_game.current_turn_user_id
      AND gp.status = 'accepted'
    LIMIT 1;

    RAISE LOG '[notify] expiry_warning: game=% target=%', v_game.id, v_game.current_turn_user_id;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'game_expiry_warning',
        'target_user_id', v_game.current_turn_user_id,
        'game_id', v_game.id,
        'actor_name', COALESCE(v_opponent_name, 'your opponent')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );

    UPDATE games SET last_expiry_warning_at = now() WHERE id = v_game.id;
  END LOOP;
END;
$function$;
