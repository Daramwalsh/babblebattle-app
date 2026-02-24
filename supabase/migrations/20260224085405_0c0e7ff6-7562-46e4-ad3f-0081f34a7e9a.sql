
-- ============================================================
-- Re-create all 6 notification trigger functions WITHOUT vault dependency
-- and re-attach all triggers
-- ============================================================

-- 1) notify_turn_change
CREATE OR REPLACE FUNCTION public.notify_turn_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
BEGIN
  IF OLD.current_turn_user_id IS DISTINCT FROM NEW.current_turn_user_id
     AND NEW.current_turn_user_id IS NOT NULL
     AND NEW.status = 'active' THEN

    RAISE LOG '[notify] turn_change: game=% next=% prev=%', NEW.id, NEW.current_turn_user_id, OLD.current_turn_user_id;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'game_id', NEW.id,
        'next_player_id', NEW.current_turn_user_id,
        'previous_player_id', OLD.current_turn_user_id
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

-- 2) notify_game_outcome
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
        headers := jsonb_build_object('Content-Type', 'application/json')
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

-- 3) notify_game_accepted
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
      headers := jsonb_build_object('Content-Type', 'application/json')
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- 4) notify_game_invite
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
      headers := jsonb_build_object('Content-Type', 'application/json')
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- 5) notify_friend_request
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
      headers := jsonb_build_object('Content-Type', 'application/json')
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- 6) notify_friend_accepted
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
      headers := jsonb_build_object('Content-Type', 'application/json')
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- ============================================================
-- Re-create all triggers
-- ============================================================

DROP TRIGGER IF EXISTS on_turn_change ON public.games;
CREATE TRIGGER on_turn_change
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_turn_change();

DROP TRIGGER IF EXISTS on_game_outcome ON public.games;
CREATE TRIGGER on_game_outcome
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_outcome();

DROP TRIGGER IF EXISTS on_game_accepted ON public.game_participants;
CREATE TRIGGER on_game_accepted
  AFTER UPDATE ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_accepted();

DROP TRIGGER IF EXISTS on_game_invite ON public.game_participants;
CREATE TRIGGER on_game_invite
  AFTER INSERT ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_invite();

DROP TRIGGER IF EXISTS on_friend_request ON public.friendships;
CREATE TRIGGER on_friend_request
  AFTER INSERT ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_request();

DROP TRIGGER IF EXISTS on_friend_accepted ON public.friendships;
CREATE TRIGGER on_friend_accepted
  AFTER UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_accepted();
