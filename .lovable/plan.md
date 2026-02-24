

## Problem

All six notification trigger **functions** exist in the database (`notify_turn_change`, `notify_game_outcome`, etc.), but **no triggers are attached** to any tables. The `information_schema.triggers` query returns empty results. This means database changes (turn switches, game invites, friend requests, game outcomes) never invoke the edge function, so no push notifications are sent.

The previous migration likely rolled back due to the duplicate `on_turn_change` error, and the retry migration also didn't persist.

## Fix

Run a single SQL migration to attach all 6 triggers using the safe `DROP IF EXISTS` + `CREATE TRIGGER` pattern:

### Database Migration (SQL)

```sql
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
```

### Verification

After the migration, query `information_schema.triggers` to confirm all 6 triggers appear attached to `games`, `game_participants`, and `friendships`.

### No Code Changes Needed

The edge function and client-side push subscription code are already correct. The only issue is the missing trigger attachments in the database.

