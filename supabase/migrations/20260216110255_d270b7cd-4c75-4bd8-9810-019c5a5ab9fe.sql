
-- Fix 1: Tighten invite_links UPDATE policy (remove OR used_by IS NULL)
DROP POLICY IF EXISTS "Users can update invite links" ON public.invite_links;
CREATE POLICY "Users can update own invite links"
ON public.invite_links
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Fix 2: Tighten games INSERT policy (replace WITH CHECK (true))
DROP POLICY IF EXISTS "Users can create games" ON public.games;
CREATE POLICY "Users can create games"
ON public.games
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = created_by);
