

## Purple Crossover Tiles for Double-Orange Feedback

### What This Changes
When a tile sits at the intersection of two words and has "present" (orange) feedback for **both** directions, it will display as **purple** instead of orange. Once one of those words gets solved (or the letter becomes "correct"/green in one direction), the tile reverts to standard orange for the remaining unsolved direction.

### How It Works Today
- Crossover tiles currently show directional orange bars (left/right for horizontal, top/bottom for vertical) to indicate which word has "present" feedback
- The `getCellContent` function returns a single feedback value per cell, prioritizing the active word

### Implementation Plan

**1. Enhance crossover feedback detection in `getCellContent` (`src/components/game/WordSearchGrid.tsx`)**
- For cells that belong to two words, gather feedback from both words' `previousFeedback` maps
- Return a new feedback type `'both-present'` when both intersecting words have `'present'` feedback at that cell
- If one word has `'correct'` and the other has `'present'`, keep showing green (existing behavior) -- the "present" direction effectively reverts to orange once rendered individually

**2. Add purple tile styling (`src/components/game/WordSearchGrid.tsx`)**
- Add a new condition in the tile color logic (around lines 353-362):
  - `feedback === 'both-present'` renders with `bg-purple-500 text-white`
- This sits alongside the existing green, orange, and gray conditions

### Technical Details

- The `getCellContent` return type's `feedback` field will accept a new `'both-present'` value
- For the "third priority" section (non-active unsolved words, lines 240-258), when a cell belongs to two unsolved words and both have `'present'` feedback, return `'both-present'`
- For the "first priority" section (active word, lines 158-222), when the active word has `'present'` feedback and a crossing unsolved word also has `'present'`, return `'both-present'`
- When either crossing word is solved or has `'correct'` feedback, the existing green logic takes precedence -- no purple is shown
- The directional orange bar rendering for crossover tiles will be replaced by a solid purple fill when both directions are "present"

