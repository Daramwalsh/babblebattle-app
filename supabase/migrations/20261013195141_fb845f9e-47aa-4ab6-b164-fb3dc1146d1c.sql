ALTER TABLE public.game_guesses ADD COLUMN IF NOT EXISTS points_awarded integer;

ALTER FUNCTION public.submit_game_guess(uuid, text, uuid) RENAME TO _submit_game_guess_core;
REVOKE EXECUTE ON FUNCTION public._submit_game_guess_core(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_game_guess(p_game_id uuid, p_guess text, p_word_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  r jsonb;
  v_total int := 0;
  v_chain int := 0;
BEGIN
  r := public._submit_game_guess_core(p_game_id, p_guess, p_word_id);
  IF r ? 'error' THEN RETURN r; END IF;
  SELECT coalesce(sum((e->>'points')::int),0) INTO v_chain FROM jsonb_array_elements(coalesce(r->'chain_solved','[]'::jsonb)) e;
  IF (r->>'is_correct')::boolean THEN
    v_total := coalesce((r->>'points')::int,0) + v_chain;
  ELSE
    v_total := coalesce((r->>'green_letter_points')::int,0) + v_chain - coalesce((r->>'penalty_points')::int,0);
  END IF;
  UPDATE game_guesses SET points_awarded = v_total
  WHERE id = (SELECT id FROM game_guesses WHERE game_id = p_game_id AND word_id = p_word_id
              AND user_id = auth.uid() AND upper(guess) = upper(p_guess) AND is_chain_solved = false
              ORDER BY created_at DESC LIMIT 1);
  RETURN r || jsonb_build_object('points_awarded', v_total);
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_game_guess(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_game_guess(uuid, text, uuid) TO authenticated;