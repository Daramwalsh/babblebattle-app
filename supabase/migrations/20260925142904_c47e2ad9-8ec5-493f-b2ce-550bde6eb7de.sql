-- 1. Roles
CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE POLICY "Users can read their own roles"
ON public.user_roles FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 2. Themes
CREATE TABLE public.game_themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  banner_headline text,
  banner_subtext text,
  badge_label text,
  words text[] NOT NULL DEFAULT '{}',
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.game_themes TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.game_themes TO authenticated;
GRANT ALL ON public.game_themes TO service_role;

ALTER TABLE public.game_themes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone signed in can view live themes"
ON public.game_themes FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (is_active = true AND now() >= start_date AND now() <= end_date)
);

CREATE POLICY "Admins can create themes"
ON public.game_themes FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update themes"
ON public.game_themes FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete themes"
ON public.game_themes FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_game_themes_updated_at
BEFORE UPDATE ON public.game_themes
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Link games to themes
ALTER TABLE public.games
ADD COLUMN IF NOT EXISTS theme_id uuid REFERENCES public.game_themes(id) ON DELETE SET NULL;

-- 4. Role management RPCs
CREATE OR REPLACE FUNCTION public.set_user_admin(p_user_id uuid, p_is_admin boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  IF p_is_admin THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (p_user_id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    IF p_user_id = auth.uid() THEN
      RETURN jsonb_build_object('error', 'cannot_remove_self');
    END IF;
    DELETE FROM public.user_roles WHERE user_id = p_user_id AND role = 'admin';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_user_admin(uuid, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_user_admin(uuid, boolean) TO authenticated;

-- 5. Admin stats
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  SELECT jsonb_build_object(
    'total_players', (SELECT count(*) FROM public.profiles),
    'total_games', (SELECT count(*) FROM public.games),
    'by_status', (
      SELECT COALESCE(jsonb_object_agg(status, cnt), '{}'::jsonb)
      FROM (SELECT status, count(*)::int AS cnt FROM public.games GROUP BY status) s
    ),
    'by_type', (
      SELECT COALESCE(jsonb_object_agg(label, cnt), '{}'::jsonb)
      FROM (
        SELECT CASE WHEN max_players <= 1 THEN 'solo' ELSE max_players || '-player' END AS label,
               count(*)::int AS cnt
        FROM public.games GROUP BY 1
      ) t
    ),
    'evil_games', (SELECT count(*) FROM public.games WHERE evil_mode),
    'themed_games', (SELECT count(*) FROM public.games WHERE theme_id IS NOT NULL),
    'players', (
      SELECT COALESCE(jsonb_agg(p ORDER BY p->>'created_at' DESC), '[]'::jsonb)
      FROM (
        SELECT jsonb_build_object(
          'id', pr.id,
          'username', pr.username,
          'display_name', pr.display_name,
          'avatar_url', pr.avatar_url,
          'created_at', pr.created_at,
          'is_admin', public.has_role(pr.id, 'admin'),
          'games_played', COALESCE(ps.games_played, 0),
          'wins', COALESCE(ps.wins, 0),
          'losses', COALESCE(ps.losses, 0),
          'draws', COALESCE(ps.draws, 0),
          'best_score', COALESCE(ps.best_score, 0),
          'active_games', (
            SELECT count(*) FROM public.game_participants gp
            JOIN public.games g ON g.id = gp.game_id
            WHERE gp.user_id = pr.id AND g.status = 'active'
          )
        ) AS p
        FROM public.profiles pr
        LEFT JOIN public.player_stats ps ON ps.user_id = pr.id
      ) x
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_dashboard_stats() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated;