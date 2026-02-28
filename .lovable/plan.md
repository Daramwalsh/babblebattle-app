

## Fix: Purple feedback at crossover tiles ignoring already-solved letter positions

### Problem
At a crossover tile, when you guess a letter that is "present" in the active word, the system checks if the letter also exists in the crossing word to decide between orange (present in both) and purple (present in one direction only). However, it does a naive `includes()` check -- it does not account for letter occurrences that are already solved (green) in the crossing word.

**Example:** Word "ENG" crosses another word at the "N" position. You guess "EGG". The middle G lands on the crossover tile. G exists in "ENG" (3rd letter), so the system counts it as "present in the crossing word" and shows purple. But if G is already solved at its correct position in the crossing word (or the only occurrence of G in ENG is at a position already confirmed correct), the letter should be treated as a duplicate with no remaining availability -- meaning it should be grey/absent, not purple.

### Root Cause
In `evaluateCrossoverFeedback()` (line 70), the check `word.word.toUpperCase().includes(letter.toUpperCase())` counts ALL occurrences of a letter in the crossing word, even those already locked in as correct (green). It should subtract already-confirmed-correct positions before deciding if the letter is still "present."

### Fix
Update `evaluateCrossoverFeedback()` to use proper Wordle-style duplicate letter logic for the crossing word:

1. Count how many times the letter appears in the crossing word's target
2. Subtract positions where that letter is already confirmed correct (from `previousFeedback`)
3. Only count the letter as "present" in that word if remaining availability is greater than zero

```text
Before (line 68-72):
  // Check if letter exists anywhere in this word's target OR has stored 'present' feedback
  const storedFb = previousFeedback.get(word.id)?.get(cellIndex);
  if (storedFb === 'present' || word.word.toUpperCase().includes(letter.toUpperCase())) {
    presentInCount++;
  }

After:
  // Check if letter is still available in this crossing word after accounting for solved positions
  const storedFb = previousFeedback.get(word.id)?.get(cellIndex);
  if (storedFb === 'present') {
    presentInCount++;
  } else {
    // Count total occurrences of this letter in the crossing word
    const upperLetter = letter.toUpperCase();
    const targetLetters = word.word.toUpperCase().split('');
    let totalCount = targetLetters.filter(l => l === upperLetter).length;

    // Subtract positions already confirmed correct for this letter
    const wordFeedback = previousFeedback.get(word.id);
    if (wordFeedback) {
      for (let i = 0; i < targetLetters.length; i++) {
        if (targetLetters[i] === upperLetter && wordFeedback.get(i) === 'correct') {
          totalCount--;
        }
      }
    }

    // Only count as present if there are remaining unsolved occurrences
    if (totalCount > 0) {
      presentInCount++;
    }
  }
```

This ensures that when all occurrences of a letter in the crossing word are already solved at their correct positions, the letter is treated as "absent" from the crossing word's perspective. The result: the crossover tile shows grey (or stays orange from the active word) instead of incorrectly showing purple.

### Files Changed
- `src/components/game/WordSearchGrid.tsx` -- Update `evaluateCrossoverFeedback()` function (lines 68-72)

