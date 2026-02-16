
-- Fix 1: Restrict profiles SELECT policy to only friends and game co-participants
DROP POLICY IF EXISTS "Profiles viewable by authenticated users" ON public.profiles;

CREATE POLICY "Users can view relevant profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  -- Own profile
  auth.uid() = id
  -- Friends (accepted or pending)
  OR EXISTS (
    SELECT 1 FROM friendships
    WHERE (friendships.user_id = auth.uid() AND friendships.friend_id = profiles.id)
       OR (friendships.friend_id = auth.uid() AND friendships.user_id = profiles.id)
  )
  -- Game co-participants
  OR EXISTS (
    SELECT 1 FROM game_participants gp1
    JOIN game_participants gp2 ON gp1.game_id = gp2.game_id
    WHERE gp1.user_id = auth.uid() AND gp2.user_id = profiles.id
  )
);

-- Fix 2: Add missing DELETE policy on friendships
CREATE POLICY "Users can delete friendships they're part of"
ON public.friendships
FOR DELETE
TO authenticated
USING (auth.uid() = user_id OR auth.uid() = friend_id);
