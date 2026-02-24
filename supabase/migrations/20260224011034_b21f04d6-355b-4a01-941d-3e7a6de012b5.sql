
-- 1) Notify when someone is invited to a game (INSERT on game_participants with status='pending')
CREATE OR REPLACE FUNCTION public.notify_game_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_service_role_key text;
  v_game games%ROWTYPE;
  v_creator_name text;
BEGIN
  -- Only fire for pending invites (not self-accepted creator)
  IF NEW.status = 'pending' THEN
    SELECT * INTO v_game FROM games WHERE id = NEW.game_id;
    IF v_game IS NULL OR v_game.created_by IS NULL THEN
      RETURN NEW;
    END IF;

    -- Don't notify yourself
    IF v_game.created_by = NEW.user_id THEN
      RETURN NEW;
    END IF;

    SELECT display_name INTO v_creator_name FROM profiles WHERE id = v_game.created_by;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
    LIMIT 1;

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
        'Authorization', 'Bearer ' || v_service_role_key
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER on_game_invite
  AFTER INSERT ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_invite();

-- 2) Notify when someone sends a friend request (INSERT on friendships with status='pending')
CREATE OR REPLACE FUNCTION public.notify_friend_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_service_role_key text;
  v_sender_name text;
BEGIN
  IF NEW.status = 'pending' THEN
    SELECT display_name INTO v_sender_name FROM profiles WHERE id = NEW.user_id;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
    LIMIT 1;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'friend_request',
        'target_user_id', NEW.friend_id,
        'actor_name', COALESCE(v_sender_name, 'Someone')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_service_role_key
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER on_friend_request
  AFTER INSERT ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_request();

-- 3) Notify on game outcome (completed or resigned)
CREATE OR REPLACE FUNCTION public.notify_game_outcome()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_service_role_key text;
  v_participant RECORD;
  v_max_score int;
  v_winners uuid[];
  v_opponent_name text;
  v_outcome text;
  v_notify_type text;
  v_participant_count int;
BEGIN
  -- Only fire when status changes to completed or resigned
  IF OLD.status = 'active' AND NEW.status IN ('completed', 'resigned') THEN
    -- Only notify in multiplayer games
    SELECT count(*) INTO v_participant_count
    FROM game_participants WHERE game_id = NEW.id AND status = 'accepted';

    IF v_participant_count <= 1 THEN
      RETURN NEW;
    END IF;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
    LIMIT 1;

    v_notify_type := CASE WHEN NEW.status = 'resigned' THEN 'game_resigned' ELSE 'game_completed' END;

    -- Find winners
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
      -- Get opponent name for notification body
      SELECT display_name INTO v_opponent_name
      FROM game_participants gp2
      JOIN profiles p2 ON p2.id = gp2.user_id
      WHERE gp2.game_id = NEW.id AND gp2.user_id != v_participant.user_id AND gp2.status = 'accepted'
      LIMIT 1;

      -- Determine outcome for this participant
      IF array_length(v_winners, 1) > 1 AND v_participant.user_id = ANY(v_winners) THEN
        v_outcome := 'draw';
      ELSIF v_participant.user_id = ANY(v_winners) THEN
        v_outcome := 'won';
      ELSE
        v_outcome := 'lost';
      END IF;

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
          'Authorization', 'Bearer ' || v_service_role_key
        )
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER on_game_outcome
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_outcome();
