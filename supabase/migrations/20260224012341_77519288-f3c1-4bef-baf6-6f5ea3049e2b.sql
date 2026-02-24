-- Drop all triggers first to avoid conflicts, then recreate
DROP TRIGGER IF EXISTS on_turn_change ON public.games;
DROP TRIGGER IF EXISTS on_game_outcome ON public.games;
DROP TRIGGER IF EXISTS on_game_accepted ON public.game_participants;
DROP TRIGGER IF EXISTS on_game_invite ON public.game_participants;
DROP TRIGGER IF EXISTS on_friend_request ON public.friendships;
DROP TRIGGER IF EXISTS on_friend_accepted ON public.friendships;

-- Turn change
CREATE TRIGGER on_turn_change
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_turn_change();

-- Game outcome (completed/resigned)
CREATE TRIGGER on_game_outcome
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_outcome();

-- Game invite accepted
CREATE TRIGGER on_game_accepted
  AFTER UPDATE ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_accepted();

-- New game invite (pending)
CREATE TRIGGER on_game_invite
  AFTER INSERT ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_invite();

-- Incoming friend request
CREATE TRIGGER on_friend_request
  AFTER INSERT ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_request();

-- Friend request accepted
CREATE TRIGGER on_friend_accepted
  AFTER UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_accepted();