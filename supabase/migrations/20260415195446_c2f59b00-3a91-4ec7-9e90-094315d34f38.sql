CREATE OR REPLACE FUNCTION accept_game_invite(p_participant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant game_participants%ROWTYPE;
  v_pending_count int;
  v_game games%ROWTYPE;
  v_participants game_participants%ROWTYPE;
  v_first_player_id uuid;
BEGIN
  SELECT * INTO v_participant FROM game_participants WHERE id = p_participant_id;
  IF v_participant IS NULL OR v_participant.user_id != auth.uid() THEN
    RETURN;
  END IF;

  UPDATE game_participants SET status = 'accepted' WHERE id = p_participant_id;

  SELECT * INTO v_game FROM games WHERE id = v_participant.game_id;

  SELECT count(*) INTO v_pending_count
  FROM game_participants
  WHERE game_id = v_participant.game_id AND status = 'pending';

  IF v_pending_count = 0 AND v_game.status = 'waiting' THEN
    -- Randomly select first player from all accepted participants
    SELECT user_id INTO v_first_player_id
    FROM game_participants
    WHERE game_id = v_participant.game_id AND status = 'accepted'
    ORDER BY random()
    LIMIT 1;

    UPDATE games
    SET status = 'active', current_turn_user_id = v_first_player_id
    WHERE id = v_participant.game_id;
  END IF;
END;
$$;