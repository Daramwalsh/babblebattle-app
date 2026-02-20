

# Fix: Direction String Mismatch Causing Crossover Letters to Disappear

## Root Cause

In `WordSearchGrid.tsx` line 174, the direction check uses `'across'`:

```tsx
if (word.direction === 'across') {
  horizontalWords.push({ word, cellIndex });
} else {
  verticalWords.push({ word, cellIndex });
}
```

But the actual direction values stored in the database and used throughout the codebase (`wordSearchGenerator.ts`) are `'horizontal'` and `'vertical'` -- never `'across'`. As a result:

- **Every word** falls into `verticalWords` regardless of its actual direction
- `horizontalWords` is always empty
- `isCrossover` is always `false`
- At crossover cells, only the first word found (`verticalWords[0]`) is considered -- if that's not the active word, the typed letter from the active word is invisible

## Fix

**File: `src/components/game/WordSearchGrid.tsx`** (line 174)

Change:
```tsx
if (word.direction === 'across') {
```

To:
```tsx
if (word.direction === 'horizontal') {
```

This single-character fix correctly categorizes words into `horizontalWords` and `verticalWords`, enabling:
- Proper crossover detection (`isCrossover = true` when both arrays are non-empty)
- Correct per-direction feedback for split triangle tiles
- Active word's typed letter always displayed at crossover cells

