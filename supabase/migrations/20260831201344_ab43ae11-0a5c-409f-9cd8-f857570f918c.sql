CREATE OR REPLACE FUNCTION public.get_badge_count(p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    (SELECT count(*) FROM public.games g
      WHERE g.current_turn_user_id = p_user_id AND g.status = 'active')
  + (SELECT count(*) FROM public.friendships f
      WHERE f.friend_id = p_user_id AND f.status = 'pending')
  + (SELECT count(*) FROM public.game_participants gp
      WHERE gp.user_id = p_user_id AND gp.status = 'pending')
$$;

REVOKE ALL ON FUNCTION public.get_badge_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_badge_count(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_badge_count(uuid) TO authenticated;