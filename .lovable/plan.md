

## Fix: Crossover cells not showing green until clicked

### Problem
When you guess a correct letter at a crossover square, it doesn't show green when viewed from outside the active word. You have to click into the word to see it turn green.

### Root Cause
In `WordSearchGrid.tsx`, the cell rendering logic for non-active words (the "third priority" block, lines 278-318) has two passes:

- **Pass 1** correctly detects `bestFeedback = 'correct'` when the letter matches any crossing word's target at that position
- **Pass 2** (lines 305-308) then **unconditionally overwrites** `bestFeedback` with the result of `evaluateCrossoverFeedback()`, which may downgrade it from `'correct'` to `'present'` or `'both-present'`

This means a green cell loses its green status when viewed from the board overview (no word selected), but shows green when you click into either word because the active-word code path (lines 205-219) handles it correctly.

### Fix
In `src/components/game/WordSearchGrid.tsx`, change Pass 2 (lines 305-309) to skip the crossover evaluator when the feedback is already `'correct'`:

```text
Before:
  // Pass 2: use shared crossover evaluator for consistent color logic
  if (bestLetter && intersecting.length >= 2) {
    const result = evaluateCrossoverFeedback(bestLetter, intersecting, previousFeedback);
    bestFeedback = result;
  }

After:
  // Pass 2: use shared crossover evaluator for consistent color logic
  // but preserve 'correct' — green always wins at crossover cells
  if (bestLetter && intersecting.length >= 2 && bestFeedback !== 'correct') {
    const result = evaluateCrossoverFeedback(bestLetter, intersecting, previousFeedback);
    bestFeedback = result;
  }
```

This is a one-line change (adding `&& bestFeedback !== 'correct'` to the condition). Green feedback from either direction will be preserved, while present/absent cells still go through the crossover evaluator for proper purple/orange coloring.

