
DROP TRIGGER IF EXISTS on_turn_change ON public.games;
DROP TRIGGER IF EXISTS on_game_outcome ON public.games;
DROP TRIGGER IF EXISTS on_game_accepted ON public.game_participants;
DROP TRIGGER IF EXISTS on_game_invite ON public.game_participants;
DROP TRIGGER IF EXISTS on_friend_request ON public.friendships;
DROP TRIGGER IF EXISTS on_friend_accepted ON public.friendships;

CREATE TRIGGER on_turn_change
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_turn_change();

CREATE TRIGGER on_game_outcome
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_outcome();

CREATE TRIGGER on_game_accepted
  AFTER UPDATE ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_accepted();

CREATE TRIGGER on_game_invite
  AFTER INSERT ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_invite();

CREATE TRIGGER on_friend_request
  AFTER INSERT ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_request();

CREATE TRIGGER on_friend_accepted
  AFTER UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_accepted();
