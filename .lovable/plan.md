

Change the gazumped threshold check from `myCorrectPositions.size > wordLen / 2` to `myCorrectPositions.size > Math.floor(wordLen / 2)` to avoid fractional comparison issues with odd-length words.

**File: `src/pages/Game.tsx`** — Update the comparison to use `Math.floor(wordLen / 2)` instead of `wordLen / 2`.

