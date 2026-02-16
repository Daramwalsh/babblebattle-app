
-- Fix game_participants policies to be permissive
DROP POLICY "Users can insert themselves as participants" ON public.game_participants;
CREATE POLICY "Users can insert themselves as participants" ON public.game_participants FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY "Users can view participants in their games" ON public.game_participants;
CREATE POLICY "Users can view participants in their games" ON public.game_participants FOR SELECT TO authenticated USING (user_id = auth.uid() OR is_user_in_game(game_id, auth.uid()));

DROP POLICY "System can update participant scores" ON public.game_participants;
CREATE POLICY "System can update participant scores" ON public.game_participants FOR UPDATE TO authenticated USING (is_user_in_game(game_id, auth.uid()));

DROP POLICY "Users can delete their participations" ON public.game_participants;
CREATE POLICY "Users can delete their participations" ON public.game_participants FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM game_participants gp WHERE gp.game_id = game_participants.game_id AND gp.user_id = auth.uid()));

-- Fix game_words policies
DROP POLICY "System can insert words" ON public.game_words;
CREATE POLICY "System can insert words" ON public.game_words FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_words.game_id AND game_participants.user_id = auth.uid()));

DROP POLICY "Users can view words in their games" ON public.game_words;
CREATE POLICY "Users can view words in their games" ON public.game_words FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_words.game_id AND game_participants.user_id = auth.uid()));

DROP POLICY "Users can update words in their games" ON public.game_words;
CREATE POLICY "Users can update words in their games" ON public.game_words FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_words.game_id AND game_participants.user_id = auth.uid()));

DROP POLICY "Users can delete words in their games" ON public.game_words;
CREATE POLICY "Users can delete words in their games" ON public.game_words FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_words.game_id AND game_participants.user_id = auth.uid()));

-- Fix game_guesses policies
DROP POLICY "Users can insert their own guesses" ON public.game_guesses;
CREATE POLICY "Users can insert their own guesses" ON public.game_guesses FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY "Users can view guesses in their games" ON public.game_guesses;
CREATE POLICY "Users can view guesses in their games" ON public.game_guesses FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_guesses.game_id AND game_participants.user_id = auth.uid()));

DROP POLICY "Users can delete guesses in their games" ON public.game_guesses;
CREATE POLICY "Users can delete guesses in their games" ON public.game_guesses FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_guesses.game_id AND game_participants.user_id = auth.uid()));

-- Fix friendships policies
DROP POLICY "Users can create friendships" ON public.friendships;
CREATE POLICY "Users can create friendships" ON public.friendships FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY "Users can view their own friendships" ON public.friendships;
CREATE POLICY "Users can view their own friendships" ON public.friendships FOR SELECT TO authenticated USING (auth.uid() = user_id OR auth.uid() = friend_id);

DROP POLICY "Users can update friendships they're part of" ON public.friendships;
CREATE POLICY "Users can update friendships they're part of" ON public.friendships FOR UPDATE TO authenticated USING (auth.uid() = user_id OR auth.uid() = friend_id);

-- Fix invite_links policies
DROP POLICY "Users can create their own invite links" ON public.invite_links;
CREATE POLICY "Users can create their own invite links" ON public.invite_links FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY "Users can view relevant invite links" ON public.invite_links;
CREATE POLICY "Users can view relevant invite links" ON public.invite_links FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY "Users can update invite links" ON public.invite_links;
CREATE POLICY "Users can update invite links" ON public.invite_links FOR UPDATE TO authenticated USING (auth.uid() = user_id OR used_by IS NULL);

-- Fix profiles policies
DROP POLICY "Profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Profiles are viewable by everyone" ON public.profiles FOR SELECT USING (true);

DROP POLICY "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
