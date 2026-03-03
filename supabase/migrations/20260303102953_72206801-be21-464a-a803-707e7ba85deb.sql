
-- Add 'declined' to the games status check constraint
ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_status_check;
ALTER TABLE public.games ADD CONSTRAINT games_status_check CHECK (status IN ('waiting', 'active', 'completed', 'resigned', 'declined'));
