

# Fix: Stale/missing crossover feedback at intersection tiles

## Problem
Two bugs cause crossover tiles to show grey (no feedback) or incorrect colors when they should show absent/present/purple:

1. **`deriveGuessState` over-deletes feedback**: During crossover propagation (lines 188-199), feedback at intersection positions is unconditionally deleted even when the propagated letter is the *same* letter already there. This destroys valid feedback that was previously set (either from the word's own direct guess or from an earlier `crossover_feedback` application). The `crossover_feedback` loop runs afterward and should restore it, but if the same letter was written redundantly by a later propagation step, the restored feedback gets deleted again.

2. **Rendering skips crossover check when feedback is undefined**: In `WordSearchGrid.tsx` (lines 266-286), the purple/crossover color check only runs when `activeFb === 'present' || activeFb === 'absent'`. If feedback was deleted (undefined) at a crossover position, the check is skipped entirely, and the tile renders with no color — appearing as dark grey board background instead of the correct absent/present/purple color from the crossing word.

## Changes

### 1. `src/pages/Game.tsx` — `deriveGuessState` crossover propagation (~lines 188-199)
Only delete feedback when the letter at the position **actually changes**. If the propagated letter matches the existing letter, preserve the feedback:

```typescript
// Current: always deletes feedback
arr[entry.cellIndex] = guessUpper[i];

// Fix: only delete feedback if letter changed
const oldLetter = existing[entry.cellIndex];
arr[entry.cellIndex] = guessUpper[i];
if (oldLetter !== guessUpper[i]) {
  // Letter changed — old feedback is stale, delete it
  const fb = prevFbMap.get(entry.wordId);
  if (fb?.has(entry.cellIndex)) {
    const fbCopy = new Map(fb);
    fbCopy.delete(entry.cellIndex);
    prevFbMap.set(entry.wordId, fbCopy);
  }
}
```

### 2. `src/components/game/WordSearchGrid.tsx` — Active word crossover check (~lines 263-286)
Extend the crossover color check to also run when `activeFb` is **undefined** (not just 'present'/'absent'). When undefined at a crossover position, adopt the crossing word's feedback:

```typescript
// Current condition:
if (activeFb === 'present' || activeFb === 'absent') {

// Fix — also handle undefined:
if (activeFb === 'present' || activeFb === 'absent' || activeFb === undefined) {
```

Additionally, add a case inside the block: when `activeFb` is undefined and crossing word has feedback, adopt it (absent stays absent, present becomes purple, correct becomes correct).

