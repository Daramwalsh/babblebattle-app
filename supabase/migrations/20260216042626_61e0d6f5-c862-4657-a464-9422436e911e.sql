
-- Drop the redundant overly-permissive SELECT policy on invite_links
DROP POLICY IF EXISTS "Anyone can view invite links by token" ON public.invite_links;
-- Drop the other one too and replace with a proper one
DROP POLICY IF EXISTS "Users can view their own invite links" ON public.invite_links;
CREATE POLICY "Users can view relevant invite links" ON public.invite_links FOR SELECT USING (auth.uid() = user_id);
