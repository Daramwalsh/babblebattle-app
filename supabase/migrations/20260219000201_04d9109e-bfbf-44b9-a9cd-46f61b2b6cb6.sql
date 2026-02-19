
CREATE OR REPLACE FUNCTION public.resign_game(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
  v_game games%ROWTYPE;
  v_participant_count int;
  v_total_unsolved int;
  v_opponent_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  -- Verify user is an accepted participant
  IF NOT EXISTS (
    SELECT 1 FROM game_participants
    WHERE game_id = p_game_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  SELECT * INTO v_game FROM games WHERE id = p_game_id;
  IF v_game IS NULL THEN
    RETURN jsonb_build_object('error', 'game_not_found');
  END IF;

  IF v_game.status != 'active' THEN
    RETURN jsonb_build_object('error', 'game_not_active');
  END IF;

  -- Count accepted participants
  SELECT count(*) INTO v_participant_count
  FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  -- If multiplayer, award remaining points to opponent
  IF v_participant_count > 1 THEN
    SELECT COALESCE(SUM(points), 0) INTO v_total_unsolved
    FROM game_words WHERE game_id = p_game_id AND is_solved = false;

    SELECT user_id INTO v_opponent_id
    FROM game_participants
    WHERE game_id = p_game_id AND user_id != v_user_id AND status = 'accepted'
    LIMIT 1;

    IF v_opponent_id IS NOT NULL AND v_total_unsolved > 0 THEN
      UPDATE game_participants
      SET score = score + v_total_unsolved
      WHERE game_id = p_game_id AND user_id = v_opponent_id;
    END IF;
  END IF;

  UPDATE games SET status = 'resigned', updated_at = now() WHERE id = p_game_id;
  PERFORM record_game_stats(p_game_id);

  RETURN jsonb_build_object('success', true);
END;
$$;
