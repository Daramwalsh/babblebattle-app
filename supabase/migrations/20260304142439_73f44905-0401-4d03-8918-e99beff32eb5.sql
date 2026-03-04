
-- Re-grant SELECT on game_words to authenticated (needed for realtime + insert-returning)
GRANT SELECT ON public.game_words TO authenticated;

-- Re-create the SELECT RLS policy (was dropped in previous migration)
CREATE POLICY "Users can view words in their games"
ON public.game_words
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM game_participants
    WHERE game_participants.game_id = game_words.game_id
      AND game_participants.user_id = auth.uid()
  )
);
