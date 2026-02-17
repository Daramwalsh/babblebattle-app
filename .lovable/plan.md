

## Optimize Database Calls in Game.tsx

### Current Waste Identified

1. **Post-guess redundant fetches (lines 821, 845):** After both correct and incorrect guesses, `fetchGameData()` + `fetchWordsData()` are called even though the RPC already did the work and realtime will deliver the updates. This is 2 extra calls per guess.

2. **Bonus recalculation loop (lines 188-207):** On every page load, iterates all words and fires individual UPDATEs for any with mismatched points. Safe to remove since new games calculate correctly at creation.

3. **Realtime `refreshAll()` fires 3 queries every time (lines 309-313):** Any realtime event triggers `fetchGameData` + `fetchWordsData` + `fetchGuessesData`, even when only one table changed.

4. **Double refresh on subscription connect (line 391):** When the channel first subscribes, it calls `refreshAll()`, but the initial `fetchGame` useEffect already loaded everything.

5. **Realtime events cascade:** A single guess triggers INSERT on game_guesses + UPDATE on games (turn change) + possibly UPDATE on game_words (if solved). Each fires `debouncedFetch` -> `refreshAll`. The 300ms debounce collapses them, but we're still fetching all 3 tables when we could be selective.

### Proposed Changes (all in `src/pages/Game.tsx`)

**Optimization 1: Remove post-RPC fetches**
- Lines 821 and 845: Delete `await Promise.all([fetchGameData(), fetchWordsData()])` after both `submit_game_guess` calls. The local state is already updated optimistically, and the realtime subscription will deliver authoritative updates.
- For correct guesses, local state already marks the word solved and updates score optimistically (line 830-835). After the RPC, the realtime INSERT on game_guesses + UPDATE on game_words will trigger a refresh.
- For incorrect guesses, the local feedback state is already set (lines 743-748). The realtime INSERT will confirm.

**Optimization 2: Remove bonus recalculation loop**
- Delete lines 188-207 entirely. Points are calculated correctly at game creation time in `generateBoard`. This block was a legacy migration safety net.

**Optimization 3: Targeted realtime refreshes**
- Replace the single `refreshAll()` with targeted handlers per event:
  - `game_guesses INSERT`: Only call `fetchGuessesData()` (skip if the insert was from current user -- we already have local state)
  - `game_words UPDATE`: Only call `fetchWordsData()`
  - `games UPDATE`: Already handled inline from payload (lines 379-384) -- skip fetching entirely
- Remove the generic `refreshAll` and `debouncedFetch` in favor of per-event debounced calls.

**Optimization 4: Skip refresh on initial subscribe**
- Remove the `refreshAll()` call on line 391 inside the `SUBSCRIBED` handler. The initial data is already loaded by the `fetchGame` useEffect.

### Call Count Summary

| Scenario | Before | After |
|---|---|---|
| Incorrect guess (own) | 2 extra fetches + 3 from realtime = 5 | 0 (local state + skip own realtime) |
| Correct guess (own) | 2 extra fetches + 3 from realtime = 5 | 1 (fetchWordsData from realtime) |
| Opponent guess (realtime) | 3 (refreshAll) | 1 (fetchGuessesData only) |
| Page load | 3 + N bonus updates | 3 + 0 |
| Channel reconnect | 3 (refreshAll) | 0 |

### Risk Mitigation
- The realtime handlers already update local state from payloads for games UPDATE (turn/status). This is reliable.
- For edge cases (e.g., missed realtime events), the data will self-correct on the next event or page reload.
- No database or RPC changes needed.

