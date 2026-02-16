
-- Allow game creators to add participants (not just themselves)
DROP POLICY "Users can insert themselves as participants" ON public.game_participants;
CREATE POLICY "Users can insert participants" ON public.game_participants FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id 
    OR EXISTS (
      SELECT 1 FROM games WHERE games.id = game_id AND games.created_by = auth.uid()
    )
  );
