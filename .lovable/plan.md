
## Add visibility resync to fix iOS PWA zombie sockets

### Goal
When the user returns to the game tab/PWA, immediately re-fetch fresh state and re-subscribe the realtime channel. This catches the iOS 26 PWA case where the WebSocket is silently dead (no `CLOSED` event ever fires).

### Where the change goes
`src/hooks/useGameRealtime.ts` is the single place that owns the realtime channel for the game view. I'll add a visibility/pageshow listener inside the same effect that creates the channel, so cleanup is automatic on unmount.

### What it does on resume
On `visibilitychange` → `visible` OR `pageshow`:
1. **Tear down and re-subscribe** the existing channel (`supabase.removeChannel` + recreate via the existing subscribe helper). This forces a fresh socket — critical because iOS may be holding a half-open one.
2. **Re-fetch game state once** using the same queries the realtime handlers already use:
   - `games` row (for `current_turn_user_id`, `status`, `updated_at`)
   - `game_participants` (for scores)
   - `game_words_safe` (for solved state)
   - latest `game_guesses` (to hydrate any missed guesses)
3. Update the same setters the hook already exposes (`setGame`, `setWords`, `updateSolvedCells`, etc.) so the board converges without a full page reload.

### Guards
- Debounce: ignore resync if one ran within the last 2 seconds (prevents double-fire when both `visibilitychange` and `pageshow` fire on iOS resume).
- Only run when `gameId` and `userId` are present.
- Listeners attached/removed inside the existing `useEffect` cleanup — no leaks.

### Why this is safe & cheap
- One extra DB read per app resume (typically a handful per session). Negligible cost (per memory: zero-fetch loop is for steady-state; resume is an exception).
- No change to game logic — uses the same data shapes the realtime handlers already produce.
- Doesn't interfere with the toast watchdog added previously; complements it by handling the silent-zombie case.

### Files to modify
- `src/hooks/useGameRealtime.ts` — add `visibilitychange` + `pageshow` listeners that re-subscribe the channel and trigger a one-shot state resync.

### Out of scope
- No heartbeat watchdog (separate follow-up if needed).
- No polling fallback.
- No UI changes.
