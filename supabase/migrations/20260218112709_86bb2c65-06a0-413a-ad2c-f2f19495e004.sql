
-- Create pass_turn RPC that switches the turn to the opponent
CREATE OR REPLACE FUNCTION public.pass_turn(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
  v_game games%ROWTYPE;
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

  IF v_game.status != 'active' THEN
    RETURN jsonb_build_object('error', 'game_not_active');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM game_participants
    WHERE game_id = p_game_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  SELECT count(*) INTO v_participant_count FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  IF v_participant_count <= 1 THEN
    RETURN jsonb_build_object('error', 'not_multiplayer');
  END IF;

  IF v_game.current_turn_user_id IS NOT NULL AND v_game.current_turn_user_id != v_user_id THEN
    RETURN jsonb_build_object('error', 'not_your_turn');
  END IF;

  SELECT user_id INTO v_next_user_id FROM game_participants
    WHERE game_id = p_game_id AND user_id != v_user_id AND status = 'accepted' LIMIT 1;

  UPDATE games SET current_turn_user_id = v_next_user_id, updated_at = now() WHERE id = p_game_id;

  RETURN jsonb_build_object('success', true);
END;
$$;
