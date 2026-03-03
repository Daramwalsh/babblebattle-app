
# Fix Realtime Channel Reconnection Loop Errors

## Problem
Three components (`GamesList`, `GameInvites`, `FriendsList`) and the `Game` page use Supabase Realtime channels with fixed-delay reconnection (3-5s). When channels fail repeatedly, this creates a tight reconnect loop flooding the console with `CHANNEL_ERROR` / `CLOSED` errors. Using `Date.now()` in channel names also creates orphan channels.

## Solution
Add exponential backoff to all reconnection logic and use stable channel names to prevent duplicates.

## Changes

### 1. `src/components/dashboard/GamesList.tsx`
- Replace fixed 3s reconnect with exponential backoff (3s -> 6s -> 12s -> ... capped at 30s)
- Reset backoff on successful `SUBSCRIBED`
- Use a stable channel name (`games-dashboard-${userId}`) instead of `Date.now()`

### 2. `src/components/dashboard/GameInvites.tsx`
- Same exponential backoff pattern (3s -> 6s -> 12s -> ... capped at 30s)
- Reset backoff on `SUBSCRIBED`
- Use stable channel name (`game-invites-${userId}`) instead of `Date.now()`

### 3. `src/components/dashboard/FriendsList.tsx`
- Add reconnection handling (currently has none -- just `.subscribe()` with no status handler)
- Use stable channel name (`friendships-${userId}`)
- Add exponential backoff reconnection on `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED`

### 4. `src/pages/Game.tsx`
- Replace fixed 5s reconnect with exponential backoff (5s -> 10s -> 20s -> ... capped at 30s)
- Reset backoff on successful `SUBSCRIBED`
- Use stable channel name (`game-${gameId}`) instead of `Date.now()`
- Keep the existing `intentionalRemoval` guard for `CLOSED` events

### Backoff Pattern (shared across all files)
```text
let backoff = INITIAL_DELAY;

on SUBSCRIBED:
  backoff = INITIAL_DELAY;  // reset

on CHANNEL_ERROR / TIMED_OUT / CLOSED:
  setTimeout(createChannel, backoff);
  backoff = Math.min(backoff * 2, 30000);  // double, cap at 30s
```

## Technical Details
- Initial delay: 3s for dashboard components, 5s for game page
- Max delay cap: 30s for all
- Stable channel names prevent Supabase from accumulating orphan channel objects
- Backoff resets to initial delay whenever a channel successfully subscribes
- No polling fallback needed -- the existing `visibilitychange` listener and debounced refetch on subscription success already handle catch-up
