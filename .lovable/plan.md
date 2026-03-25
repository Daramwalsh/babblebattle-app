

# Fix Guess Submission Lag

## Root Cause

The `handleEnter` function in `Game.tsx` (line 306-313) `await`s the `submit_game_guess` RPC call before performing ANY UI updates. The entire network round-trip blocks visual feedback — tile colors, keyboard state, score changes all wait for the server response.

Additionally, the Supabase client may trigger an implicit auth token refresh during the RPC call if the session is near expiry, adding further latency.

## Fix

### 1. Add proactive session warm-up

Before the RPC call, fire a non-blocking `supabase.auth.getSession()` to ensure the auth token is fresh. This prevents the RPC call itself from being delayed by a token refresh.

In `Game.tsx`, inside `handleEnter`, add before the RPC call (around line 305):

```typescript
// Warm the auth token before the RPC to prevent implicit refresh delay
await supabase.auth.getSession();
setIsSubmitting(true);
```

### 2. Fire-and-forget RPC with optimistic client-side feedback

Since the client already has the answer word (from the game data) and can compute Wordle-style feedback locally, we can show feedback immediately without waiting for the server. However, looking at the architecture, the client does NOT have the answer word — it's server-only. So we cannot compute feedback client-side.

The actual fix is to ensure the RPC call is as fast as possible and that no unnecessary work happens before the UI updates.

### 3. Move `setIsSubmitting(true)` later and show immediate typing lock

Currently `setIsSubmitting(true)` at line 305 disables the keyboard immediately (good), but the user sees no visual feedback until the RPC returns. The RPC itself should be the only bottleneck.

### Revised approach — parallel session refresh

The most impactful fix: call `getSession()` in parallel with early setup work, or call it proactively on an interval so the token is always warm when the RPC fires.

**Changes to `Game.tsx`:**

1. **Add a session keep-alive effect** — periodically refresh the auth token every 4 minutes so it's never stale when the RPC fires:

```typescript
// Near the top of Game component
useEffect(() => {
  // Keep auth token warm to prevent RPC latency from implicit refresh
  const interval = setInterval(() => {
    supabase.auth.getSession();
  }, 4 * 60 * 1000); // every 4 minutes
  return () => clearInterval(interval);
}, []);
```

2. **Pre-warm session before RPC** — add `await supabase.auth.getSession()` immediately before the RPC call at line 305. This adds ~0ms if the token is fresh (cached), but prevents a 500ms+ refresh if it's stale:

```typescript
// Before setIsSubmitting(true)
await supabase.auth.getSession(); // ensure fresh token
setIsSubmitting(true);
```

3. **Show immediate visual feedback on the grid** — add a "pending" state to the active word's tiles (e.g., a subtle pulse animation) while waiting for the RPC, so the user knows their guess was accepted. This is a CSS-only change on the grid cells when `isSubmitting` is true.

## Technical Details

- The `supabase.auth.getSession()` call is cached by the Supabase client and returns instantly when the token is fresh. It only hits the network when the token needs refreshing.
- The session keep-alive interval ensures the token is always warm, so the RPC call never has to wait for a refresh.
- The "pending" visual state provides immediate feedback without needing server data.
- No changes to the RPC or server logic are needed.

