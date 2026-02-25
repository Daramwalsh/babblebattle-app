
-- Drop and recreate the turn change trigger with enhanced function
DROP TRIGGER IF EXISTS on_turn_change ON public.games;

-- Enhanced notify_turn_change to include last guess and opponent name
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
  IF OLD.current_turn_user_id IS DISTINCT FROM NEW.current_turn_user_id
     AND NEW.current_turn_user_id IS NOT NULL
     AND NEW.status = 'active' THEN

    RAISE LOG '[notify] turn_change: game=% next=% prev=%', NEW.id, NEW.current_turn_user_id, OLD.current_turn_user_id;

    -- Get last guess details from previous player
    SELECT gg.guess, gg.is_correct, gg.word_id
    INTO v_last_guess, v_last_is_correct, v_last_word_id
    FROM game_guesses gg
    WHERE gg.game_id = NEW.id AND gg.user_id = OLD.current_turn_user_id
    ORDER BY gg.created_at DESC
    LIMIT 1;

    -- If the guess solved a word, get word details
    IF v_last_is_correct AND v_last_word_id IS NOT NULL THEN
      SELECT gw.word, gw.points INTO v_last_word, v_last_points
      FROM game_words gw WHERE gw.id = v_last_word_id;
    END IF;

    -- Get actor (previous player) name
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
        'Content-Type', 'application/json'
      )
    );

    RAISE LOG '[notify] turn_change: HTTP request sent';
  END IF;

  RETURN NEW;
END;
$function$;

-- Recreate the trigger
CREATE TRIGGER on_turn_change
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_turn_change();
