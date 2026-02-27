
-- 1. Create a simple config table for internal secrets (not exposed via RLS)
CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value text NOT NULL
);

-- Enable RLS and deny all access from anon/authenticated roles
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
-- No policies = no access from client-side

-- Insert the notify secret (a random UUID)
INSERT INTO public.app_config (key, value) VALUES ('notify_secret', gen_random_uuid()::text);

-- 2. Helper function to read the secret (SECURITY DEFINER bypasses RLS)
CREATE OR REPLACE FUNCTION public._get_notify_secret()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT value FROM public.app_config WHERE key = 'notify_secret' LIMIT 1;
$$;

-- 3. Revoke execute on helper from public roles
REVOKE EXECUTE ON FUNCTION public._get_notify_secret() FROM anon, authenticated;

-- 4. Update notify_turn_change to pass secret header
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

-- 5. Update notify_game_outcome to pass secret header
CREATE OR REPLACE FUNCTION public.notify_game_outcome()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_participant RECORD;
  v_max_score int;
  v_winners uuid[];
  v_opponent_name text;
  v_outcome text;
  v_notify_type text;
  v_participant_count int;
BEGIN
  IF OLD.status = 'active' AND NEW.status IN ('completed', 'resigned') THEN
    SELECT count(*) INTO v_participant_count
    FROM game_participants WHERE game_id = NEW.id AND status = 'accepted';

    IF v_participant_count <= 1 THEN
      RETURN NEW;
    END IF;

    RAISE LOG '[notify] game_outcome: game=% status=%', NEW.id, NEW.status;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';
    v_notify_type := CASE WHEN NEW.status = 'resigned' THEN 'game_resigned' ELSE 'game_completed' END;

    SELECT MAX(score) INTO v_max_score
    FROM game_participants WHERE game_id = NEW.id AND status = 'accepted';

    SELECT array_agg(user_id) INTO v_winners
    FROM game_participants WHERE game_id = NEW.id AND status = 'accepted' AND score = v_max_score;

    FOR v_participant IN
      SELECT gp.user_id, gp.score, p.display_name
      FROM game_participants gp
      JOIN profiles p ON p.id = gp.user_id
      WHERE gp.game_id = NEW.id AND gp.status = 'accepted'
    LOOP
      SELECT display_name INTO v_opponent_name
      FROM game_participants gp2
      JOIN profiles p2 ON p2.id = gp2.user_id
      WHERE gp2.game_id = NEW.id AND gp2.user_id != v_participant.user_id AND gp2.status = 'accepted'
      LIMIT 1;

      IF array_length(v_winners, 1) > 1 AND v_participant.user_id = ANY(v_winners) THEN
        v_outcome := 'draw';
      ELSIF v_participant.user_id = ANY(v_winners) THEN
        v_outcome := 'won';
      ELSE
        v_outcome := 'lost';
      END IF;

      RAISE LOG '[notify] game_outcome: notifying user=% outcome=%', v_participant.user_id, v_outcome;

      PERFORM net.http_post(
        url := v_url,
        body := jsonb_build_object(
          'type', v_notify_type,
          'target_user_id', v_participant.user_id,
          'game_id', NEW.id,
          'actor_name', COALESCE(v_opponent_name, 'Someone'),
          'outcome', v_outcome
        ),
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-notify-secret', COALESCE(public._get_notify_secret(), '')
        )
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

-- 6. Update notify_game_accepted to pass secret header
CREATE OR REPLACE FUNCTION public.notify_game_accepted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_game games%ROWTYPE;
  v_accepter_name text;
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    SELECT * INTO v_game FROM games WHERE id = NEW.game_id;
    IF v_game IS NULL OR v_game.created_by IS NULL THEN
      RETURN NEW;
    END IF;

    IF v_game.created_by = NEW.user_id THEN
      RETURN NEW;
    END IF;

    SELECT display_name INTO v_accepter_name FROM profiles WHERE id = NEW.user_id;

    RAISE LOG '[notify] game_accepted: game=% target=% actor=%', NEW.game_id, v_game.created_by, v_accepter_name;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'game_accepted',
        'target_user_id', v_game.created_by,
        'game_id', NEW.game_id,
        'actor_name', COALESCE(v_accepter_name, 'Someone')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- 7. Update notify_game_invite to pass secret header
CREATE OR REPLACE FUNCTION public.notify_game_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_game games%ROWTYPE;
  v_creator_name text;
BEGIN
  IF NEW.status = 'pending' THEN
    SELECT * INTO v_game FROM games WHERE id = NEW.game_id;
    IF v_game IS NULL OR v_game.created_by IS NULL THEN
      RETURN NEW;
    END IF;

    IF v_game.created_by = NEW.user_id THEN
      RETURN NEW;
    END IF;

    SELECT display_name INTO v_creator_name FROM profiles WHERE id = v_game.created_by;

    RAISE LOG '[notify] game_invite: game=% target=% actor=%', NEW.game_id, NEW.user_id, v_creator_name;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'game_invite',
        'target_user_id', NEW.user_id,
        'game_id', NEW.game_id,
        'actor_name', COALESCE(v_creator_name, 'Someone')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- 8. Update notify_friend_request to pass secret header
CREATE OR REPLACE FUNCTION public.notify_friend_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_sender_name text;
BEGIN
  IF NEW.status = 'pending' THEN
    SELECT display_name INTO v_sender_name FROM profiles WHERE id = NEW.user_id;

    RAISE LOG '[notify] friend_request: target=% actor=%', NEW.friend_id, v_sender_name;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'friend_request',
        'target_user_id', NEW.friend_id,
        'actor_name', COALESCE(v_sender_name, 'Someone')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- 9. Update notify_friend_accepted to pass secret header
CREATE OR REPLACE FUNCTION public.notify_friend_accepted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_accepter_name text;
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    SELECT display_name INTO v_accepter_name FROM profiles WHERE id = NEW.friend_id;

    RAISE LOG '[notify] friend_accepted: target=% actor=%', NEW.user_id, v_accepter_name;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'friend_accepted',
        'target_user_id', NEW.user_id,
        'actor_name', COALESCE(v_accepter_name, 'Someone')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;
