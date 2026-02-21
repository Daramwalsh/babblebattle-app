

# Fix: Clear Stale Letters at Crossover Cells When Opponent Guesses

## Problem
When your opponent guesses on a crossing word, your previous guess letters still show at the crossover cell. The opponent's guess should overwrite/clear your stale letter at that shared position.

## Root Cause
In `Game.tsx`, when an opponent's guess arrives via realtime (line 381-416), only the **opponent's word** state is updated (`previousGuesses`, `previousFeedback`, etc.). The **user's active word** guess buffer and previous guess data at the crossover cell position are left untouched, so the grid keeps rendering the user's old letter.

## Fix (one file change)

### `src/pages/Game.tsx` -- Realtime handler (~line 381-416)

After updating the opponent's word state, add logic to clear crossover cells in all other words:

1. Get the cells of the opponent's guessed word
2. For every **other** unsolved word, check if any of its cells overlap with the opponent's word
3. For each overlapping cell, clear that position in:
   - `guesses` (the current typing buffer) -- so a stale typed letter doesn't mask the opponent's guess
   - `previousGuesses` for that other word -- so the user's old guess letter at the crossover position is removed

This way, the grid's `getCellContent` will fall through to the crossing-word check (lines 183-195) and display the opponent's latest letter with its feedback color, instead of showing the user's stale letter.

### Why this is enough
The rendering logic in `WordSearchGrid.tsx` already handles showing crossing word feedback at lines 183-195. The only reason it wasn't working is that stale data in the active word's buffers was being returned first (lines 197-207 and 210-219). Clearing those positions lets the existing crossing-word logic take over naturally.
