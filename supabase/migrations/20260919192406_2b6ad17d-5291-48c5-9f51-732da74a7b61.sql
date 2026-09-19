CREATE OR REPLACE FUNCTION public.notify_chat_message()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_sender_name text;
  v_recipient RECORD;
  v_decoded_message text;
  v_preview text;
BEGIN
  -- Get sender display name
  SELECT display_name INTO v_sender_name FROM profiles WHERE id = NEW.user_id;

  -- Decode the base64-encoded message for the notification preview
  BEGIN
    v_decoded_message := convert_from(decode(NEW.message, 'base64'), 'UTF8');
  EXCEPTION WHEN OTHERS THEN
    v_decoded_message := 'New message';
  END;

  -- GIF messages are stored as "[gif]<url>" — never leak the URL into the
  -- notification preview.
  IF v_decoded_message LIKE '[gif]%' THEN
    v_preview := 'Sent a GIF';
  ELSE
    v_preview := left(v_decoded_message, 100);
  END IF;

  v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

  FOR v_recipient IN
    SELECT user_id FROM game_participants
    WHERE game_id = NEW.game_id AND user_id != NEW.user_id AND status = 'accepted'
  LOOP
    RAISE LOG '[notify] chat_message: game=% target=% actor=%', NEW.game_id, v_recipient.user_id, v_sender_name;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', 'chat_message',
        'target_user_id', v_recipient.user_id,
        'game_id', NEW.game_id,
        'actor_name', COALESCE(v_sender_name, 'Someone'),
        'message_preview', v_preview
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', COALESCE(public._get_notify_secret(), '')
      )
    );
  END LOOP;

  RETURN NEW;
END;
$function$;