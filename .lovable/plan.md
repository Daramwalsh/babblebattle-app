
# Fix: Triggers Not Applied + Stale Push Subscriptions

## Problem Summary
Two issues are preventing notifications from working:

1. **Database triggers were never created** -- the migration file was written but the triggers don't actually exist in the database. The trigger query returns zero results.
2. **7 old push subscriptions still exist** -- these were created with the old (invalid) VAPID keys, so every push attempt fails with `BadJwtToken`. The DELETE command from earlier didn't take effect.

## Plan

### Step 1: Delete all stale push subscriptions
Run a SQL migration to clear the `push_subscriptions` table. These 7 subscriptions were signed with the old VAPID keys and will never work. Users will be prompted to re-subscribe when they visit the dashboard.

```sql
DELETE FROM push_subscriptions;
```

### Step 2: Create the 6 notification triggers
In the same migration, create all 6 triggers that connect table events to the notification functions:

- `on_turn_change` (AFTER UPDATE on `games`) -> `notify_turn_change()`
- `on_game_outcome` (AFTER UPDATE on `games`) -> `notify_game_outcome()`
- `on_game_invite` (AFTER INSERT on `game_participants`) -> `notify_game_invite()`
- `on_game_accepted` (AFTER UPDATE on `game_participants`) -> `notify_game_accepted()`
- `on_friend_request` (AFTER INSERT on `friendships`) -> `notify_friend_request()`
- `on_friend_accepted` (AFTER UPDATE on `friendships`) -> `notify_friend_accepted()`

### Step 3: Clean up temporary generate-vapid-keys function
Remove the `supabase/functions/generate-vapid-keys/index.ts` file and its entry in `supabase/config.toml` since the keys have been generated.

## Technical Details

The migration will use `DROP TRIGGER IF EXISTS ... CASCADE` before each `CREATE TRIGGER` to ensure idempotency. All 6 trigger functions already exist in the database -- only the trigger attachments are missing.

After this fix, the notification flow will be:
1. User re-subscribes to push notifications (new VAPID key)
2. Database event fires trigger
3. Trigger calls `send-turn-notification` Edge Function via `pg_net`
4. Edge Function signs push with matching VAPID keys
5. Push service accepts and delivers notification
