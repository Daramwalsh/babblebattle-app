
-- Create a function to clean up old finished games
CREATE OR REPLACE FUNCTION public.cleanup_expired_games()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Delete guesses for old finished games
  DELETE FROM game_guesses WHERE game_id IN (
    SELECT id FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days'
  );

  -- Delete words for old finished games
  DELETE FROM game_words WHERE game_id IN (
    SELECT id FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days'
  );

  -- Delete participants for old finished games
  DELETE FROM game_participants WHERE game_id IN (
    SELECT id FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days'
  );

  -- Delete the games themselves
  DELETE FROM games WHERE status IN ('completed', 'resigned') AND updated_at < now() - interval '7 days';
END;
$$;

-- Schedule cleanup to run daily at 3am UTC
SELECT cron.schedule(
  'cleanup-expired-games',
  '0 3 * * *',
  $$SELECT public.cleanup_expired_games()$$
);
