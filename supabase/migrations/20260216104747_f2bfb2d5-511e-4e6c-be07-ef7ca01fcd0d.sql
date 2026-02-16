
-- Revoke blanket GRANT ALL on all tables
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;

-- Re-apply specific table-level grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.games TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_words TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.game_guesses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friendships TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.invite_links TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
