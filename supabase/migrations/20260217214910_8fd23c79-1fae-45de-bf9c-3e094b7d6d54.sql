
-- Drop the OLD overload that has different parameter order
DROP FUNCTION IF EXISTS public.submit_game_guess(uuid, uuid, text);
