
-- Add status column to game_participants (pending/accepted)
ALTER TABLE public.game_participants ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'accepted';

-- Add created_by column to games
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id);

-- Add dictionary column to games
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS dictionary text NOT NULL DEFAULT 'international';

-- Add stats_recorded column to games
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS stats_recorded boolean NOT NULL DEFAULT false;

-- Create invite_links table
CREATE TABLE IF NOT EXISTS public.invite_links (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  token text NOT NULL UNIQUE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  expires_at timestamp with time zone NOT NULL DEFAULT (now() + interval '7 days'),
  used_by uuid REFERENCES public.profiles(id),
  used_at timestamp with time zone
);

ALTER TABLE public.invite_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can create their own invite links" ON public.invite_links FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view their own invite links" ON public.invite_links FOR SELECT USING (auth.uid() = user_id OR token = token);
CREATE POLICY "Anyone can view invite links by token" ON public.invite_links FOR SELECT USING (true);
CREATE POLICY "Users can update invite links" ON public.invite_links FOR UPDATE USING (auth.uid() = user_id OR used_by IS NULL);

-- Add DELETE policies for game cleanup
CREATE POLICY "Users can delete guesses in their games" ON public.game_guesses FOR DELETE USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_guesses.game_id AND game_participants.user_id = auth.uid()));
CREATE POLICY "Users can delete words in their games" ON public.game_words FOR DELETE USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = game_words.game_id AND game_participants.user_id = auth.uid()));
CREATE POLICY "Users can delete their participations" ON public.game_participants FOR DELETE USING (EXISTS (SELECT 1 FROM game_participants gp WHERE gp.game_id = game_participants.game_id AND gp.user_id = auth.uid()));
CREATE POLICY "Users can delete their games" ON public.games FOR DELETE USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = games.id AND game_participants.user_id = auth.uid()));

-- Create claim_invite_token RPC
CREATE OR REPLACE FUNCTION public.claim_invite_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite invite_links%ROWTYPE;
  v_user_id uuid;
  v_existing_friendship uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  SELECT * INTO v_invite FROM invite_links WHERE token = p_token AND used_by IS NULL AND expires_at > now();
  
  IF v_invite IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_or_expired');
  END IF;

  IF v_invite.user_id = v_user_id THEN
    RETURN jsonb_build_object('error', 'cannot_invite_self');
  END IF;

  -- Check existing friendship
  SELECT id INTO v_existing_friendship FROM friendships 
    WHERE (user_id = v_invite.user_id AND friend_id = v_user_id) 
       OR (user_id = v_user_id AND friend_id = v_invite.user_id);

  IF v_existing_friendship IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'already_friends');
  END IF;

  -- Create friend request
  INSERT INTO friendships (user_id, friend_id, status) VALUES (v_invite.user_id, v_user_id, 'pending');

  -- Mark invite as used
  UPDATE invite_links SET used_by = v_user_id, used_at = now() WHERE id = v_invite.id;

  RETURN jsonb_build_object('status', 'friend_request_created');
END;
$$;

-- Create submit_game_guess RPC
CREATE OR REPLACE FUNCTION public.submit_game_guess(p_game_id uuid, p_word_id uuid, p_guess text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_word game_words%ROWTYPE;
  v_game games%ROWTYPE;
  v_is_correct boolean;
  v_feedback jsonb;
  v_participant_count int;
  v_next_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL THEN
    RETURN jsonb_build_object('error', 'game_not_found');
  END IF;

  SELECT * INTO v_word FROM game_words WHERE id = p_word_id AND game_id = p_game_id;
  IF v_word IS NULL THEN
    RETURN jsonb_build_object('error', 'word_not_found');
  END IF;

  v_is_correct := upper(p_guess) = upper(v_word.word);

  -- Build feedback array
  v_feedback := '[]'::jsonb;
  FOR i IN 1..length(p_guess) LOOP
    IF upper(substring(p_guess from i for 1)) = upper(substring(v_word.word from i for 1)) THEN
      v_feedback := v_feedback || '"correct"'::jsonb;
    ELSIF position(upper(substring(p_guess from i for 1)) in upper(v_word.word)) > 0 THEN
      v_feedback := v_feedback || '"present"'::jsonb;
    ELSE
      v_feedback := v_feedback || '"absent"'::jsonb;
    END IF;
  END LOOP;

  -- Record guess
  INSERT INTO game_guesses (game_id, word_id, user_id, guess, feedback, is_correct)
  VALUES (p_game_id, p_word_id, v_user_id, p_guess, v_feedback, v_is_correct);

  IF v_is_correct THEN
    -- Mark word as solved
    UPDATE game_words SET is_solved = true, solved_by_user_id = v_user_id WHERE id = p_word_id;
    -- Update score
    UPDATE game_participants SET score = score + v_word.points WHERE game_id = p_game_id AND user_id = v_user_id;
  END IF;

  -- Switch turn
  SELECT count(*) INTO v_participant_count FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';
  IF v_participant_count > 1 THEN
    SELECT user_id INTO v_next_user_id FROM game_participants 
      WHERE game_id = p_game_id AND user_id != v_user_id AND status = 'accepted' LIMIT 1;
    IF v_next_user_id IS NOT NULL THEN
      UPDATE games SET current_turn_user_id = v_next_user_id WHERE id = p_game_id;
    END IF;
  END IF;

  -- Check if all words solved
  IF NOT EXISTS (SELECT 1 FROM game_words WHERE game_id = p_game_id AND is_solved = false) THEN
    UPDATE games SET status = 'completed' WHERE id = p_game_id;
  END IF;

  RETURN jsonb_build_object('is_correct', v_is_correct, 'points', v_word.points);
END;
$$;
