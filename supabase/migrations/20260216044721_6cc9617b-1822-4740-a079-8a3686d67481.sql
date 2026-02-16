
-- Update SELECT policy to also allow the game creator to view the game
DROP POLICY "Users can view games they participate in" ON public.games;
CREATE POLICY "Users can view games they participate in" ON public.games FOR SELECT TO authenticated
  USING (
    created_by = auth.uid() 
    OR EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = games.id AND game_participants.user_id = auth.uid())
  );
