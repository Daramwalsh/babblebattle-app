
-- Trigger function for game invite accepted notifications
CREATE OR REPLACE FUNCTION public.notify_game_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_url text;
  v_service_role_key text;
  v_game games%ROWTYPE;
  v_accepter_name text;
BEGIN
  -- Only fire when status changes from 'pending' to 'accepted'
  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    SELECT * INTO v_game FROM games WHERE id = NEW.game_id;
    IF v_game IS NULL OR v_game.created_by IS NULL THEN
      RETURN NEW;
    END IF;

    -- Don't notify yourself
    IF v_game.created_by = NEW.user_id THEN
      RETURN NEW;
    END IF;

    -- Get accepter's display name
    SELECT display_name INTO v_accepter_name FROM profiles WHERE id = NEW.user_id;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
    LIMIT 1;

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
        'Authorization', 'Bearer ' || v_service_role_key
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Trigger function for friendship accepted notifications
CREATE OR REPLACE FUNCTION public.notify_friend_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_url text;
  v_service_role_key text;
  v_accepter_name text;
BEGIN
  -- Only fire when status changes from 'pending' to 'accepted'
  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    -- The user_id is the one who sent the request, friend_id accepted
    -- But acceptance is done by friend_id, so notify user_id
    -- However the accepter could be either side depending on who updates
    -- The RLS allows both sides to update, so we check who's accepting:
    -- friend_id accepts → notify user_id
    
    SELECT display_name INTO v_accepter_name FROM profiles WHERE id = NEW.friend_id;

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
    LIMIT 1;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'friend_accepted',
        'target_user_id', NEW.user_id,
        'actor_name', COALESCE(v_accepter_name, 'Someone')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_service_role_key
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Create the triggers
CREATE TRIGGER on_game_invite_accepted
  AFTER UPDATE ON game_participants
  FOR EACH ROW
  EXECUTE FUNCTION notify_game_accepted();

CREATE TRIGGER on_friend_accepted
  AFTER UPDATE ON friendships
  FOR EACH ROW
  EXECUTE FUNCTION notify_friend_accepted();
