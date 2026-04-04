

# Fix: Stale 'Present' (Orange) Feedback After Crossing Word Solved

## Problem

When a crossing word gets solved (e.g., "UP"), a letter like P becomes confirmed at its correct position in the active word. However, the previous guess feedback still shows P as 'present' (orange) at other positions — it should be downgraded to 'absent' (grey) because P's only occurrence is now accounted for.

This is a Wordle letter-counting issue: the server feedback was correct at guess time, but once a crossing word is solved and confirms where P sits, any 'present' P at other positions becomes stale.

## Solution

Add a post-processing pass at the end of `deriveGuessState` that retroactively adjusts stale 'present' feedback based on confirmed correct positions (from direct guesses AND solved crossing words).

## What changes

**`src/lib/gameLogic.ts`** — `deriveGuessState()`:

After all crossover propagation and feedback application (after line ~211, before the return), add a "stale present cleanup" pass:

1. For each unsolved word with `previousFeedback`, collect all confirmed correct positions for that word from `confirmedCorrect` **plus** positions occupied by solved crossing words
2. For each position with 'present' feedback, get the letter and count:
   - How many times that letter appears in confirmed positions (the "supply")
   - How many times that letter appears in the guess with 'correct' feedback (already green in this guess — these are accounted for)
   - The remaining unaccounted supply = confirmed count - correct-in-guess count
3. If unaccounted supply > 0, downgrade up to that many 'present' entries for that letter to 'absent' (the confirmed positions satisfy the letter's presence)

This covers the common case: P is confirmed at position 0 via solved crossing word → P at position 3 with 'present' feedback becomes 'absent'.

Also update the `perWordUsedKeys` (keyboard state) for the same letter: if all 'present' entries for a letter have been downgraded, and 'correct' is already set via confirmed, the keyboard naturally shows green. But if 'present' was the only entry in the keyboard map, downgrade it to 'absent' there too.

## Technical Details

| Change | Location |
|---|---|
| Add stale-present cleanup pass | `src/lib/gameLogic.ts` — end of `deriveGuessState()` |

Single file, ~30 lines of new code. No database or UI changes needed — the grid and keyboard already consume `previousFeedback` and `perWordUsedKeys` correctly; they just need accurate data.

