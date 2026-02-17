

## Fix: Letter Feedback Following Standard Wordle Rules

### Problem
When you guess a letter correctly (green) in one attempt, then guess that same letter in a wrong position on a later attempt, it incorrectly shows as orange ("present") instead of gray ("absent"). This happens because the game only remembers feedback from the **most recent** guess, losing track of green positions discovered in earlier guesses.

### How Wordle Rules Work
- Green: letter is in the correct position
- Orange: letter is in the word but in a different position, AND there are still undiscovered instances of that letter remaining
- Gray: letter is not in the word, OR all instances of that letter have already been accounted for (found green)

### Root Cause
The `previousFeedback` map stores only the **last guess's** feedback per word. When calculating the next guess, the pre-decrement logic checks this map for previously confirmed green positions -- but if the most recent guess didn't also have the correct letter in that position, the green knowledge is lost.

### Solution
Introduce a new **accumulated correct positions** map (`confirmedCorrect`) per word that persists all green discoveries across every guess, independent of individual guess feedback.

### Technical Details

**File: `src/pages/Game.tsx`**

1. Add new state: `confirmedCorrect` -- a `Map<string, Map<number, string>>` mapping word ID to a map of position to confirmed letter. This is the "permanent memory" of all green discoveries for each word.

2. Update the feedback algorithm (around line 660):
   - After the first pass (marking greens in current guess), merge any new greens into `confirmedCorrect`
   - Before the second pass (marking oranges), pre-decrement `targetLetterCounts` for ALL positions in `confirmedCorrect` that the current guess did NOT match (replacing the current `prevFb` logic)
   - This ensures that if position 2 was confirmed green in guess #1, and the current guess has a different letter at position 2, that letter's count is still reduced -- preventing a false orange

3. Update state persistence (line 703-706): After each guess, merge new greens into `confirmedCorrect`

4. Update the "word solved" reset (line 647-650): Clear `confirmedCorrect` entry when a word is solved

5. Update the cross-word green propagation (lines 735-742): When a green letter is propagated to a crossing word, also add it to `confirmedCorrect` for that word

6. Update `fetchGuessesData` and initial load: Build `confirmedCorrect` from the full guess history (all guesses, not just the latest), accumulating every green position discovered

This change is purely in the feedback calculation logic and does not affect the UI components or database schema.

