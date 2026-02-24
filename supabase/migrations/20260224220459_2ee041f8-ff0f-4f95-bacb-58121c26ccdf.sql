
-- Step 1: Delete all stale push subscriptions
DELETE FROM push_subscriptions;

-- Step 2: Create the 6 notification triggers (idempotent)
DROP TRIGGER IF EXISTS on_turn_change ON public.games;
CREATE TRIGGER on_turn_change
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_turn_change();

DROP TRIGGER IF EXISTS on_game_outcome ON public.games;
CREATE TRIGGER on_game_outcome
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_outcome();

DROP TRIGGER IF EXISTS on_game_invite ON public.game_participants;
CREATE TRIGGER on_game_invite
  AFTER INSERT ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_invite();

DROP TRIGGER IF EXISTS on_game_accepted ON public.game_participants;
CREATE TRIGGER on_game_accepted
  AFTER UPDATE ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_accepted();

DROP TRIGGER IF EXISTS on_friend_request ON public.friendships;
CREATE TRIGGER on_friend_request
  AFTER INSERT ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_request();

DROP TRIGGER IF EXISTS on_friend_accepted ON public.friendships;
CREATE TRIGGER on_friend_accepted
  AFTER UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_accepted();
