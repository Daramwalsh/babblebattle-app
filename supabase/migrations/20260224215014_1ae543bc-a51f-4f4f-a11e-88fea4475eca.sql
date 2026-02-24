
-- Re-create all 6 notification triggers

CREATE OR REPLACE TRIGGER on_turn_change
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_turn_change();

CREATE OR REPLACE TRIGGER on_game_outcome
  AFTER UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_outcome();

CREATE OR REPLACE TRIGGER on_game_invite
  AFTER INSERT ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_invite();

CREATE OR REPLACE TRIGGER on_game_accepted
  AFTER UPDATE ON public.game_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_game_accepted();

CREATE OR REPLACE TRIGGER on_friend_request
  AFTER INSERT ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_request();

CREATE OR REPLACE TRIGGER on_friend_accepted
  AFTER UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_friend_accepted();
