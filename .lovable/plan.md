# Notification Lifecycle Bug Fixes

## What's wrong

Notifications are sent correctly, but they are not being *removed* when the user has already seen or acted on the event. This is the main gap compared to games like Wordfeud.

1. **Stale turn notifications stay in the tray.** When a player opens a game or submits a guess, any existing "your turn" notification for that game is not cleared. On Android/iOS the notification shade still shows the old alert.
2. **Badge count lags after the user acts.** After submitting a guess (which passes the turn to the opponent), the app-icon badge can still show "1" until the next realtime poll/refresh happens.
3. **Notification tags are inconsistent.** Some pushes fall back to the generic tag `babble-notification`, so the service worker cannot reliably find and close the right notification.

## The fix

### 1. Consistent per-game notification tags

Every notification tied to a specific game must carry a tag the service worker can close later:

- Turn / expiry warning / chat / game outcome / game accepted: `game-{gameId}`
- Friend request / friend accepted: `friend-{userId}` or keep existing `friend-request` / `friend-accepted` (these are fine, they are not game-specific)
- Default fallback: `babble-general`

This lets us close *all* notifications for a game in one call.

### 2. Clear notifications when the user opens a game

In `src/pages/Game.tsx`, when the game finishes loading and the current user is viewing it, tell the service worker to close any notifications tagged for this game and refresh the badge immediately.

Add a small helper (e.g. in `src/lib/pushLifecycle.ts`):

```ts
export async function clearGameNotifications(gameId: string) {
  const tag = `game-${gameId}`;
  const registration = await navigator.serviceWorker?.ready;
  if (!registration) return;
  const notifications = await registration.getNotifications({ tag });
  notifications.forEach(n => n.close());
  // Also clear the generic fallback tag if it pointed at this game
  const generic = await registration.getNotifications({ tag: 'babble-notification' });
  generic.forEach(n => { if (n.data?.url?.includes(`/game/${gameId}`)) n.close(); });
}
```

Call it from `Game.tsx` after `setLoading(false)` when the user is a participant.

### 3. Clear notifications after the user takes a turn

In `handleEnter` inside `src/pages/Game.tsx`, after a successful `submit_game_guess` RPC, call `clearGameNotifications(gameId)` and refresh the badge. This removes the "your turn" alert the moment the user has played.

### 4. Refresh badge immediately on game actions

`AppBadgeSync.tsx` already listens to `games`, `game_participants`, and `friendships` updates, but it can miss the split-second between a local optimistic update and the next DB change. Expose a lightweight imperative refresh from `AppBadgeSync` (or use a small `window`/`document` event) and trigger it from:

- Game page load (after loading finishes)
- Successful guess submission
- Accepting/declining a game invite from the dashboard
- Accepting a friend request

### 5. Service worker `notificationclick` should also clear the badge for that game

When the user taps a notification and lands in a game, the SW currently navigates but does not update the badge. Add `applyBadge(data.badge)` in the click handler (the payload already contains the authoritative count) and post a `NOTIFICATION_CLICKED` message to the app so it can refresh too.

### 6. Edge function: include `game_id` in every game-related payload

The SW needs `data.url` and `data.gameId` to know which notifications to close. Ensure `send-turn-notification/index.ts` always includes `game_id` in the web push payload's `data` field, not just in the Expo `data` object.

## Files to change

- `src/sw.ts` – add `getNotifications` cleanup helper, use it in `notificationclick`, ensure `data.gameId` is stored.
- `src/pages/Game.tsx` – call cleanup on load and after successful guess submission; trigger badge refresh.
- `src/components/AppBadgeSync.tsx` – expose imperative refresh via a custom event or ref.
- `supabase/functions/send-turn-notification/index.ts` – include `game_id` in web push `data`, ensure all game-related pushes use the `game-{gameId}` tag.

## Out of scope (enhancements)

- User-configurable notification preferences
- Quiet hours
- Per-game mute
- Turn reminder re-pings
- In-app notification history

These are real features, not bugs, and are deferred.
