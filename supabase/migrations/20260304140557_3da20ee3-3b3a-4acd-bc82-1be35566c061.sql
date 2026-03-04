
-- Server-side validation trigger for game_messages
-- Sanitizes and validates messages before insertion
CREATE OR REPLACE FUNCTION public.validate_game_message()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
DECLARE
  v_clean text;
BEGIN
  -- Reject NULL or empty messages
  IF NEW.message IS NULL OR length(trim(NEW.message)) = 0 THEN
    RAISE EXCEPTION 'Message cannot be empty';
  END IF;

  -- Strip leading/trailing whitespace
  v_clean := trim(NEW.message);

  -- Enforce max length (500 chars)
  IF length(v_clean) > 500 THEN
    v_clean := left(v_clean, 500);
  END IF;

  -- Strip any HTML tags to prevent stored XSS
  v_clean := regexp_replace(v_clean, '<[^>]*>', '', 'g');

  -- Remove null bytes and other control characters (keep newlines, tabs)
  v_clean := regexp_replace(v_clean, E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g');

  -- Re-check after sanitization
  IF length(trim(v_clean)) = 0 THEN
    RAISE EXCEPTION 'Message contains no valid content';
  END IF;

  -- Base64-encode the sanitized message for storage
  NEW.message := encode(convert_to(v_clean, 'UTF8'), 'base64');

  RETURN NEW;
END;
$function$;

CREATE TRIGGER validate_message_before_insert
  BEFORE INSERT ON public.game_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_game_message();
