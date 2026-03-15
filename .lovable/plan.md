

## Bug: Gazumped never triggers

**Root cause:** On line 740-745, the opponent's **solving guess** is appended to `allGuessHistoryRef` *before* the gazumped check runs on line 762. Since a solving guess has `'correct'` feedback for **every** position, `opponentCorrectPositions` ends up equal to the full word length. The condition on line 780 — `myCorrectPositions.size > opponentCorrectPositions.size` — can therefore **never** be true, because the opponent always has all positions correct from their solve.

**Fix (src/pages/Game.tsx, ~line 762-775):** When iterating `wordHistory` to count correct positions, exclude the entry that is the current solving guess (the last entry just appended). Only count **prior** guesses from each player:

```ts
const wordHistory = allGuessHistoryRef.current.get(g.word_id) || [];
// Exclude the solving guess itself (last entry) — it has all-correct feedback
const priorHistory = wordHistory.slice(0, -1);
```

Then iterate `priorHistory` instead of `wordHistory` to compute `myCorrectPositions` and `opponentCorrectPositions`.

This is a one-line change plus swapping the variable name in the loop.

