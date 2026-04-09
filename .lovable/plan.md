# Fix Vertical Selection Layout — Match Design

## Problem

The vertical word selection currently has the utility bar (Guess, History, Info) at the **bottom** horizontally, and the backdrop extends to the right. The design shows these elements on the **left side** stacked vertically, with premium tabs on the right.

## Changes — `src/components/game/WordSearchGrid.tsx`

### 1. Backdrop sizing for vertical (~lines 244-261)

For vertical words, extend the backdrop to the **left** instead of right:

- `leftPad = pad + 44` (space for guess text + buttons on the left)
- `rightPad = pad + 16` (space for premium tabs on the right)
- Remove the extra `+32` bottom padding for vertical (no bottom bar)
- Keep horizontal layout unchanged

```
const leftPad = isVertWord ? pad + 44 : pad;
const rightPad = isVertWord ? pad + 16 : pad;
const bottomExtra = isVertWord ? 0 : 32;
// ...
left: tlRect.left - gridRect.left - leftPad,
width: brRect.right - tlRect.left + leftPad + rightPad,
height: brRect.bottom - tlRect.top + topPad + pad + bottomExtra,
```

### 2. Utility bar layout for vertical (~lines 652-692)

Detect vertical direction. When vertical, render the utility bar as a **vertical column on the left side** instead of a horizontal row at the bottom:

- Position: `left-0 top-0 bottom-0` with fixed width (~40px)
- Stack: Guess value text, History button, Info button vertically with `flex-col` and centered alignment
- The "Guess:" text renders vertically with line breaks (Guess: on one line, value on next)



### 4. Premium tabs remain on right (no change)

Already positioned at `left: '100%'` for vertical — correct per design.

## Summary

Three adjustments: backdrop extends left, utility bar becomes vertical column on the left. Horizontal layout unchanged.