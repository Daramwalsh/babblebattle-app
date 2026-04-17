
## Diagnose & fix: push arrives but PWA game view stays stale

### What I know
- User's PWA is foregrounded on the game screen, waiting.
- Push notification arrives successfully (so APNs + edge function + service worker are healthy).
- Game board does not update — they must navigate to Dashboard and back to see the opponent's move.
- Visibility resync (just added) won't help here because the PWA never lost visibility.

### Existing fallback that should have caught this
Per `mem://tech/frontend/realtime-sync-fallback`: when the SW receives a push, it does `client.postMessage({ type: 'PUSH_RECEIVED', ... })` and the open client is supposed to trigger a board sync. The SW code in `src/sw.ts` confirms this message is posted.

So either:
1. **No client-side listener for `PUSH_RECEIVED` exists in the Game view** (or it exists but doesn't trigger a resync), OR
2. **The listener exists but only runs on Dashboard**, OR
3. **The listener exists in Game but the sync logic is gated on conditions that aren't met** (e.g. only fires for chat tag, not turn).

### Investigation step (in plan mode I can't edit, but I'll inspect first)
I need to read:
- `src/hooks/useGameRealtime.ts` — does it listen for SW `message` events?
- `src/pages/Game.tsx` — any `navigator.serviceWorker.addEventListener('message', ...)`?
- `src/components/PushNotificationSync.tsx` and `src/hooks/usePushNotifications.ts` — same.
- Search for `PUSH_RECEIVED` across the codebase.

### Proposed fix (pending what I find)
Add a `navigator.serviceWorker.addEventListener('message', ...)` inside `useGameRealtime.ts` (same effect as the visibility listener). When a `PUSH_RECEIVED` message arrives:
1. **Filter**: only act when the URL targets the current game (`/game/<gameId>` matches) — ignore pushes for other games or chat-only events if desired.
2. **Debounce**: reuse the existing 2s `lastResyncAtRef` guard so it doesn't double-fire alongside visibility events.
3. **Action**: same as the visibility resync — call `forceResubscribeRef.current?.()` to rebuild the channel and `guessState.syncBoardFromServer('push', ...)` to immediately hydrate the board.

This bridges the exact gap: push works, socket is dead, user is foregrounded — pull state via the push as the trigger.

### Why this complements (not duplicates) what's there
- Visibility resync = "user reopened tab" case.
- **Push-message resync (new)** = "tab open, socket dead, push arrived" case (this user).
- Toast watchdog = "socket cleanly closed" case.
Together they cover all three failure modes without a heartbeat watchdog.

### Files to modify
- `src/hooks/useGameRealtime.ts` — add SW `message` listener inside the existing realtime effect, calling the same resync path.

### Out of scope
- No heartbeat polling.
- No SW changes (it already posts `PUSH_RECEIVED`).
- No UI changes.
