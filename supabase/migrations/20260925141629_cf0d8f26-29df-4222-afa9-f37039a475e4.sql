CREATE OR REPLACE FUNCTION public.notify_game_outcome()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_url text := 'https://dktbktnqsxoyuqbabbsu.supabase.co/functions/v1/send-turn-notification';
  v_participant RECORD;
  v_max_score int;
  v_winners uuid[];
  v_winner_names text;
  v_actor_name text;
  v_outcome text;
  v_notify_type text;
  v_participant_count int;
BEGIN
  IF OLD.status = 'active' AND NEW.status IN ('completed', 'resigned') THEN
    SELECT count(*) INTO v_participant_count
    FROM game_participants WHERE game_id = NEW.id AND status = 'accepted';
    IF v_participant_count <= 1 THEN RETURN NEW; END IF;

    v_notify_type := CASE WHEN NEW.status = 'resigned' THEN 'game_resigned' ELSE 'game_completed' END;

    -- Winners come only from players still in the game
    SELECT MAX(score) INTO v_max_score FROM game_participants
    WHERE game_id = NEW.id AND status = 'accepted' AND resigned = false;

    SELECT array_agg(gp.user_id ORDER BY p.display_name),
           string_agg(COALESCE(p.display_name, p.username), ' & ' ORDER BY p.display_name)
    INTO v_winners, v_winner_names
    FROM game_participants gp JOIN profiles p ON p.id = gp.user_id
    WHERE gp.game_id = NEW.id AND gp.status = 'accepted' AND gp.resigned = false AND gp.score = v_max_score;

    FOR v_participant IN
      SELECT gp.user_id FROM game_participants gp
      WHERE gp.game_id = NEW.id AND gp.status = 'accepted'
    LOOP
      IF v_winners IS NOT NULL AND array_length(v_winners, 1) > 1 AND v_participant.user_id = ANY(v_winners) THEN
        v_outcome := 'draw';
      ELSIF v_winners IS NOT NULL AND v_participant.user_id = ANY(v_winners) THEN
        v_outcome := 'won';
      ELSE
        v_outcome := 'lost';
      END IF;

      -- actor: for winners, names of everyone else; for others, the winner(s)
      IF v_outcome = 'lost' THEN
        v_actor_name := v_winner_names;
      ELSE
        SELECT string_agg(COALESCE(p.display_name, p.username), ' & ' ORDER BY p.display_name)
        INTO v_actor_name
        FROM game_participants gp JOIN profiles p ON p.id = gp.user_id
        WHERE gp.game_id = NEW.id AND gp.status = 'accepted' AND gp.user_id <> v_participant.user_id
          AND (v_outcome = 'won' OR NOT (gp.user_id = ANY(v_winners)) OR true);
      END IF;

      PERFORM net.http_post(
        url := v_url,
        body := jsonb_build_object(
          'type', v_notify_type,
          'target_user_id', v_participant.user_id,
          'game_id', NEW.id,
          'actor_name', COALESCE(v_actor_name, 'Someone'),
          'winner_name', COALESCE(v_winner_names, 'Someone'),
          'player_count', v_participant_count,
          'outcome', v_outcome
        ),
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-notify-secret', COALESCE(public._get_notify_secret(), ''))
      );
    END LOOP;
  END IF;
  RETURN NEW;
END;
$function$;