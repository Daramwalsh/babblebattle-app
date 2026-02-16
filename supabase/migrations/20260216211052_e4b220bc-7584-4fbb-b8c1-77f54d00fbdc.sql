-- Revert REPLICA IDENTITY to DEFAULT for games table
-- With INSERT-only signaling, payload.old is no longer needed
ALTER TABLE public.games REPLICA IDENTITY DEFAULT;