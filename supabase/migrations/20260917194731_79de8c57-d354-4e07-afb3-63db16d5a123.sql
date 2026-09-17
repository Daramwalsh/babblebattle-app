
ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS max_players integer NOT NULL DEFAULT 2;

ALTER TABLE public.games
  DROP CONSTRAINT IF EXISTS games_max_players_range;
ALTER TABLE public.games
  ADD CONSTRAINT games_max_players_range CHECK (max_players BETWEEN 1 AND 4);

ALTER TABLE public.game_participants
  ADD COLUMN IF NOT EXISTS turn_order integer,
  ADD COLUMN IF NOT EXISTS resigned boolean NOT NULL DEFAULT false;

-- Backfill turn order for existing games so rotation is deterministic
UPDATE public.game_participants gp
SET turn_order = sub.rn
FROM (
  SELECT id, row_number() OVER (PARTITION BY game_id ORDER BY joined_at) AS rn
  FROM public.game_participants
) sub
WHERE gp.id = sub.id AND gp.turn_order IS NULL;

-- Next player in the rotation, skipping resigned players
CREATE OR REPLACE FUNCTION public.next_turn_user_id(p_game_id uuid, p_current uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH ordered AS (
    SELECT user_id,
           row_number() OVER (ORDER BY COALESCE(turn_order, 0), joined_at) AS rn,
           count(*) OVER () AS cnt
    FROM game_participants
    WHERE game_id = p_game_id
      AND status = 'accepted'
      AND resigned = false
  ), cur AS (
    SELECT rn, cnt FROM ordered WHERE user_id = p_current
  )
  SELECT COALESCE(
    (SELECT o.user_id FROM ordered o, cur WHERE o.rn = (cur.rn % cur.cnt) + 1),
    (SELECT user_id FROM ordered WHERE rn = 1)
  )
$$;

-- Enforce the rotation for every turn handoff (submit_game_guess, pass_turn, etc.)
CREATE OR REPLACE FUNCTION public.enforce_turn_rotation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count int;
  v_next uuid;
  v_valid boolean;
BEGIN
  IF NEW.current_turn_user_id IS DISTINCT FROM OLD.current_turn_user_id
     AND OLD.current_turn_user_id IS NOT NULL
     AND NEW.current_turn_user_id IS NOT NULL
     AND NEW.status = 'active' THEN

    SELECT count(*) INTO v_count
    FROM game_participants
    WHERE game_id = NEW.id AND status = 'accepted' AND resigned = false;

    SELECT EXISTS (
      SELECT 1 FROM game_participants
      WHERE game_id = NEW.id AND user_id = NEW.current_turn_user_id
        AND status = 'accepted' AND resigned = false
    ) INTO v_valid;

    IF v_count > 2 OR NOT v_valid THEN
      v_next := public.next_turn_user_id(NEW.id, OLD.current_turn_user_id);
      IF v_next IS NOT NULL THEN
        NEW.current_turn_user_id := v_next;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_turn_rotation ON public.games;
CREATE TRIGGER trg_enforce_turn_rotation
BEFORE UPDATE ON public.games
FOR EACH ROW EXECUTE FUNCTION public.enforce_turn_rotation();

-- Assign seats when the last invitee accepts
CREATE OR REPLACE FUNCTION public.accept_game_invite(p_participant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_participant game_participants%ROWTYPE;
  v_pending_count int;
  v_game games%ROWTYPE;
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
    -- Shuffle seats
    UPDATE game_participants gp
    SET turn_order = sub.rn
    FROM (
      SELECT id, row_number() OVER (ORDER BY random()) AS rn
      FROM game_participants
      WHERE game_id = v_participant.game_id AND status = 'accepted'
    ) sub
    WHERE gp.id = sub.id;

    SELECT user_id INTO v_first_player_id
    FROM game_participants
    WHERE game_id = v_participant.game_id AND status = 'accepted'
    ORDER BY turn_order
    LIMIT 1;

    UPDATE games
    SET status = 'active', current_turn_user_id = v_first_player_id
    WHERE id = v_participant.game_id;
  END IF;
END;
$$;

-- Pass turn follows the rotation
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
    WHERE game_id = p_game_id AND user_id = v_user_id AND status = 'accepted' AND resigned = false
  ) THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  SELECT count(*) INTO v_participant_count
  FROM game_participants
  WHERE game_id = p_game_id AND status = 'accepted' AND resigned = false;

  IF v_participant_count <= 1 THEN
    RETURN jsonb_build_object('error', 'not_multiplayer');
  END IF;

  IF v_game.current_turn_user_id IS NOT NULL AND v_game.current_turn_user_id != v_user_id THEN
    RETURN jsonb_build_object('error', 'not_your_turn');
  END IF;

  v_next_user_id := public.next_turn_user_id(p_game_id, v_user_id);

  UPDATE games SET current_turn_user_id = v_next_user_id, updated_at = now() WHERE id = p_game_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- Resigning in a 3-4 player game removes that player only
CREATE OR REPLACE FUNCTION public.resign_game(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
  v_game games%ROWTYPE;
  v_active_count int;
  v_total_unsolved int;
  v_opponent_id uuid;
  v_next_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM game_participants
    WHERE game_id = p_game_id AND user_id = v_user_id AND status = 'accepted' AND resigned = false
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

  SELECT count(*) INTO v_active_count
  FROM game_participants
  WHERE game_id = p_game_id AND status = 'accepted' AND resigned = false;

  IF v_active_count > 2 THEN
    -- Game continues without this player
    v_next_user_id := public.next_turn_user_id(p_game_id, v_user_id);

    UPDATE game_participants SET resigned = true
    WHERE game_id = p_game_id AND user_id = v_user_id;

    IF v_game.current_turn_user_id = v_user_id AND v_next_user_id IS NOT NULL THEN
      UPDATE games SET current_turn_user_id = v_next_user_id, updated_at = now() WHERE id = p_game_id;
    ELSE
      UPDATE games SET updated_at = now() WHERE id = p_game_id;
    END IF;

    RETURN jsonb_build_object('success', true, 'game_continues', true);
  END IF;

  IF v_active_count > 1 THEN
    SELECT COALESCE(SUM(points), 0) INTO v_total_unsolved
    FROM game_words WHERE game_id = p_game_id AND is_solved = false;

    SELECT user_id INTO v_opponent_id
    FROM game_participants
    WHERE game_id = p_game_id AND user_id != v_user_id AND status = 'accepted' AND resigned = false
    LIMIT 1;

    IF v_opponent_id IS NOT NULL AND v_total_unsolved > 0 THEN
      UPDATE game_participants
      SET score = score + v_total_unsolved
      WHERE game_id = p_game_id AND user_id = v_opponent_id;
    END IF;
  END IF;

  UPDATE game_participants SET resigned = true
  WHERE game_id = p_game_id AND user_id = v_user_id;

  UPDATE games SET status = 'resigned', updated_at = now() WHERE id = p_game_id;
  PERFORM record_game_stats(p_game_id);

  RETURN jsonb_build_object('success', true);
END;
$$;
