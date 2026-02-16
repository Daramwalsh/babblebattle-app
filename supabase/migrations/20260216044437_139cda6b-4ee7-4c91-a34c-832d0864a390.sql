
-- Grant table permissions to authenticated users
GRANT SELECT, INSERT, UPDATE, DELETE ON public.games TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_words TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.game_guesses TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.friendships TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.invite_links TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;

-- Also grant to anon for profiles SELECT
GRANT SELECT ON public.profiles TO anon;
