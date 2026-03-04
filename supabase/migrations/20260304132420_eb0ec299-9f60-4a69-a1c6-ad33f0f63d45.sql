
-- In-game chat messages
CREATE TABLE public.game_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index for fast retrieval
CREATE INDEX idx_game_messages_game_id ON public.game_messages(game_id, created_at);

-- Enable RLS
ALTER TABLE public.game_messages ENABLE ROW LEVEL SECURITY;

-- Players can view messages in games they participate in
CREATE POLICY "Users can view messages in their games"
ON public.game_messages FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM game_participants
  WHERE game_participants.game_id = game_messages.game_id
  AND game_participants.user_id = auth.uid()
));

-- Players can send messages in games they participate in
CREATE POLICY "Users can send messages in their games"
ON public.game_messages FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM game_participants
    WHERE game_participants.game_id = game_messages.game_id
    AND game_participants.user_id = auth.uid()
  )
);

-- Add to realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.game_messages;
