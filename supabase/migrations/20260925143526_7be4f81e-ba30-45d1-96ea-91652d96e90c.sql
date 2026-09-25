CREATE POLICY "Players in a themed game can view the theme"
ON public.game_themes
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.games g
    JOIN public.game_participants gp ON gp.game_id = g.id
    WHERE g.theme_id = game_themes.id
      AND gp.user_id = auth.uid()
  )
);