# Fix Vertical Word Selection Layout

## Problem

For vertical words, the backdrop and tabs don't account for direction:

- Backdrop always adds extra top space (for horizontal tabs) and bottom space (for utility bar), but vertical words need extra **left** space for tabs and the utility bar should still be at the bottom
- Premium tabs currently extend to the **left** (`right: '100%'`), which is incorrect per the design, they should be on right 
- The utility bar renders horizontally at the bottom regardless of direction — this is fine, but the backdrop sizing needs adjustment

## Changes — `src/components/game/WordSearchGrid.tsx`

### 1. Direction-aware backdrop sizing (~lines 243-258)

Detect whether the active word is vertical by checking if `minRow !== maxRow && minCol === maxCol`. Then:

- **Horizontal (current behavior)**: `topPad = pad + 16` for tabs above, bottom gets `+32` for utility bar
- **Vertical**: `leftPad = pad + 16` for tabs to the left, `topPad = pad` (no extra top), bottom still gets `+32` for utility bar at bottom

```
const isVert = activeWordBounds.minCol === activeWordBounds.maxCol 
            && activeWordBounds.minRow !== activeWordBounds.maxRow;
const leftPad = isVert ? pad + 16 : pad;
const topPad = isVert ? pad : pad + 16;
```

Update backdrop `top`, `left`, `width`, `height` to use `leftPad` and `topPad` accordingly.

### 2. Vertical premium tabs to the right

Current `right: '100%'` positioning is incorrect. The tab text alignment uses `alignItems: 'center'` which is already fine for vertical. The tabs should be on right

### 3. Utility bar stays horizontal at bottom for both orientations (no change needed)

The bottom bar with "Guess:", History, and Info buttons stays at the bottom in both layouts.

### 4. Points badge vertical positioning (check ~lines 711-714)

For vertical words, the badge is at top-left — this should remain unchanged.

## Summary

Single change area: the backdrop sizing calculation needs to become direction-aware, allocating left padding for vertical tabs instead of top padding. 