
## Goal
Add a second "gazumped" trigger: player guessed all the right letters but in wrong order (entire guess is `correct`/`present` with at least one `present`), then opponent solves the word.

## Where the logic lives
Two parallel detection sites, both must be updated:
1. `src/hooks/useGameRealtime.ts` (lines ~126–148) — live opponent-solve via realtime INSERT.
2. `src/hooks/useGameGuessState.ts` (lines ~228–281) — catch-up sync after reconnect/turn handoff.

Both currently compute `hadNearMiss` as: any of *my* prior guesses on that word had `correctCount === wordLength - 1`.

## Change
Extend `hadNearMiss` to also be true when any of my prior guesses on that word satisfies "all letters guessed, none absent":
- feedback length === wordLength
- every slot is `'correct'` or `'present'` (or `'purple'` — counted as present-equivalent in feedbackEngine)
- at least one slot is NOT `'correct'` (otherwise it would already be solved by me)

In code, the predicate becomes:
```ts
const hadNearMiss = myGuesses.some(entry => {
  const fb = Array.isArray(entry.feedback) ? entry.feedback : [];
  if (fb.length !== wordLength) return false;
  const correctCount = fb.filter(f => f === 'correct').length;
  // Existing: one letter off by position
  if (correctCount === wordLength - 1) return true;
  // New: all letters present in word, but not all in the right place
  const allLettersInWord = fb.every(f => f === 'correct' || f === 'present' || f === 'purple');
  return allLettersInWord && correctCount < wordLength;
});
```

Apply identically in both files. No UI, schema, or overlay changes required — `GazumpedOverlay` already handles the visual.

## Notes
- `'purple'` only appears at crossover squares; treating it as a present-equivalent keeps the rule consistent with how the feedback engine ranks letters.
- Existing dedup sets (`gazumpedWordIdsRef`, `gazumpedCatchupIdsRef`) and "remaining unsolved > 0" / "user hasn't played since" guards continue to apply, so no double-trigger or end-of-game flash risk.
- `wordLength > 2` floor is preserved.

## Files to edit
- `src/hooks/useGameRealtime.ts`
- `src/hooks/useGameGuessState.ts`
