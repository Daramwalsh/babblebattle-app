
CREATE OR REPLACE FUNCTION public.get_game_letter_counts(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
  v_counts jsonb := '{}'::jsonb;
  v_letter text;
  v_count int;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM game_participants
    WHERE game_id = p_game_id AND user_id = v_user_id
  ) THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  FOR v_letter, v_count IN
    WITH cells AS (
      SELECT DISTINCT
        CASE WHEN gw.direction = 'horizontal' THEN gw.start_row ELSE gw.start_row + i END AS row,
        CASE WHEN gw.direction = 'horizontal' THEN gw.start_col + i ELSE gw.start_col END AS col,
        upper(substring(gw.word from i + 1 for 1)) AS letter
      FROM game_words gw
      CROSS JOIN LATERAL generate_series(0, length(gw.word) - 1) AS i
      WHERE gw.game_id = p_game_id
    )
    SELECT letter, count(*)::int FROM cells GROUP BY letter
  LOOP
    v_counts := v_counts || jsonb_build_object(v_letter, v_count);
  END LOOP;

  RETURN v_counts;
END;
$$;
