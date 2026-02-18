-- Revoke blanket anon SELECT on all tables (defense-in-depth)
REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM anon;

-- Re-grant SELECT on player_stats to anon for public leaderboards
GRANT SELECT ON public.player_stats TO anon;