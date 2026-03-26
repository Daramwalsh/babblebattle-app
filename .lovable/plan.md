

# Fix: Gazumped Catch-Up Using Absolute Check Instead of Diff

## Root Cause

The current catch-up logic compares `wordsRef.current` (previous) against freshly-fetched words (new) to detect words that became solved while the channel was down. This fails because `wordsRef.current` is updated by multiple sources — the initial game load, game_words UPDATE handler, and other syncs — so by the time the catch-up runs, `wordsRef` already reflects the solved state. The comparison finds no difference, and the gazumped is never triggered.

This explains every missed gazumped scenario: the channel times out, the opponent solves, and when the channel reconnects, `wordsRef` has already been updated (by the initial loader or a prior sync) to show the word as solved.

## Fix

Replace the diff-based approach with an absolute check: scan ALL opponent-solved words and check if the user had a near-miss, using the combined dedup sets (both `gazumpedWordIdsRef` from the realtime handler and `gazumpedCatchupIdsRef` from the catch-up) to ensure it only triggers once per word.

This removes the dependency on timing and ordering of state updates.

### Changes

**File: `src/hooks/useGameGuessState.ts`**

1. Remove the `previousWords` snapshot (line 203) — no longer needed
2. Replace the catch-up block (lines 229-257) with an absolute check:

```text
// For each opponent-solved word in the current state:
//   - Skip if already in gazumpedCatchupIdsRef (already triggered)
//   - Check if user had a near-miss in derived.allGuessHistory
//   - If yes, trigger onGazumped()
```

The key difference: instead of checking "was this word unsolved before and solved now?", check "is this word solved by opponent, did I have a near-miss, and have I never been shown the gazumped for it?"

3. Also accept the realtime `gazumpedWordIdsRef` Set from `useGameRealtime` so both dedup sets are consulted — if the realtime INSERT handler already triggered gazumped for this word, the catch-up skips it.

**File: `src/hooks/useGameRealtime.ts`**

4. Pass `gazumpedWordIdsRef` to `useGameGuessState` (or expose it so the catch-up can read it). Simplest approach: add the realtime gazumped IDs ref to the params or share it via return value.

**File: `src/pages/Game.tsx`**

5. Thread the ref through if needed (minimal wiring change).

### Implementation Detail

```text
// NEW catch-up logic (replaces lines 229-257):

if (onGazumpedRef.current && catchUpReasons.includes(reason) && !isOver) {
  for (const word of finalWords) {
    if (!word.is_solved || !word.solved_by_user_id) continue;
    if (word.solved_by_user_id === userIdRef.current) continue;
    // Skip if already triggered by realtime handler OR catch-up
    if (gazumpedCatchupIdsRef.current.has(word.id)) continue;
    if (realtimeGazumpedIdsRef?.current?.has(word.id)) continue;
    
    const wordLen = getWordLen(word);
    if (wordLen <= 2) continue;
    const wordHistory = derived.allGuessHistory.get(word.id) || [];
    const myGuesses = wordHistory.filter(e => e.userId === userIdRef.current);
    const hadNearMiss = myGuesses.some(entry => {
      const fb = Array.isArray(entry.feedback) ? entry.feedback : [];
      return fb.filter(f => f === 'correct').length === wordLen - 1;
    });
    const remainingUnsolved = finalWords.filter(w => !w.is_solved && w.id !== word.id);
    if (hadNearMiss && remainingUnsolved.length > 0) {
      gazumpedCatchupIdsRef.current.add(word.id);
      setTimeout(() => onGazumpedRef.current?.(), 1200);
      break;
    }
  }
}
```

### Why This Works

| Scenario | Previous (broken) | New (fixed) |
|---|---|---|
| Loader updates wordsRef before channel subscribes | previousWords = solved → skipped | Doesn't depend on previous state → detected |
| Channel briefly alive then times out | previousWords = solved from prior sync → skipped | Dedup set empty → detected |
| Realtime INSERT already triggered gazumped | Catch-up dedup prevents double | Same — checks both dedup sets |
| Multiple reconnections | Each recalculates diff (may miss) | Absolute check always works, dedup prevents repeats |

Single-file logic change (~10 lines modified in `useGameGuessState.ts`), plus passing the realtime dedup ref through for cross-checking.

