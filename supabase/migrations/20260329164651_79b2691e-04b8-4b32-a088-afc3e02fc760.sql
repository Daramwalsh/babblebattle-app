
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
    SELECT g.id, g.current_turn_user_id, g.updated_at AS orig_updated_at
    FROM games g
    WHERE g.status = 'active'
      AND g.updated_at < now() - interval '48 hours'
      AND g.updated_at >= now() - interval '72 hours'
      AND g.last_expiry_warning_at IS NULL
      AND g.current_turn_user_id IS NOT NULL
  LOOP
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

    -- Set warning flag but preserve the original updated_at so expiry timing isn't reset
    UPDATE games
    SET last_expiry_warning_at = now(),
        updated_at = v_game.orig_updated_at
    WHERE id = v_game.id;
  END LOOP;
END;
$function$;
