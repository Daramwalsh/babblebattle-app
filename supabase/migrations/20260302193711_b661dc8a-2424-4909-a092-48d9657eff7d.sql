
-- Fix notify_turn_change: skip when game just became active (initial turn assignment)
CREATE OR REPLACE FUNCTION public.notify_turn_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_last_guess text;
  v_last_is_correct boolean;
  v_last_word_id uuid;
  v_last_word text;
  v_last_points int;
  v_actor_name text;
BEGIN
  -- Only fire for active→active turn changes, not waiting→active activation
  IF OLD.current_turn_user_id IS DISTINCT FROM NEW.current_turn_user_id
     AND NEW.current_turn_user_id IS NOT NULL
     AND NEW.status = 'active'
     AND OLD.status = 'active'
     AND OLD.current_turn_user_id IS NOT NULL THEN

    RAISE LOG '[notify] turn_change: game=% next=% prev=%', NEW.id, NEW.current_turn_user_id, OLD.current_turn_user_id;

    SELECT gg.guess, gg.is_correct, gg.word_id
    INTO v_last_guess, v_last_is_correct, v_last_word_id
    FROM game_guesses gg
    WHERE gg.game_id = NEW.id AND gg.user_id = OLD.current_turn_user_id
    ORDER BY gg.created_at DESC
    LIMIT 1;

    IF v_last_is_correct AND v_last_word_id IS NOT NULL THEN
      SELECT gw.word, gw.points INTO v_last_word, v_last_points
      FROM game_words gw WHERE gw.id = v_last_word_id;
    END IF;

    SELECT display_name INTO v_actor_name
    FROM profiles WHERE id = OLD.current_turn_user_id;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'game_id', NEW.id,
        'next_player_id', NEW.current_turn_user_id,
        'previous_player_id', OLD.current_turn_user_id,
        'actor_name', COALESCE(v_actor_name, 'Someone'),
        'last_guess', v_last_guess,
        'last_guess_correct', COALESCE(v_last_is_correct, false),
        'last_word', v_last_word,
        'last_points', v_last_points
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );

    RAISE LOG '[notify] turn_change: HTTP request sent';
  END IF;

  RETURN NEW;
END;
$function$;
