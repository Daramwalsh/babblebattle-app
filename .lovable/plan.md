

## Fix: Remove duplicate/subset words in the same direction

### Problem
During board generation, when words are placed in parallel, the system can end up with two words occupying the same direction on the same line -- one being a substring of the other. For example, "ONE" might be placed vertically, and then parallel placement extends the contiguous letters so that a longer word like "BONE" or "ONES" exists in the same column. The discovery pass (lines 880-903) correctly finds the longer word, but the shorter "ONE" remains in the word list too. Players should only need to solve the word that spans the full contiguous space.

### Root Cause
The final discovery pass uses `extractAllSequences()` which finds maximal contiguous letter runs. It then adds any new valid sequences. However, it never checks whether an *existing* (explicitly placed) word is now fully contained within a longer word in the same direction on the same line. Both the short and long word end up in the final `words` array.

### Fix
Add a post-processing deduplication step after the discovery pass (after line 903) that removes any word that is a proper subset of another word in the same direction along the same row/column.

**Logic:**
1. For each pair of words sharing the same direction:
   - If both are horizontal, check if they're on the same row and one's column span is entirely within the other's
   - If both are vertical, check if they're on the same column and one's row span is entirely within the other's
2. If word A is fully contained within word B (same direction, same line, A's start >= B's start, A's end <= B's end), remove word A
3. Keep only the longest word spanning each contiguous run

**Implementation in `src/lib/wordSearchGenerator.ts`:**

After the discovery pass (line 903), add:

```text
// Deduplicate: remove words that are subsets of longer words in the same direction
const toRemove = new Set<number>();
for (let i = 0; i < words.length; i++) {
  for (let j = 0; j < words.length; j++) {
    if (i === j) continue;
    const a = words[i];
    const b = words[j];
    if (a.direction !== b.direction) continue;

    if (a.direction === 'horizontal') {
      if (a.startRow !== b.startRow) continue;
      const aEnd = a.startCol + a.word.length - 1;
      const bEnd = b.startCol + b.word.length - 1;
      // a is contained within b
      if (a.startCol >= b.startCol && aEnd <= bEnd && a.word.length < b.word.length) {
        toRemove.add(i);
      }
    } else {
      if (a.startCol !== b.startCol) continue;
      const aEnd = a.startRow + a.word.length - 1;
      const bEnd = b.startRow + b.word.length - 1;
      // a is contained within b
      if (a.startRow >= b.startRow && aEnd <= bEnd && a.word.length < b.word.length) {
        toRemove.add(i);
      }
    }
  }
}

if (toRemove.size > 0) {
  const removed = [...toRemove].map(i => words[i].word);
  // Remove in reverse index order to preserve indices
  const sortedIndices = [...toRemove].sort((a, b) => b - a);
  for (const idx of sortedIndices) {
    words.splice(idx, 1);
  }
  console.log(`Removed ${removed.length} subset words: ${removed.join(', ')}`);
}
```

### Files Changed
- `src/lib/wordSearchGenerator.ts` -- Add subset word deduplication after the discovery pass (after line 903)

