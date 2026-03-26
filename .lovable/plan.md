

# Fix: Gazumped Not Triggering When Realtime Channel Is Down

## Root Cause

From the database, TestUser1 guessed **FEENS** at 06:30:06 (4/5 correct — a clear near-miss), and CelestialLamb solved with **FEELS** at 06:30:23. But the console logs show the realtime channel was in a TIMED_OUT/reconnect loop during this window. The channel didn't successfully reconnect until 06:30:38 — **15 seconds after the solve**.

The gazumped check only runs inside the `game_guesses INSERT` realtime handler. When the channel is down, that event is never received, so the gazumped check never runs. When the channel reconnects, `syncBoardFromServer('subscribed')` rebuilds the board state but does **not** check for gazumped conditions.

This is a fundamental gap: gazumped detection only works via live realtime events, with no fallback for missed events.

## Fix

Add a gazumped catch-up check inside `syncBoardFromServer` that runs after the server snapshot is fetched. This detects words that were solved by the opponent while the channel was down, and checks if the current user had a near-miss on any of them.

### Changes

**File: `src/hooks/useGameGuessState.ts`**

1. Accept `onGazumped` callback as a parameter (passed through from Game.tsx)
2. After `deriveGuessState` rebuilds the history (line ~210), compare the **new** words state against the **previous** `wordsRef` to find words that are newly solved by the opponent
3. For each newly-solved opponent word, run the same near-miss check: filter history for current user's guesses on that word, check if any had `correctCount === wordLength - 1`, word length > 2, and game is not ending
4. If a near-miss is found, call `onGazumped()` (with the same dedup Set pattern used in useGameRealtime)
5. Only run this check for sync reasons that indicate a reconnection or background recovery: `'subscribed'`, `'visibility'`, `'push_received'`, `'broadcast_turn'`

**File: `src/hooks/useGameRealtime.ts`**

6. Pass `onGazumped` through to `syncBoardFromServer` calls via the callbacks object, so it's available during catch-up checks

**File: `src/pages/Game.tsx`**

7. Pass `onGazumped` callback to `useGameGuessState` hook

### Implementation Detail

```text
// Inside syncBoardFromServer, after deriveGuessState (line ~210):

// Gazumped catch-up: detect words solved by opponent while channel was down
if (onGazumped && ['subscribed', 'visibility', 'push_received', 'broadcast_turn'].includes(reason)) {
  const previousWords = wordsRef.current; // snapshot BEFORE update
  for (const newWord of finalWords) {
    if (!newWord.is_solved || !newWord.solved_by_user_id) continue;
    if (newWord.solved_by_user_id === userIdRef.current) continue;
    // Was this word unsolved in the previous snapshot?
    const prevWord = previousWords.find(w => w.id === newWord.id);
    if (prevWord?.is_solved) continue; // already known solved
    // Near-miss check (same logic as useGameRealtime)
    const wordLen = newWord.word?.length || newWord.word_length || 0;
    if (wordLen <= 2) continue;
    const wordHistory = derived.allGuessHistory.get(newWord.id) || [];
    const myGuesses = wordHistory.filter(e => e.userId === userIdRef.current);
    const hadNearMiss = myGuesses.some(entry => {
      const fb = Array.isArray(entry.feedback) ? entry.feedback : [];
      return fb.filter(f => f === 'correct').length === wordLen - 1;
    });
    const remainingUnsolved = finalWords.filter(w => !w.is_solved && w.id !== newWord.id);
    if (hadNearMiss && remainingUnsolved.length > 0) {
      setTimeout(() => onGazumped(), 1200);
      break; // one gazumped per sync
    }
  }
}
```

Note: `wordsRef.current` must be read BEFORE it's updated (line 196) to enable the comparison. Move the snapshot capture before the update.

### Summary

| Scenario | Before | After |
|---|---|---|
| Channel live during opponent solve | Gazumped triggers via INSERT handler | Same (no change) |
| Channel down during opponent solve | Gazumped missed entirely | Caught on reconnect via syncBoardFromServer |
| App backgrounded during solve | Gazumped missed | Caught on visibility sync |
| Push notification triggers sync | Gazumped missed | Caught on push sync |

Single behavioral fix: ~25 lines added to `syncBoardFromServer`, plus threading `onGazumped` through the hook parameters. The existing INSERT-based gazumped detection remains unchanged.

