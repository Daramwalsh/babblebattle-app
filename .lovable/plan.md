

# Fix Crossover Tile Validation for Unguessed Words

## Problem
When you guess a word and a letter lands on a crossover tile, the validation only checks if that letter matches the crossing word at the exact crossover position (green check). It never checks whether the letter **appears anywhere** in the crossing word. This means the orange/purple/grey distinction fails entirely when the crossing word has no guesses.

## Fix

### File: `src/components/game/WordSearchGrid.tsx` (lines 320-336)

Replace the current Pass 2 and purple logic with a single comprehensive crossover evaluation that checks each crossing word for both positional match AND word-level inclusion:

```
// Pass 2: evaluate letter against ALL crossing words for crossover color logic
if (bestLetter && intersecting.length >= 2) {
  let correctForAny = false;
  let presentInCount = 0;

  for (const { word, cellIndex } of intersecting) {
    if (bestLetter.toUpperCase() === word.word[cellIndex]?.toUpperCase()) {
      correctForAny = true;
      break;
    }
    if (word.word.toUpperCase().includes(bestLetter.toUpperCase())) {
      presentInCount++;
    }
  }

  if (correctForAny) {
    bestFeedback = 'correct';         // Green: right letter, right position in at least one word
  } else if (presentInCount >= 2) {
    bestFeedback = 'present';         // Orange: letter exists in both words, wrong position in both
  } else if (presentInCount === 1) {
    bestFeedback = 'both-present';    // Purple: letter exists in only one word
  } else {
    bestFeedback = 'absent';          // Grey: letter not in either word
  }
}
```

This replaces lines 320-336 (the old Pass 2 positional-only check and the separate `presentCount`-based purple check). The key difference: it uses `word.word.toUpperCase().includes(...)` to check if the letter appears **anywhere** in each crossing word, not just at the crossover position. This works regardless of whether the crossing word has any previous guesses.

