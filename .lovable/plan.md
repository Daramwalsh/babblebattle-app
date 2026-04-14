

## Fix: Keyboard Shows Stale "Present" After Crossover Word Is Solved

### Problem
When a crossing word is solved, the letter at the intersection is confirmed correct for the active (unsolved) word. However, the keyboard still shows that letter as orange/present instead of green/correct (or downgrading other present markers to grey).

### Root Cause
In `deriveGuessState` (gameLogic.ts), solved words are skipped entirely on line 75 (`if (wordObj.is_solved) continue`). This means:
1. Letters confirmed by solved crossing words are never added to `confirmedMap` for the unsolved word
2. The "stale present cleanup" pass (lines 223-293) doesn't know about these confirmed positions, so it can't downgrade stale 'present' entries to 'absent'

Meanwhile `buildKeyboardStateForWord` (feedbackEngine.ts) does mark prefilled letters as 'correct', but only for letters that appear in the active word's prefilled guess string — it doesn't help downgrade 'present' for the same letter at OTHER positions.

### Fix

**src/lib/gameLogic.ts** — Add a pass after crossover propagation (before stale present cleanup) that incorporates confirmed letters from solved crossing words:

1. After the crossover propagation block (~line 183) and before the stale present cleanup (~line 223), add a new pass:
   - For each unsolved word, check its cells for intersections with solved words
   - At each intersection, add the solved word's letter to `confirmedMap` for the unsolved word
   - Also merge the 'correct' status into `keyboardMap` for that unsolved word

This ensures the stale present cleanup has full knowledge of confirmed positions — including those from solved crossovers — and can properly downgrade stale 'present' entries.

### Files to modify
- `src/lib/gameLogic.ts` — add solved-crossover confirmation pass (~10 lines) between crossover propagation and stale present cleanup

