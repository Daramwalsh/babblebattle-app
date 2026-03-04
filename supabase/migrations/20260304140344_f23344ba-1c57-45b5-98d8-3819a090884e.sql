
-- Trigger function: notify on new chat message (send push to opponent, not the sender)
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
BEGIN
  -- Get sender display name
  SELECT display_name INTO v_sender_name FROM profiles WHERE id = NEW.user_id;

  v_url := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';

  -- Notify all OTHER participants in the game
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
        'message_preview', left(NEW.message, 100)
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

-- Attach trigger to game_messages table
CREATE TRIGGER on_chat_message
  AFTER INSERT ON public.game_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_chat_message();
