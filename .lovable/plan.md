

# Fix: Emoji Rain Not Showing During Live Play

## Root Cause

Two issues prevent live emoji rain:

1. **Channel instability**: Console logs show repeated `TIMED_OUT` reconnections. When the channel is down, both the broadcast AND the `postgres_changes` INSERT listener miss the event. The DB fallback only fires on game re-entry (the `useEffect` at line 103 runs once on mount).

2. **Unstable `onComplete` callback**: `EmojiRain` receives `onComplete={() => setEmojiRainEmoji(null)}` — a new function reference every render. Since `useEffect` in `EmojiRain` depends on `[emoji, onComplete]`, every re-render of `Game.tsx` re-triggers the effect, potentially resetting the animation mid-play.

## Fix

### 1. `src/pages/Game.tsx` — Stabilize `onComplete` + poll for unseen reactions

- Wrap the `onComplete` callback in `useCallback` so `EmojiRain`'s effect doesn't re-fire on every render
- Move the unseen-reactions check into a function that runs:
  - On initial load (current behavior)
  - On visibility change (returning to tab/app)
  - On channel reconnect (after `syncBoardFromServer('subscribed')`)

### 2. `src/hooks/useGameRealtime.ts` — Trigger unseen check on reconnect

- Accept a new callback `onReconnected` (or reuse existing pattern)
- After `status === 'SUBSCRIBED'` and the sync call, also invoke a callback to check unseen emoji reactions
- This ensures that if the channel was down when the reaction was inserted, we catch it on reconnect

### 3. `src/components/game/EmojiRain.tsx` — Remove `onComplete` from deps

- The `useEffect` should only re-run when `emoji` changes, not when `onComplete` changes
- Use a ref for `onComplete` to avoid dependency issues

## Summary

| Change | File | Purpose |
|---|---|---|
| Stabilize onComplete + add visibility/reconnect check | Game.tsx | Catch missed reactions without leaving game |
| Pass reconnect callback for emoji check | useGameRealtime.ts | Trigger check after channel recovers |
| Fix useEffect deps | EmojiRain.tsx | Prevent animation reset on re-renders |

