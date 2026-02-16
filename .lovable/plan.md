

## Fix: Add Missing Tables to Realtime Publication

### Problem
The game page subscribes to real-time changes on four tables:
- `games` (turn changes)
- `game_words` (solved words)
- `game_participants` (score updates)
- `game_guesses` (opponent guesses)

But only `game_guesses` is currently published to `supabase_realtime`. The other three tables are missing, which means opponent actions (turns, solved words, score changes) are invisible until the page is refreshed.

### Fix
Run a single database migration to add the missing tables to the Realtime publication:

```sql
ALTER PUBLICATION supabase_realtime ADD TABLE public.games;
ALTER PUBLICATION supabase_realtime ADD TABLE public.game_words;
ALTER PUBLICATION supabase_realtime ADD TABLE public.game_participants;
```

### What This Fixes
- Opponent's turn changes will update the UI immediately
- Words solved by the opponent will appear as solved in real time
- Score updates will reflect live
- The existing `game_guesses` subscription (already working) continues unchanged

### No Code Changes Needed
The frontend subscriptions in `Game.tsx` (lines 273-310) are already correctly set up to handle these events. The only issue is the database publication configuration.

