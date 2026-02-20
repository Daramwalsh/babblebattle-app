

# Fix: Crossover Tiles Not Showing Typed Letters

## Root Cause

The `isActivelyTyping` check relies on `feedback === undefined`, which comes from the `primary` result. However, `primary` can be overridden by solved or correct entries at the crossover (lines 254-264 in WordSearchGrid.tsx), changing `feedback` to `'correct'` even when the user is still typing. This causes `needsSplit` to potentially activate incorrectly, and the letter display to use the wrong source.

Additionally, `letterFeedback` (current round feedback from Game.tsx) is passed as a prop but never consulted in `getCrossoverFeedback` -- this was likely used in the original `getCellContent` and its absence may cause feedback colors to not appear immediately after guess submission.

## Fix

**File: `src/components/game/WordSearchGrid.tsx`**

1. **Detect typing directly from the `guesses` map instead of relying on `feedback === undefined`**: Check whether the active word has a current guess entry at this cell position. This is unambiguous -- if there's a letter in the guesses map for the active word at this cell, the user is actively working on this word.

2. **When actively typing at a crossover, force the normal (non-split) tile rendering**: Skip the split logic entirely and render a standard white tile with the typed letter in dark text.

3. **Incorporate `letterFeedback` into `getWordFeedback`**: After checking the current guess, also check `letterFeedback` for the active word to ensure immediate feedback display after submission.

### Specific Changes

- Add a direct check: `const isActivelyTypingHere = activeWordId && guesses.has(activeWordId)` for the active word covering this cell, with a current guess letter at this cell index
- Replace `const isActivelyTyping = feedback === undefined` with this more reliable check
- Inside `getWordFeedback` for the active word, after the current guess check (line 206-208), also check `letterFeedback.get(word.id)?.get(cellIndex)` to pick up submitted feedback that may not yet be in `previousFeedback`

