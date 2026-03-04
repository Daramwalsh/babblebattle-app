
-- Revoke direct SELECT on game_words from authenticated role
-- This prevents players from bypassing the game_words_safe masking view
REVOKE SELECT ON public.game_words FROM authenticated;

-- Drop the existing SELECT RLS policy on game_words (no longer needed)
DROP POLICY IF EXISTS "Users can view words in their games" ON public.game_words;

-- Ensure authenticated users can still read through the safe view
GRANT SELECT ON public.game_words_safe TO authenticated;
