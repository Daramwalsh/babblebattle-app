

# Directional Feedback Triangles for Crossover Tiles

## Problem
At crossover squares (where a horizontal and vertical word intersect), a letter's "present" (orange) or "absent" (gray) feedback may differ between the two words. Currently, the tile shows a single color, which can be misleading.

## Design

Each crossover tile with mixed feedback will be split into two triangles:
- **Horizontal word** feedback shown as a triangle pointing left-to-right (occupying the left half of the tile as a triangle)
- **Vertical word** feedback shown as a triangle pointing top-to-bottom (occupying the top half of the tile as a triangle)

The two triangles together fill the entire tile with a diagonal split.

### Feedback Combinations at Crossovers

| Horizontal Word | Vertical Word | Rendering |
|---|---|---|
| correct | correct | Fully green (no change) |
| present | present | Fully orange (no change) |
| absent | absent | Fully gray (no change) |
| present | absent | Orange triangle (horizontal) + Gray triangle (vertical) |
| absent | present | Gray triangle (horizontal) + Orange triangle (vertical) |
| present | none yet | Orange triangle (horizontal) + White/default triangle (vertical) |
| absent | none yet | Gray triangle (horizontal) + White/default triangle (vertical) |
| none yet | present | White triangle (horizontal) + Orange triangle (vertical) |
| none yet | absent | White triangle (horizontal) + Gray triangle (vertical) |

When both feedbacks match, the tile stays fully that color (no split needed).

## Technical Approach

### 1. Gather feedback from both directions at crossover cells

Extend `getCellContent` (or add a new helper) to return feedback for **both** the horizontal and vertical words at a given cell, not just the first match found. The return type will include:
- `horizontalFeedback`: 'correct' | 'present' | 'absent' | null
- `verticalFeedback`: 'correct' | 'present' | 'absent' | null
- `isCrossover`: boolean

### 2. Render split triangles using CSS clip-path

When the cell is a crossover with differing feedback, render two overlapping div layers inside the tile:
- **Layer 1** (horizontal word): `clip-path: polygon(0 0, 100% 0, 0 100%)` -- top-left triangle
- **Layer 2** (vertical word): `clip-path: polygon(100% 0, 100% 100%, 0 100%)` -- bottom-right triangle

Each layer gets the background color corresponding to its word's feedback (orange, gray, or white).

### 3. Color mapping
- `correct` = green-500
- `present` = orange-500
- `absent` = gray-500
- `null` (no feedback yet) = white (default tile color)

### Files Modified
- `src/components/game/WordSearchGrid.tsx` -- main changes to cell content resolution and rendering logic

