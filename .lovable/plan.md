

# Crossover Reliability Fixes, Performance Optimizations, and Code Cleanup

## Overview
This refactor addresses 5 issues in `WordSearchGrid.tsx` and `Game.tsx`: divergent crossover color logic, redundant code blocks, missing state clearing, expensive per-render lookups, and dead code.

---

## Changes

### 1. Shared crossover feedback evaluator (WordSearchGrid.tsx)

**Problem**: Purple/orange crossover color is computed with different algorithms in the active-word block (lines 223-239, checks stored feedback) vs the third-priority block (lines 321-344, checks target word membership). These can produce different results for the same cell depending on whether the word is active.

**Fix**: Extract a single helper function `evaluateCrossoverFeedback(letter, cellKey, currentWordId, words, previousFeedback)` that returns `'correct' | 'present' | 'both-present' | 'absent'`. It will:
- Check if the letter matches the target character at the overlap position in any crossing word (green)
- Check if the letter exists anywhere in crossing words' targets (orange if both, purple if one)
- Both the active-word block and third-priority block will call this same function

### 2. Remove redundant "2.5 priority" block (WordSearchGrid.tsx)

**Problem**: Lines 264-277 re-check the active word for a current guess at a crossover cell. This is only reachable if the active-word block (lines 159-249) fell through without finding content -- meaning no guess exists at that index. The 2.5 block checks the same data and will also find nothing.

**Fix**: Delete the entire block (lines 264-277).

### 3. Clear confirmedCorrect on opponent crossover guess (Game.tsx)

**Problem**: Lines 566-611 clear `guesses`, `previousGuesses`, and `previousFeedback` at crossover overlap positions when an opponent guesses, but do NOT clear `confirmedCorrect`. A stale confirmed-correct letter from an earlier guess on the crossing word could persist and pre-fill incorrectly.

**Fix**: Add a `setConfirmedCorrect` updater inside the same crossover-clearing block that deletes overlap indices from the crossing word's confirmed map, mirroring the pattern already used for `previousFeedback`.

### 4. Pre-computed cell-to-word map (WordSearchGrid.tsx)

**Problem**: `getCellContent` is called 225 times per render (15x15 grid). Each call iterates all words calling `getCellsForWord` multiple times with `findIndex` lookups -- O(cells x words x wordLength) per render.

**Fix**:
- Add a `useMemo` that builds a `Map<string, Array<{word, cellIndex}>>` keyed by `"row-col"`, computed once when `words` changes
- Replace all `getCellsForWord` + `findIndex` patterns inside `getCellContent` with direct O(1) map lookups
- Also replace the `getActiveWordCells` and `getActiveWordBounds` helpers to use the same map
- This reduces rendering complexity from O(n^2) to O(n)

### 5. Optimize getPremiumSquare (WordSearchGrid.tsx)

**Problem**: Lines 114-152 use `.some()` on hardcoded arrays for every cell on every render.

**Fix**: Move the coordinate arrays outside the component as module-level `Set<string>` constants keyed by `"row-col"`. Replace `.some()` with `.has()` for O(1) lookup.

### 6. Remove dead updateSolvedCellsFn (Game.tsx)

**Problem**: Line 744 defines `updateSolvedCellsFn` which duplicates the `useCallback`-wrapped `updateSolvedCells` already defined elsewhere. It appears unused.

**Fix**: Delete lines 744-752.

---

## Files Modified

- **`src/components/game/WordSearchGrid.tsx`** -- items 1, 2, 4, 5
- **`src/pages/Game.tsx`** -- items 3, 6

## What Does NOT Change

- Gameplay validation (dictionary, Wordle feedback, RPC submission)
- Intentional crossover display propagation (issue 4 from prior review -- confirmed as intentional)
- Realtime subscription architecture
- Scoring, turn management, game lifecycle
- Keyboard feedback aggregation

