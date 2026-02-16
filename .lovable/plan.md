

## Plan: Remove Polling and Fix Realtime Subscriptions

### Problem
1. Polling runs every 3-15 seconds on the Game page and 5-30 seconds on the Dashboard, draining battery and bandwidth
2. The `games` table uses default replica identity (primary key only), so `payload.old` in realtime callbacks never contains `current_turn_user_id` or `status` -- only the `id`. This makes old-vs-new comparisons unreliable
3. Subscriptions don't handle error/timeout statuses, so failures go undetected

### Solution

#### 1. Database Migration -- Set REPLICA IDENTITY FULL on `games` table
This ensures realtime UPDATE payloads include the full old row, enabling accurate change detection.

```sql
ALTER TABLE public.games REPLICA IDENTITY FULL;
```

#### 2. Game.tsx -- Remove polling, add subscription status handling
- Delete the entire polling block (lines 325-337: `poll` function, `pollTimeout`, `pollInterval`, backoff logic)
- Remove `pollInterval = 3000` resets from each realtime handler
- Add status callback to `.subscribe()` that logs connection state and calls `fetchGameData()` on reconnect (`SUBSCRIBED` status)
- Simplify the games UPDATE handler: since we now get full `old` data, the comparison works correctly; on any relevant change just call `fetchGameData()` and `fetchWordsData()`

#### 3. GamesList.tsx -- Remove polling, add subscription status handling
- Delete the entire polling block (lines 206-213)
- Remove `pollInterval` and `pollTimeout` variables
- Add status callback to `.subscribe()` that refetches on reconnect
- The three table listeners remain but without polling reset logic

### Files to modify
- New database migration (REPLICA IDENTITY FULL)
- `src/pages/Game.tsx` -- remove polling, add subscribe status handler
- `src/components/dashboard/GamesList.tsx` -- remove polling, add subscribe status handler

