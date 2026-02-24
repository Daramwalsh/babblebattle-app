

# Remove Legacy `on_game_invite_accepted` Trigger

## Problem
A legacy trigger `on_game_invite_accepted` exists on `public.game_participants` that duplicates the functionality of the canonical `on_game_accepted` trigger. Both fire on UPDATE and call the same notification function, causing duplicate push notifications when a game invite is accepted.

## Plan

### Single Migration
Create a migration with one statement:

```sql
DROP TRIGGER IF EXISTS on_game_invite_accepted ON public.game_participants;
```

This is safe and idempotent. No other changes are needed -- the canonical `on_game_accepted` trigger already handles this notification correctly.

