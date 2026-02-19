
# Fix: Word Placement Adjacency Bug in Board Generator

## The Problem

The board generator sometimes places a word adjacent to (rather than crossing over) an existing word along the same axis. This results in two separate words appearing as one continuous sequence on the board, even though they are tracked as separate words internally.

In the screenshot, a 2-letter word sits directly to the left of the highlighted horizontal word, making them look like one long word. The 2-letter word should have been placed as a crossover (sharing a cell) rather than appended side-by-side.

## Root Cause

The bug is in the `hasInvalidAdjacent` function in `src/lib/wordSearchGenerator.ts` (lines 305-338).

When placing a word, the function checks each cell that will receive a NEW letter (non-intersection cells). For these cells, it looks for perpendicular neighbors -- e.g., when placing a vertical word, it checks for letters to the left and right.

The flawed logic:

```text
// Current code (lines 325-335 for vertical word placement):
if (col > 0 && board[row][col - 1].letter) {
    const horizWord = findWordAtPosition(board, row, col - 1, 'horizontal');
    if (horizWord.length === 1) {
        return true;   // Only rejects if neighbor is a lone letter
    }
    // BUG: If horizWord.length >= 2, placement is ALLOWED
}
```

The code only rejects the placement when the adjacent letter is a standalone character (length 1). When the neighbor is part of an existing multi-letter word, the placement is allowed -- but this means the new letter gets appended to that existing word, extending it into an unintended longer sequence.

The same bug exists for horizontal word placement (lines 312-324) checking above/below neighbors.

## The Fix

For non-intersection cells (cells where the word will place a NEW letter), **any** perpendicular neighbor should make the placement invalid. A valid crossover occurs only at intersection cells (where both words share the same letter at the same position), which are already skipped by the `hasExistingLetter` check on line 310.

### Changes to `src/lib/wordSearchGenerator.ts`

Replace the perpendicular neighbor checks in `hasInvalidAdjacent` (lines 312-338) to reject placement whenever a perpendicular neighbor has any letter at all, regardless of that neighbor's word length:

```text
// For horizontal words: reject if there's ANY letter above or below a new cell
if (direction === 'horizontal') {
    if (row > 0 && board[row - 1][col].letter) {
        return true;
    }
    if (row < size - 1 && board[row + 1][col].letter) {
        return true;
    }
}
// For vertical words: reject if there's ANY letter left or right of a new cell
else {
    if (col > 0 && board[row][col - 1].letter) {
        return true;
    }
    if (col < size - 1 && board[row][col + 1].letter) {
        return true;
    }
}
```

This ensures that new letters can only be placed in cells with no perpendicular neighbors at all, while intersection cells (where two words intentionally share a letter) continue to work correctly because they are skipped earlier in the loop.

## Impact

- Existing games are unaffected since boards are stored by word placements and reconstructed via `reconstructBoardFromWords`, which doesn't use this validation logic.
- New games will generate boards where all adjacent words properly intersect (share cells) rather than being appended side-by-side.
- The generator may place slightly fewer words per board in edge cases where it previously relied on invalid adjacencies, but the relaxed placement pass will compensate.
