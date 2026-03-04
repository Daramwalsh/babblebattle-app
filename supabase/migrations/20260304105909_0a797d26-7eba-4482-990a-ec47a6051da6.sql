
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
  v_cross_word RECORD;
  v_cross_len int;
  v_cross_target text;
  v_crossover jsonb := '[]'::jsonb;
  v_cross_fb text;
  v_guess_idx int;
  v_cross_idx int;
  v_cell_row int;
  v_cell_col int;
  v_guess_letter text;
  v_cross_target_letter text;
  v_letter_total int;
  v_confirmed_count int;
  v_prev_guess RECORD;
  v_chain_solved jsonb := '[]'::jsonb;
  v_chain_changed boolean;
  v_chain_word RECORD;
  v_all_confirmed boolean;
  v_pos_confirmed boolean;
  v_chain_fb jsonb;
  v_has_correct_crossover boolean;
  v_chain_solved_ids uuid[] := '{}';
  v_filtered_crossover jsonb;
  v_green_letter_points int := 0;
  v_letter_value int;
  v_letter_mult int;
  v_row_delta int;
  v_col_delta int;
  v_already_green boolean;
  v_already_solved_by_crossing boolean;
  v_solved_word RECORD;
  v_sw_len int;
  v_sw_cell_row int;
  v_sw_cell_col int;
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

  IF EXISTS (
    SELECT 1 FROM game_guesses
    WHERE game_id = p_game_id AND word_id = p_word_id AND upper(guess) = upper(p_guess)
  ) THEN
    RETURN jsonb_build_object('error', 'already_guessed');
  END IF;

  v_is_correct := upper(p_guess) = upper(v_word.word);
  v_word_len := length(v_word.word);
  v_guess_upper := upper(p_guess);
  v_target_upper := upper(v_word.word);

  v_feedback_arr := array_fill('absent'::text, ARRAY[v_word_len]);
  v_letter_counts := array_fill(0, ARRAY[26]);

  FOR i IN 1..v_word_len LOOP
    v_char_index := ascii(substring(v_target_upper from i for 1)) - 64;
    v_letter_counts[v_char_index] := v_letter_counts[v_char_index] + 1;
  END LOOP;

  FOR i IN 1..v_word_len LOOP
    v_guess_char := substring(v_guess_upper from i for 1);
    v_target_char := substring(v_target_upper from i for 1);
    IF v_guess_char = v_target_char THEN
      v_feedback_arr[i] := 'correct';
      v_char_index := ascii(v_guess_char) - 64;
      v_letter_counts[v_char_index] := v_letter_counts[v_char_index] - 1;
    END IF;
  END LOOP;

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

  v_feedback := '[]'::jsonb;
  FOR i IN 1..v_word_len LOOP
    v_feedback := v_feedback || to_jsonb(v_feedback_arr[i]);
  END LOOP;

  IF v_is_correct THEN
    UPDATE game_words SET is_solved = true, solved_by_user_id = v_user_id WHERE id = p_word_id;
    UPDATE game_participants SET score = score + v_word.points WHERE game_id = p_game_id AND user_id = v_user_id;
  ELSE
    -- ═══ Green letter scoring (incorrect guess only) ═══
    IF v_word.direction = 'horizontal' THEN
      v_row_delta := 0; v_col_delta := 1;
    ELSE
      v_row_delta := 1; v_col_delta := 0;
    END IF;

    v_green_letter_points := 0;
    FOR i IN 1..v_word_len LOOP
      IF v_feedback_arr[i] = 'correct' THEN
        v_already_green := false;
        SELECT true INTO v_already_green
        FROM game_guesses gg
        WHERE gg.game_id = p_game_id
          AND gg.word_id = p_word_id
          AND (gg.feedback->>( i - 1 )) = 'correct'
        LIMIT 1;

        IF NOT COALESCE(v_already_green, false) THEN
          v_cell_row := v_word.start_row + v_row_delta * (i - 1);
          v_cell_col := v_word.start_col + v_col_delta * (i - 1);

          v_already_solved_by_crossing := false;
          SELECT true INTO v_already_solved_by_crossing
          FROM game_words sw
          WHERE sw.game_id = p_game_id
            AND sw.id != p_word_id
            AND sw.is_solved = true
            AND (
              (sw.direction = 'horizontal' AND sw.start_row = v_cell_row
               AND v_cell_col >= sw.start_col AND v_cell_col < sw.start_col + length(sw.word))
              OR
              (sw.direction = 'vertical' AND sw.start_col = v_cell_col
               AND v_cell_row >= sw.start_row AND v_cell_row < sw.start_row + length(sw.word))
            )
          LIMIT 1;

          IF NOT COALESCE(v_already_solved_by_crossing, false) THEN
            v_letter_value := get_scrabble_letter_value(substring(v_guess_upper from i for 1));
            v_letter_mult := get_letter_multiplier(v_cell_row, v_cell_col);
            v_green_letter_points := v_green_letter_points + (v_letter_value * v_letter_mult);
          END IF;
        END IF;
      END IF;
    END LOOP;

    IF v_green_letter_points > 0 THEN
      UPDATE game_participants SET score = score + v_green_letter_points
        WHERE game_id = p_game_id AND user_id = v_user_id;
    END IF;
  END IF;

  -- ═══ Crossover updates ═══
  FOR v_cross_word IN
    SELECT * FROM game_words
    WHERE game_id = p_game_id AND id != p_word_id AND is_solved = false
  LOOP
    IF v_cross_word.direction = v_word.direction THEN
      CONTINUE;
    END IF;

    v_cross_len := length(v_cross_word.word);
    v_guess_idx := -1;
    v_cross_idx := -1;

    IF v_word.direction = 'horizontal' THEN
      IF v_cross_word.start_col >= v_word.start_col
         AND v_cross_word.start_col <= v_word.start_col + v_word_len - 1
         AND v_word.start_row >= v_cross_word.start_row
         AND v_word.start_row <= v_cross_word.start_row + v_cross_len - 1 THEN
        v_guess_idx := v_cross_word.start_col - v_word.start_col;
        v_cross_idx := v_word.start_row - v_cross_word.start_row;
      END IF;
    ELSE
      IF v_word.start_col >= v_cross_word.start_col
         AND v_word.start_col <= v_cross_word.start_col + v_cross_len - 1
         AND v_cross_word.start_row >= v_word.start_row
         AND v_cross_word.start_row <= v_word.start_row + v_word_len - 1 THEN
        v_guess_idx := v_cross_word.start_row - v_word.start_row;
        v_cross_idx := v_word.start_col - v_cross_word.start_col;
      END IF;
    END IF;

    IF v_guess_idx >= 0 THEN
      v_guess_letter := substring(v_guess_upper from v_guess_idx + 1 for 1);
      v_cross_target := upper(v_cross_word.word);
      v_cross_target_letter := substring(v_cross_target from v_cross_idx + 1 for 1);

      IF v_guess_letter = v_cross_target_letter THEN
        v_cross_fb := 'correct';
      ELSE
        -- Count total occurrences of v_guess_letter in crossing word target
        v_letter_total := 0;
        FOR m IN 1..v_cross_len LOOP
          IF substring(v_cross_target from m for 1) = v_guess_letter THEN
            v_letter_total := v_letter_total + 1;
          END IF;
        END LOOP;

        -- Count confirmed positions from DIRECT guesses on the crossing word
        v_confirmed_count := 0;
        FOR v_prev_guess IN
          SELECT guess, feedback FROM game_guesses
          WHERE game_id = p_game_id AND word_id = v_cross_word.id
        LOOP
          FOR m IN 0..v_cross_len - 1 LOOP
            IF (v_prev_guess.feedback->>m) = 'correct'
               AND upper(substring(v_prev_guess.guess from m + 1 for 1)) = v_guess_letter THEN
              v_confirmed_count := v_confirmed_count + 1;
            END IF;
          END LOOP;
        END LOOP;

        -- NEW FIX 1: Count positions confirmed via crossover feedback from OTHER guesses
        FOR v_prev_guess IN
          SELECT crossover_feedback FROM game_guesses
          WHERE game_id = p_game_id
            AND crossover_feedback IS NOT NULL
        LOOP
          FOR m IN 0..jsonb_array_length(v_prev_guess.crossover_feedback)-1 LOOP
            IF (v_prev_guess.crossover_feedback->m->>'word_id')::uuid = v_cross_word.id
               AND (v_prev_guess.crossover_feedback->m->>'feedback') = 'correct'
               AND upper(v_prev_guess.crossover_feedback->m->>'letter') = v_guess_letter THEN
              v_confirmed_count := v_confirmed_count + 1;
            END IF;
          END LOOP;
        END LOOP;

        -- NEW FIX 2: Count positions covered by already-solved words intersecting this crossing word
        FOR v_solved_word IN
          SELECT * FROM game_words
          WHERE game_id = p_game_id AND is_solved = true AND id != v_cross_word.id
        LOOP
          IF v_solved_word.direction = v_cross_word.direction THEN
            CONTINUE;
          END IF;
          v_sw_len := length(v_solved_word.word);
          FOR m IN 0..v_sw_len - 1 LOOP
            IF v_solved_word.direction = 'horizontal' THEN
              v_sw_cell_row := v_solved_word.start_row;
              v_sw_cell_col := v_solved_word.start_col + m;
            ELSE
              v_sw_cell_row := v_solved_word.start_row + m;
              v_sw_cell_col := v_solved_word.start_col;
            END IF;
            -- Check if this solved word cell overlaps with the crossing word
            IF v_cross_word.direction = 'horizontal' THEN
              IF v_sw_cell_row = v_cross_word.start_row
                 AND v_sw_cell_col >= v_cross_word.start_col
                 AND v_sw_cell_col < v_cross_word.start_col + v_cross_len THEN
                -- The letter at this position in the crossing word's target
                IF substring(v_cross_target from (v_sw_cell_col - v_cross_word.start_col + 1) for 1) = v_guess_letter THEN
                  v_confirmed_count := v_confirmed_count + 1;
                END IF;
              END IF;
            ELSE
              IF v_sw_cell_col = v_cross_word.start_col
                 AND v_sw_cell_row >= v_cross_word.start_row
                 AND v_sw_cell_row < v_cross_word.start_row + v_cross_len THEN
                IF substring(v_cross_target from (v_sw_cell_row - v_cross_word.start_row + 1) for 1) = v_guess_letter THEN
                  v_confirmed_count := v_confirmed_count + 1;
                END IF;
              END IF;
            END IF;
          END LOOP;
        END LOOP;

        -- NEW FIX 3: Account for current guess's own earlier crossover entries for same crossing word
        IF jsonb_array_length(v_crossover) > 0 THEN
          FOR m IN 0..jsonb_array_length(v_crossover)-1 LOOP
            IF (v_crossover->m->>'word_id')::uuid = v_cross_word.id
               AND (v_crossover->m->>'feedback') = 'correct'
               AND upper(v_crossover->m->>'letter') = v_guess_letter THEN
              v_confirmed_count := v_confirmed_count + 1;
            END IF;
          END LOOP;
        END IF;

        IF v_letter_total - v_confirmed_count > 0 THEN
          v_cross_fb := 'present';
        ELSE
          v_cross_fb := 'absent';
        END IF;
      END IF;

      v_crossover := v_crossover || jsonb_build_object(
        'word_id', v_cross_word.id,
        'index', v_cross_idx,
        'letter', v_guess_letter,
        'feedback', v_cross_fb
      );
    END IF;
  END LOOP;

  INSERT INTO game_guesses (game_id, word_id, user_id, guess, feedback, is_correct, crossover_feedback)
  VALUES (p_game_id, p_word_id, v_user_id, p_guess, v_feedback, v_is_correct,
          CASE WHEN jsonb_array_length(v_crossover) > 0 THEN v_crossover ELSE NULL END);

  -- ═══ Chain completion ═══
  v_has_correct_crossover := false;
  IF jsonb_array_length(v_crossover) > 0 THEN
    FOR i IN 0..jsonb_array_length(v_crossover)-1 LOOP
      IF (v_crossover->i->>'feedback') = 'correct' THEN
        v_has_correct_crossover := true;
        EXIT;
      END IF;
    END LOOP;
  END IF;

  IF v_is_correct OR v_has_correct_crossover THEN
    v_chain_changed := true;
    WHILE v_chain_changed LOOP
      v_chain_changed := false;

      FOR v_chain_word IN
        SELECT * FROM game_words
        WHERE game_id = p_game_id AND is_solved = false
      LOOP
        v_cross_len := length(v_chain_word.word);
        v_all_confirmed := true;

        FOR pos IN 0..v_cross_len - 1 LOOP
          v_pos_confirmed := false;

          IF v_chain_word.direction = 'horizontal' THEN
            v_cell_row := v_chain_word.start_row;
            v_cell_col := v_chain_word.start_col + pos;
          ELSE
            v_cell_row := v_chain_word.start_row + pos;
            v_cell_col := v_chain_word.start_col;
          END IF;

          IF EXISTS (
            SELECT 1 FROM game_words sw
            WHERE sw.game_id = p_game_id AND sw.is_solved = true AND sw.id != v_chain_word.id
            AND (
              (sw.direction = 'horizontal' AND sw.start_row = v_cell_row
               AND v_cell_col >= sw.start_col AND v_cell_col < sw.start_col + length(sw.word))
              OR
              (sw.direction = 'vertical' AND sw.start_col = v_cell_col
               AND v_cell_row >= sw.start_row AND v_cell_row < sw.start_row + length(sw.word))
            )
          ) THEN
            v_pos_confirmed := true;
          END IF;

          IF NOT v_pos_confirmed THEN
            IF EXISTS (
              SELECT 1 FROM game_guesses gg
              WHERE gg.game_id = p_game_id AND gg.word_id = v_chain_word.id
              AND (gg.feedback->>pos) = 'correct'
            ) THEN
              v_pos_confirmed := true;
            END IF;
          END IF;

          IF NOT v_pos_confirmed THEN
            IF EXISTS (
              SELECT 1 FROM jsonb_array_elements(v_crossover) elem
              WHERE (elem->>'word_id')::uuid = v_chain_word.id
                AND (elem->>'index')::int = pos
                AND (elem->>'feedback') = 'correct'
            ) THEN
              v_pos_confirmed := true;
            END IF;
          END IF;

          IF NOT v_pos_confirmed THEN
            v_all_confirmed := false;
            EXIT;
          END IF;
        END LOOP;

        IF v_all_confirmed THEN
          UPDATE game_words SET is_solved = true, solved_by_user_id = v_user_id WHERE id = v_chain_word.id;
          UPDATE game_participants SET score = score + v_chain_word.points WHERE game_id = p_game_id AND user_id = v_user_id;

          v_chain_fb := '[]'::jsonb;
          FOR m IN 1..v_cross_len LOOP
            v_chain_fb := v_chain_fb || to_jsonb('correct'::text);
          END LOOP;
          INSERT INTO game_guesses (game_id, word_id, user_id, guess, feedback, is_correct)
          VALUES (p_game_id, v_chain_word.id, v_user_id, v_chain_word.word, v_chain_fb, true);

          v_chain_solved := v_chain_solved || jsonb_build_object(
            'word_id', v_chain_word.id,
            'word', upper(v_chain_word.word),
            'points', v_chain_word.points
          );
          v_chain_solved_ids := v_chain_solved_ids || v_chain_word.id;
          v_chain_changed := true;
        END IF;
      END LOOP;
    END LOOP;
  END IF;

  -- Filter out crossover entries for words that were chain-solved
  IF array_length(v_chain_solved_ids, 1) > 0 THEN
    v_filtered_crossover := '[]'::jsonb;
    FOR i IN 0..jsonb_array_length(v_crossover)-1 LOOP
      IF NOT ((v_crossover->i->>'word_id')::uuid = ANY(v_chain_solved_ids)) THEN
        v_filtered_crossover := v_filtered_crossover || v_crossover->i;
      END IF;
    END LOOP;
    v_crossover := v_filtered_crossover;
  END IF;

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

  RETURN jsonb_build_object(
    'is_correct', v_is_correct,
    'points', v_word.points,
    'feedback', v_feedback,
    'crossover_updates', v_crossover,
    'chain_solved', v_chain_solved,
    'green_letter_points', v_green_letter_points
  );
END;
$function$;
