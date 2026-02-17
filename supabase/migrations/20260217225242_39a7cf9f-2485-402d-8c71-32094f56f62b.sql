
CREATE OR REPLACE FUNCTION public.submit_game_guess(p_game_id uuid, p_guess text, p_word_id uuid)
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
  v_word_len int;
  v_guess_upper text;
  v_target_upper text;
  v_feedback_arr text[];
  v_letter_counts int[];
  v_guess_char text;
  v_target_char text;
  v_char_index int;
BEGIN
  IF p_guess IS NULL OR length(p_guess) > 20 OR p_guess !~ '^[a-zA-Z]+$' THEN
    RETURN jsonb_build_object('error', 'invalid_input');
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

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

  SELECT count(*) INTO v_participant_count FROM game_participants WHERE game_id = p_game_id AND status = 'accepted';

  IF v_participant_count > 1 AND v_game.current_turn_user_id IS NOT NULL AND v_game.current_turn_user_id != v_user_id THEN
    RETURN jsonb_build_object('error', 'not_your_turn');
  END IF;

  SELECT * INTO v_word FROM game_words WHERE id = p_word_id AND game_id = p_game_id;
  IF v_word IS NULL THEN
    RETURN jsonb_build_object('error', 'word_not_found');
  END IF;

  IF v_word.is_solved THEN
    RETURN jsonb_build_object('error', 'word_already_solved');
  END IF;

  IF length(p_guess) != length(v_word.word) THEN
    RETURN jsonb_build_object('error', 'invalid_guess_length');
  END IF;

  v_is_correct := upper(p_guess) = upper(v_word.word);
  v_word_len := length(v_word.word);
  v_guess_upper := upper(p_guess);
  v_target_upper := upper(v_word.word);

  -- Initialize feedback array to 'absent'
  v_feedback_arr := array_fill('absent'::text, ARRAY[v_word_len]);

  -- Build letter frequency map using a 26-element array (A=1, B=2, ..., Z=26)
  v_letter_counts := array_fill(0, ARRAY[26]);
  FOR i IN 1..v_word_len LOOP
    v_char_index := ascii(substring(v_target_upper from i for 1)) - 64;
    v_letter_counts[v_char_index] := v_letter_counts[v_char_index] + 1;
  END LOOP;

  -- Pass 1: Mark greens and decrement counts
  FOR i IN 1..v_word_len LOOP
    v_guess_char := substring(v_guess_upper from i for 1);
    v_target_char := substring(v_target_upper from i for 1);
    IF v_guess_char = v_target_char THEN
      v_feedback_arr[i] := 'correct';
      v_char_index := ascii(v_guess_char) - 64;
      v_letter_counts[v_char_index] := v_letter_counts[v_char_index] - 1;
    END IF;
  END LOOP;

  -- Pass 2: Mark present or leave as absent
  FOR i IN 1..v_word_len LOOP
    IF v_feedback_arr[i] = 'absent' THEN
      v_guess_char := substring(v_guess_upper from i for 1);
      v_char_index := ascii(v_guess_char) - 64;
      IF v_letter_counts[v_char_index] > 0 THEN
        v_feedback_arr[i] := 'present';
        v_letter_counts[v_char_index] := v_letter_counts[v_char_index] - 1;
      END IF;
    END IF;
  END LOOP;

  -- Convert text array to jsonb array
  v_feedback := '[]'::jsonb;
  FOR i IN 1..v_word_len LOOP
    v_feedback := v_feedback || to_jsonb(v_feedback_arr[i]);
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
      UPDATE games SET current_turn_user_id = v_next_user_id, updated_at = now() WHERE id = p_game_id;
    END IF;
  ELSE
    UPDATE games SET updated_at = now() WHERE id = p_game_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM game_words WHERE game_id = p_game_id AND is_solved = false) THEN
    UPDATE games SET status = 'completed', updated_at = now() WHERE id = p_game_id;
    PERFORM record_game_stats(p_game_id);
  END IF;

  RETURN jsonb_build_object('is_correct', v_is_correct, 'points', v_word.points);
END;
$function$;
