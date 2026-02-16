
-- Drop the restrictive INSERT policy and recreate as permissive
DROP POLICY "Users can create games" ON public.games;
CREATE POLICY "Users can create games" ON public.games FOR INSERT TO authenticated WITH CHECK (true);

-- Also fix SELECT/UPDATE/DELETE to be permissive
DROP POLICY "Users can view games they participate in" ON public.games;
CREATE POLICY "Users can view games they participate in" ON public.games FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = games.id AND game_participants.user_id = auth.uid()));

DROP POLICY "Users can update games they participate in" ON public.games;
CREATE POLICY "Users can update games they participate in" ON public.games FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = games.id AND game_participants.user_id = auth.uid()));

DROP POLICY "Users can delete their games" ON public.games;
CREATE POLICY "Users can delete their games" ON public.games FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = games.id AND game_participants.user_id = auth.uid()));
