

## Fix: Wordle Feedback Algorithm for Duplicate Letters

### Problem
When guessing "TWEED" for the target word "TUBED", the first E (position 3) is incorrectly marked as "present" (orange). Since the only E in "TUBED" is at position 4 -- which matches the second E in "TWEED" (green) -- the first E should be "absent" (gray).

### Root Cause
The **server-side SQL function** `submit_game_guess` uses a naive single-pass algorithm with `position()` to check if a letter exists anywhere in the target word. This does not account for:
1. Letters already matched as "correct" (green) consuming the available count
2. Duplicate letters in the guess exceeding the count in the target

The client-side code (Game.tsx lines 691-741) already has the correct two-pass Wordle algorithm, but the feedback **stored in the database** comes from the broken server-side function. This stored feedback is used when loading previous guesses and on page reload.

### Solution
Rewrite the feedback section of the `submit_game_guess` SQL function to use a proper two-pass algorithm:

**Pass 1 -- Greens:** Mark exact position matches as "correct" and decrement that letter's available count.

**Pass 2 -- Oranges/Grays:** For remaining positions, check if the letter still has remaining count. If yes, mark "present" and decrement. If no, mark "absent".

### Technical Details

**Database migration:** Replace the feedback loop in `submit_game_guess` with:

```text
Step 1: Build a letter frequency map from the target word
Step 2: Create a feedback array initialized to 'absent'
Step 3: First pass - mark greens and decrement counts
Step 4: Second pass - mark remaining letters as present or absent
        based on remaining counts
```

The SQL will use arrays and loops instead of the current single-pass `position()` approach. No changes needed to the client-side code since it already has the correct algorithm -- once the server stores correct feedback, everything will be consistent.

**Files changed:**
- New migration SQL file (to `CREATE OR REPLACE FUNCTION submit_game_guess`)

**No client-side changes required.**

### Impact
- Fixes all duplicate-letter feedback bugs going forward
- Existing incorrect feedback stored in the database for past guesses will remain as-is (only affects display of old previous guesses)
- No schema changes, no new tables or columns

