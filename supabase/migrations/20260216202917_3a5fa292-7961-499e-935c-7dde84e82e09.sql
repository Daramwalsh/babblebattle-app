CREATE OR REPLACE FUNCTION public.notify_turn_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_service_role_key text;
BEGIN
  IF OLD.current_turn_user_id IS DISTINCT FROM NEW.current_turn_user_id
     AND NEW.current_turn_user_id IS NOT NULL
     AND NEW.status = 'active' THEN

    v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

    SELECT decrypted_secret INTO v_service_role_key
    FROM vault.decrypted_secrets
    WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
    LIMIT 1;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'game_id', NEW.id,
        'next_player_id', NEW.current_turn_user_id,
        'previous_player_id', OLD.current_turn_user_id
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