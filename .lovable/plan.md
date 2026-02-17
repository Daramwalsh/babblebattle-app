

## Further Reduce DB Calls: Use Realtime Payloads Directly

### Current Remaining Calls During Gameplay

After the previous optimizations, these DB calls still happen during active play:

| Trigger | Call | Why |
|---|---|---|
| Own guess | `submit_game_guess` RPC | Required -- this is the authoritative server action |
| Opponent guess (realtime INSERT on game_guesses) | `fetchGuessesData()` | Re-fetches ALL guesses from DB |
| Word solved (realtime UPDATE on game_words) | `fetchWordsData()` | Re-fetches ALL words from DB |
| Turn/status change (realtime UPDATE on games) | `fetchGameData()` | Re-fetches game + participants for scores |

**Total: 1 RPC + up to 3 fetches per opponent turn**

### What We Can Eliminate

All three fetch calls are redundant because the Supabase realtime payload already contains the updated row data. We can apply it directly to local state instead of round-tripping to the database.

### Changes (all in `src/pages/Game.tsx`)

**1. Eliminate `fetchGuessesData()` on opponent guess INSERT (line 347)**

The realtime handler (lines 319-344) already processes the opponent's guess inline -- updating `previousGuesses`, `previousFeedback`, `perWordUsedKeys`, and `confirmedCorrect` from the payload. The subsequent `debouncedFetchGuesses()` call is purely a safety net. Remove it.

**2. Eliminate `fetchWordsData()` on game_words UPDATE (line 354)**

Instead of fetching all words, use the realtime payload directly:
- Extract the updated word row from `payload.new`
- Update the `words` state by replacing the matching word entry
- Call `updateSolvedCells` with the updated list

**3. Eliminate `fetchGameData()` on games UPDATE (line 368)**

The handler already applies `current_turn_user_id` and `status` from the payload (line 365). The only missing piece is **participant scores**. Instead of re-fetching, update scores locally:
- On a correct guess (own): we already know the points from the word, increment our score optimistically in `submitGuess`
- On opponent's correct guess: when we see a `game_words UPDATE` with `is_solved=true`, we know the solver and points, so increment their score locally

**4. Add local score tracking in `submitGuess` (line 810)**

After the optimistic word-solved update, also optimistically update the participant's score in the `game` state:
```typescript
setGame(prev => {
  if (!prev) return prev;
  return {
    ...prev,
    game_participants: prev.game_participants.map(p =>
      p.user_id === userId ? { ...p, score: p.score + word.points } : p
    )
  };
});
```

### After These Changes

| Trigger | Calls | Before | After |
|---|---|---|---|
| Own guess (correct) | RPC only | 1 RPC + 1 fetchWords | 1 RPC |
| Own guess (incorrect) | RPC only | 1 RPC | 1 RPC (unchanged) |
| Opponent guess (incorrect) | 0 fetches | 1 fetchGuesses | 0 |
| Opponent guess (correct) | 0 fetches | 1 fetchWords + 1 fetchGame | 0 |
| Page load | 3 fetches | 3 | 3 (unchanged -- needed for initial state) |

**Result: During active gameplay, the only DB call is the RPC itself (1 call per guess). All state sync happens via realtime payloads applied locally.**

### Risk Mitigation

- Realtime payloads from Supabase contain the full updated row, so data is authoritative (not guessed)
- If a realtime event is missed (rare), the state will be slightly stale until the next event or page reload -- acceptable for a game
- The `fetchGameData`, `fetchWordsData`, and `fetchGuessesData` functions remain in the code as utilities (used during initial load), just no longer called during gameplay
- No database or RPC changes needed

### Technical Details

**Files changed:** `src/pages/Game.tsx` only

**Specific edits:**
1. In the `game_guesses INSERT` handler: remove `debouncedFetchGuesses()` call (line 347)
2. In the `game_words UPDATE` handler: replace `debouncedFetchWords()` with inline state update from `payload.new`, plus local score update for the solver
3. In the `games UPDATE` handler: remove `fetchGameData()` call (line 368), keep the inline status/turn update
4. In `submitGuess`: add optimistic score increment to `game` state
5. Remove the now-unused `debouncedFetchGuesses` and `debouncedFetchWords` debounce variables

