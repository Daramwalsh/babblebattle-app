

## Fix Stale Crossover Feedback at Shared Tiles

### Problem

The crossover system has a data staleness bug in `deriveGuessState` that causes incorrect feedback colors at crossover tiles, making it appear as though two words are fighting over the same cell.

### Root Cause

In `deriveGuessState`, two separate loops run sequentially:

1. **Crossover propagation** (lines 151-182): Processes all guesses chronologically, writes the most recent letter to crossing words, and **clears** feedback at crossover positions.
2. **Crossover feedback application** (lines 184-206): Processes all guesses chronologically and re-applies persisted `crossover_feedback` entries.

The problem: Loop 2 blindly re-applies crossover feedback from **older** guesses even when the letter at that position has since been overwritten by a newer guess. For example:

```text
1. Player guesses "HELLO" for Word A -- position 2 at the crossover gets "L"
   Server returns crossover_feedback: Word B position 4 = "L", feedback = "present"

2. Player guesses "STAMP" for Word B -- position 4 at the crossover gets "M"  
   Server returns crossover_feedback: Word A position 2 = "M", feedback = "absent"
```

After the propagation loop, both words correctly show "M" at the crossover (most recent letter wins), and feedback is cleared. But then the crossover_feedback loop re-applies the OLD entry from step 1: it sets Word B position 4 to feedback "present" -- but "present" was computed for letter "L", not the current letter "M". This produces incorrect/confusing tile colors.

### Fix

**In `deriveGuessState` crossover_feedback application (line ~190):** Before applying a crossover_feedback entry, verify the letter currently stored in `prevGuessMap` at that position matches the entry's letter. If it doesn't, the feedback is stale and should be skipped.

```typescript
// Before applying, check the letter still matches
const currentPrevGuess = prevGuessMap.get(entry.word_id) || '';
if (currentPrevGuess[entry.index] && 
    currentPrevGuess[entry.index].toUpperCase() !== entry.letter.toUpperCase()) {
  continue; // Stale feedback -- letter was overwritten by a newer guess
}
```

This ensures only feedback matching the currently-displayed letter is applied, preventing the "dual word" confusion at crossover tiles.

### Files Changed

| File | Change |
|------|--------|
| `src/pages/Game.tsx` | Add letter-match guard in `deriveGuessState` crossover_feedback loop (~line 190) |

### Risk

Low -- this is a pure guard clause that prevents stale data from being applied. It doesn't change any write paths or server logic.

