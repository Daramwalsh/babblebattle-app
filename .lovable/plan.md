

# Fix Push Notifications + Real-time Dashboard Updates

## Summary of Issues Found

1. **Push: Stale browser subscriptions survive VAPID key rotation** -- The client hook reuses whatever `pushManager.getSubscription()` returns without checking if it was created with the current VAPID key. After key rotation, old subscriptions cause `403 BadJwtToken`.

2. **Push: Edge function doesn't clean up 403 errors** -- Only 404/410 responses trigger subscription cleanup. A `403 BadJwtToken` leaves the stale row in the database, so every future notification attempt fails repeatedly.

3. **Real-time: GamesList misses updates at startup** -- The realtime channel subscribes with a `games UPDATE` filter built from `gameIdsRef.current`, which is empty on first render (the fetch is async). Result: turn changes and game completions don't appear until manual refresh.

4. **Real-time: GameInvites has no reconnect logic** -- Uses a bare `.subscribe()` with no status callback. If the channel errors or times out, invites go stale.

## VAPID Key Sync Status

Both locations are needed and serve different purposes:
- `.env` / `VITE_VAPID_PUBLIC_KEY` -- client-side, used by `pushManager.subscribe()` in the browser
- Supabase secret `VAPID_PUBLIC_KEY` -- server-side, used by the edge function to sign VAPID JWTs

They must hold the same value. The `.env` value is confirmed. **Ensure the Supabase secret matches** (check the Edge Functions secrets page).

---

## Plan

### Phase 1: Fix push subscription lifecycle

**File: `src/hooks/usePushNotifications.ts`**

- On mount (when `isSupported` and `userId` are set and permission is already `granted`):
  - Get existing browser subscription via `pushManager.getSubscription()`
  - Extract its `applicationServerKey` and compare against current `VITE_VAPID_PUBLIC_KEY`
  - If mismatch or key unavailable: unsubscribe the old one, delete matching rows from `push_subscriptions`, create a fresh subscription with the current key, and store it
  - If match: ensure the subscription exists in the DB (upsert by endpoint)
- In `subscribe()`: same validation before reusing an existing subscription
- This ensures VAPID key rotation is self-healing without user action

### Phase 2: Edge function self-healing for 403 errors

**File: `supabase/functions/send-turn-notification/index.ts`**

- In the response handling loop (around line 502-508), add `403` to the list of statuses that trigger subscription cleanup (alongside 404 and 410)
- Log the reason as `stale_vapid_or_expired` for observability
- This prevents repeated failures against known-bad subscriptions

### Phase 3: Fix GamesList real-time updates

**File: `src/components/dashboard/GamesList.tsx`**

- Remove the dynamic `id=in.(...)` filter from the `games UPDATE` listener -- RLS already scopes visibility to games the user participates in, so a filterless listener is both simpler and correct at startup
- Keep the `game_participants INSERT` listener filtered by `user_id=eq.${userId}`
- Keep the reconnect logic and `fetchGames()` on `SUBSCRIBED` status (already present)

### Phase 4: Fix GameInvites real-time reliability

**File: `src/components/dashboard/GameInvites.tsx`**

- Add a subscription status callback with reconnect on `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` (same pattern as GamesList)
- Call `fetchInvites()` on `SUBSCRIBED` to close the race window
- Filter the listener to `user_id=eq.${userId}` to reduce noise

---

## Technical Details

### Push subscription key comparison logic

```text
existingSub = pushManager.getSubscription()
if existingSub:
  existingKeyBytes = new Uint8Array(existingSub.options.applicationServerKey)
  currentKeyBytes  = urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
  if !arraysEqual(existingKeyBytes, currentKeyBytes):
    existingSub.unsubscribe()
    delete from push_subscriptions where endpoint matches
    create new subscription with current key
    store in push_subscriptions
  else:
    upsert in push_subscriptions (ensure DB has it)
```

### Edge function 403 handling

```text
// Current: only 404/410 trigger cleanup
// Change: add 403 to cleanup list
if response.status in (403, 404, 410):
  expiredIds.push(sub.id)
  log reason
```

### GamesList channel fix

```text
// Before (broken at startup):
channel.on("postgres_changes", { event: "UPDATE", table: "games", filter: `id=in.(${ids})` }, ...)

// After (RLS handles scoping):
channel.on("postgres_changes", { event: "UPDATE", table: "games" }, ...)
```

### GameInvites reconnect pattern

```text
channel.subscribe((status) => {
  if status === 'SUBSCRIBED': fetchInvites()
  if status in ('CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'):
    setTimeout(recreateChannel, 3000)
})
```

## Files Changed

| File | Change |
|------|--------|
| `src/hooks/usePushNotifications.ts` | Add VAPID key validation + auto-heal on mount and subscribe |
| `supabase/functions/send-turn-notification/index.ts` | Treat 403 as stale subscription for cleanup |
| `src/components/dashboard/GamesList.tsx` | Remove dynamic game ID filter from realtime listener |
| `src/components/dashboard/GameInvites.tsx` | Add reconnect logic + filtered listener |

No database migrations or new secrets required.

