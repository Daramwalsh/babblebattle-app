CREATE TABLE public.game_chat_reads (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  last_read_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (user_id, game_id)
);

GRANT SELECT, INSERT, UPDATE ON public.game_chat_reads TO authenticated;
GRANT ALL ON public.game_chat_reads TO service_role;

ALTER TABLE public.game_chat_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own chat reads"
ON public.game_chat_reads FOR SELECT TO authenticated
USING (user_id = auth.uid());

CREATE POLICY "Users can create their own chat reads"
ON public.game_chat_reads FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own chat reads"
ON public.game_chat_reads FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE TRIGGER update_game_chat_reads_updated_at
BEFORE UPDATE ON public.game_chat_reads
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.get_badge_count(p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    (SELECT count(*) FROM public.games g
      WHERE g.current_turn_user_id = p_user_id AND g.status = 'active')
  + (SELECT count(*) FROM public.friendships f
      WHERE f.friend_id = p_user_id AND f.status = 'pending')
  + (SELECT count(*) FROM public.game_participants gp
      WHERE gp.user_id = p_user_id AND gp.status = 'pending')
  + (SELECT count(*)
      FROM public.game_messages m
      JOIN public.game_participants gp2
        ON gp2.game_id = m.game_id
       AND gp2.user_id = p_user_id
       AND gp2.status = 'accepted'
      LEFT JOIN public.game_chat_reads r
        ON r.game_id = m.game_id AND r.user_id = p_user_id
      WHERE m.user_id <> p_user_id
        AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at))
$function$;