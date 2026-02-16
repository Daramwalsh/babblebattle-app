
CREATE OR REPLACE FUNCTION public.submit_game_guess(p_game_id uuid, p_word_id uuid, p_guess text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid;
  v_word game_words%ROWTYPE;
  v_game games%ROWTYPE;
  v_is_correct boolean;
  v_feedback jsonb;
  v_participant_count int;
  v_next_user_id uuid;
BEGIN
  IF p_guess IS NULL OR length(p_guess) > 20 OR p_guess !~ '^[a-zA-Z]+$' THEN
    RETURN jsonb_build_object('error', 'invalid_input');
  END IF;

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

  -- Reject guesses on non-active games
  IF v_game.status != 'active' THEN
    RETURN jsonb_build_object('error', 'game_not_active');
  END IF;

  -- Count accepted participants for multiplayer logic
  SELECT count(*) INTO v_participant_count FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  -- Enforce turn order in multiplayer
  IF v_participant_count > 1 AND v_game.current_turn_user_id IS NOT NULL AND v_game.current_turn_user_id != v_user_id THEN
    RETURN jsonb_build_object('error', 'not_your_turn');
  END IF;

  SELECT * INTO v_word FROM game_words WHERE id = p_word_id AND game_id = p_game_id;
  IF v_word IS NULL THEN
    RETURN jsonb_build_object('error', 'word_not_found');
  END IF;

  -- Reject guesses on already-solved words
  IF v_word.is_solved THEN
    RETURN jsonb_build_object('error', 'word_already_solved');
  END IF;

  IF length(p_guess) != length(v_word.word) THEN
    RETURN jsonb_build_object('error', 'invalid_guess_length');
  END IF;

  v_is_correct := upper(p_guess) = upper(v_word.word);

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

  INSERT INTO game_guesses (game_id, word_id, user_id, guess, feedback, is_correct)
  VALUES (p_game_id, p_word_id, v_user_id, p_guess, v_feedback, v_is_correct);

  IF v_is_correct THEN
    UPDATE game_words SET is_solved = true, solved_by_user_id = v_user_id WHERE id = p_word_id;
    UPDATE game_participants SET score = score + v_word.points WHERE game_id = p_game_id AND user_id = v_user_id;
  END IF;

  -- Switch turns in multiplayer
  IF v_participant_count > 1 THEN
    SELECT user_id INTO v_next_user_id FROM game_participants
      WHERE game_id = p_game_id AND user_id != v_user_id AND status = 'accepted' LIMIT 1;
    IF v_next_user_id IS NOT NULL THEN
      UPDATE games SET current_turn_user_id = v_next_user_id WHERE id = p_game_id;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM game_words WHERE game_id = p_game_id AND is_solved = false) THEN
    UPDATE games SET status = 'completed' WHERE id = p_game_id;
    PERFORM record_game_stats(p_game_id);
  END IF;

  RETURN jsonb_build_object('is_correct', v_is_correct, 'points', v_word.points);
END;
$function$;
