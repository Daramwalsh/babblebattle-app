

## Fix: Crossover tile display and feedback at intersections

### Problem
Two bugs cause incorrect letters and colors at crossover tiles:

1. When no word is active, the display picks the FIRST letter found at a crossover cell regardless of which word was actually guessed vs. which had a letter propagated. A stale propagated letter (e.g., A from COVET) can appear instead of the actually guessed letter (R from CHART).

2. When letters are propagated to crossing words, old feedback colors are not cleared. The new letter inherits the previous letter's color, causing wrong purple/orange display.

### Changes

#### File 1: `src/components/game/WordSearchGrid.tsx` -- Fix third priority letter selection

**Lines 300-321**: Replace the "Pass 1" logic so that letters with real (non-null) feedback always win over letters without feedback (propagated-only). Among letters with feedback, prefer higher-priority feedback (correct > present > absent). This ensures the actual guessed letter with its validated feedback takes precedence over a stale propagated letter.

```text
let bestLetter = '';
let bestFeedback: string | null = null;
let bestHasRealFeedback = false;

for (const { word, cellIndex } of intersecting) {
  const prevGuess = previousGuesses.get(word.id) || '';
  const prevFeedback2 = previousFeedback.get(word.id);
  if (prevGuess[cellIndex] && prevGuess[cellIndex] !== ' ') {
    let fb = prevFeedback2?.get(cellIndex) || null;
    if (fb !== 'correct' && prevGuess[cellIndex].toUpperCase() === word.word[cellIndex]?.toUpperCase()) {
      fb = 'correct';
    }
    const hasRealFb = fb !== null;
    const fbPriority = fb === 'correct' ? 3 : fb === 'present' ? 2 : fb === 'absent' ? 1 : 0;
    const bestPriority = bestFeedback === 'correct' ? 3 : bestFeedback === 'present' ? 2 : bestFeedback === 'absent' ? 1 : 0;

    const shouldReplace = !bestLetter
      || (!bestHasRealFeedback && hasRealFb)
      || (hasRealFb && bestHasRealFeedback && fbPriority > bestPriority);

    if (shouldReplace) {
      bestLetter = prevGuess[cellIndex];
      bestFeedback = fb;
      bestHasRealFeedback = hasRealFb;
    }
  }
}
```

#### File 2: `src/pages/Game.tsx` -- Clear stale feedback when propagating display letters

**After line 1053 (inside the `setPreviousFeedback` updater)**: After processing `letterUpdates`, also iterate `displayUpdates` and DELETE any stale feedback at positions that were NOT in `letterUpdates`. This prevents a newly propagated letter from inheriting the old letter's color.

```text
// Inside setPreviousFeedback updater, after the letterUpdates loop:
const letterUpdateKeys = new Set(
  letterUpdates.map(u => `${u.wordId}-${u.index}`)
);
for (const upd of displayUpdates) {
  const key = `${upd.wordId}-${upd.index}`;
  if (!letterUpdateKeys.has(key)) {
    const existing = next.get(upd.wordId);
    if (existing?.has(upd.index)) {
      const fbCopy = new Map(existing);
      fbCopy.delete(upd.index);
      next.set(upd.wordId, fbCopy);
    }
  }
}
```

Apply the same pattern inside `setLetterFeedback` (lines 1055-1064).

#### File 3: `src/components/game/WordSearchGrid.tsx` -- Fix evaluateCrossoverFeedback stale shortcut

**Line 70**: Remove the `storedFb === 'present'` shortcut. Instead, always do the full letter-count check. The stored feedback may be stale after propagation changes the letter at that position.

```text
// Remove lines 69-71 (the storedFb === 'present' shortcut)
// Always fall through to the full letter-count check below
```

### Summary of files changed
- `src/components/game/WordSearchGrid.tsx` -- Fix letter selection priority and remove stale feedback shortcut
- `src/pages/Game.tsx` -- Clear stale feedback at crossover positions during propagation

