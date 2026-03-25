

# Fix: Purple Keyboard State Missing on Crossing Word

## Root Cause

`buildKeyboardStateForWord` (feedbackEngine.ts lines 206-238) only checks one direction:

```text
For each cell in ACTIVE word where feedback = 'present':
  → Find crossing word
  → If crossing word does NOT have 'present' → mark purple
```

When the user switches to the crossing word, that word likely has **no guess feedback** at the intersection. The pass iterates the new active word's cells — but finds no `'present'` there, so purple is never triggered. The reverse scenario is never checked.

## Fix

Add a **reverse pass** to `buildKeyboardStateForWord` after the existing forward pass (line 238). This checks: for each **crossing unsolved word** that shares a cell with the active word, if the crossing word has `'present'` feedback at the intersection and the active word does NOT have `'present'`, mark the letter purple in the active word's keyboard.

### Changes — `src/lib/feedbackEngine.ts` (after line 238, before `return base`)

Add ~20 lines: iterate all unsolved words, find cells that intersect the active word. For each intersection, if the other word has `'present'` at its index and the active word does NOT have `'present'` at its index, set the letter to `'purple'` in `base` (respecting the existing `correct` guard).

```text
// Reverse pass: check crossing words that have 'present' at intersection
// where the ACTIVE word does NOT — mark purple on active keyboard
for (const otherWord of words) {
  if (otherWord.id === wordId || otherWord.is_solved) continue;
  const otherPrevFb = previousFeedback.get(otherWord.id);
  const otherPrevGuess = previousGuesses.get(otherWord.id);
  if (!otherPrevFb || !otherPrevGuess) continue;
  
  const otherCells = getCellsForWord(...);
  otherCells.forEach((cell, otherIdx) => {
    if (otherPrevFb.get(otherIdx) !== 'present') return;
    // Find matching cell in active word
    const activeIdx = activeCells.findIndex(c => c.row === cell.row && c.col === cell.col);
    if (activeIdx === -1) return;
    // Active word does NOT have 'present' at this position → purple
    const activeFbAt    = activePrevFb?.get(activeIdx);
    if (activeFbAtPos === 'present') return; // both present → orange  
    const letter = (otherPrevGuess[otherIdx] || '').toUpperCase();
    if (!letter || letter === ' ') return;
    if (base.get(letter) === 'correct') return;
    base.set(letter, 'purple');
or letter === ' ') return;
  });
}, 'purple');
```

This is a single edit, ~20 lines added to one function in one file. No other files change.

