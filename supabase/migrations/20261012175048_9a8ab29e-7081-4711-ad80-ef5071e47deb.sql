ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS hide_from_search boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.search_users_by_username(p_query text)
RETURNS TABLE(id uuid, username text, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND length(trim(p_query)) >= 2
    AND p.id <> auth.uid()
    AND p.hide_from_search = false
    AND p.username ILIKE replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    AND NOT EXISTS (
      SELECT 1 FROM public.blocked_users b
      WHERE (b.user_id = auth.uid() AND b.blocked_user_id = p.id)
         OR (b.user_id = p.id AND b.blocked_user_id = auth.uid())
    )
  ORDER BY length(p.username), p.username
  LIMIT 8
$$;

REVOKE ALL ON FUNCTION public.search_users_by_username(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.search_users_by_username(text) TO authenticated;