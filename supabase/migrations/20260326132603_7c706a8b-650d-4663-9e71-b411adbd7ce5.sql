
CREATE TABLE public.emoji_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  seen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_emoji_reactions_game ON public.emoji_reactions(game_id, seen);
ALTER TABLE public.emoji_reactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "View reactions in own games" ON public.emoji_reactions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = emoji_reactions.game_id AND game_participants.user_id = auth.uid()));

CREATE POLICY "Send reactions in own games" ON public.emoji_reactions FOR INSERT TO authenticated
WITH CHECK (sender_id = auth.uid() AND EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = emoji_reactions.game_id AND game_participants.user_id = auth.uid()));

CREATE POLICY "Mark reactions seen" ON public.emoji_reactions FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = emoji_reactions.game_id AND game_participants.user_id = auth.uid()))
WITH CHECK (seen = true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.emoji_reactions;
