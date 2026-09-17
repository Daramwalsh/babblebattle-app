# Fix: crossover letter results getting forgotten

## What you're seeing

In the game you screenshotted, the horizontal word was once guessed as **MIDST**, putting an **M** on the shared tile. The server correctly recorded "M is not in the vertical word (RAVEN)". Later guesses (SWANG) replaced that shared tile with an **S**, and at that moment the earlier **M** result was thrown away — so when you select the vertical word, the **M** key still looks untested (white) instead of grey.

This is confirmed from the game's stored guesses: the MIDST guess carries an "M — absent" result for the vertical word, and the app discards it purely because the tile now displays a different letter.

## Why it happens

When the board state is rebuilt from guess history, each stored crossover result is skipped entirely if the letter currently shown on that shared tile is different. That guard is right for the tile colour (you shouldn't colour an S using an M's result), but it also throws away the permanent fact it carries: that letter was ruled in or out for that word, forever.

## The fix

Keep the guard for tile colouring, but always keep the letter-level knowledge:

- A superseded "absent" result still greys that letter on the crossing word's keyboard.
- A superseded "present" result still marks the letter orange/purple on that keyboard.
- A superseded "correct" result still counts as a confirmed letter at that position (correctness never expires).
- Tile colours and prefilled letters keep behaving exactly as they do now.

The same rule is applied to live results arriving mid-turn so the board matches after a reload.

## Technical detail

- `src/lib/gameLogic.ts` — in `deriveGuessState`, the persisted `crossover_feedback` loop currently `continue`s when the current letter at that index differs. Replace the early `continue` with a branch: skip only the `prevFbMap` write, and still run the `keyboardMap` merge (`mergeKeyboardFeedback`) and, for `correct`, the `confirmedMap` write.
- `src/lib/feedbackEngine.ts` — `applyCrossoverUpdates` already merges keyboard state unconditionally; no change expected, verified against the new behaviour.
- Add a unit test in `src/test/` covering: word A guessed with letter X at the crossing cell returning absent, then word A guessed again with letter Y at the same cell — word B's keyboard must still show X as absent.
