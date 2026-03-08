

## Problem

When you solve a word, the `previousFeedback` stored for adjacent unsolved words can become stale. For example, a tile might show as 'present' (orange) or 'absent' (grey) in a crossing word, but now that the solved word's letters are fully known, those color indicators may be misleading. The current code cleans up state for the solved word itself (lines 1352-1356 in Game.tsx) and applies crossover updates, but does **not** re-evaluate the feedback of other adjacent unsolved words.

## Solution

After solving a word (including chain-solved words), trigger `syncBoardFromServer('word_solved')` to re-derive all board state from the server. The `deriveGuessState` function already correctly skips solved words during crossover propagation and feedback computation, so a full re-sync will produce accurate, up-to-date color coding for all remaining unsolved words.

## Technical Details

**File: `src/pages/Game.tsx`** — In the word-solved branch (around line 1416-1418, after crossover updates are applied and before `setActiveWordIdSafe(null)`), add a call to `syncBoardFromServer('word_solved')`. This re-fetches the guess history and words from the server and re-runs `deriveGuessState` with the updated solved status, ensuring no stale feedback persists on adjacent words.

This approach is safe because:
- `syncBoardFromServer` already handles concurrent calls via the sync guard (`isSyncingRef`)
- The word-solved animation takes ~1-2 seconds, providing natural delay for the network round-trip
- `deriveGuessState` already filters solved words from crossover propagation (line 147: `if (w.is_solved) continue`)

