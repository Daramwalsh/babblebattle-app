
# Fix Word Distribution Bug in Board Generation

## Problem
The board generator has a bug where word distribution targets are not properly tracked between two placement passes, causing significantly more words to be placed than intended.

### Root Cause
In `src/lib/wordSearchGenerator.ts`:
- **Pass 1** (strict intersection, lines 706-732) places words and increments a local `placed` counter, but never decrements `bucket.target`
- **Pass 2** (relaxed placement, lines 737-762) checks `bucket.target > 0` -- since Pass 1 never updated it, Pass 2 sees the full original target and places additional words

This effectively allows up to **double** the intended word count per bucket.

### Example
For the "4-letter" bucket (target: 10):
- Pass 1 places 8 words, `placed = 8`, but `bucket.target` stays at 10
- Pass 2 sees `bucket.target = 10` and tries to place 10 MORE 4-letter words
- Result: up to 18 four-letter words instead of 10

## Fix

### File: `src/lib/wordSearchGenerator.ts`

**Change in Pass 1** (around line 727): After successfully placing a word, decrement `bucket.target` instead of (or in addition to) incrementing `placed`. This way, by the time Pass 2 runs, `bucket.target` reflects only the **remaining** unfilled quota.

Replace:
```
placed++;
```
With:
```
placed++;
bucket.target--;
```

And update the Pass 1 loop condition from `placed < bucket.target` to simply check `bucket.target > 0`, keeping it consistent with Pass 2:
```
while (bucket.target > 0 && poolIdx < pool.length) {
```

This single change ensures Pass 2 only fills what Pass 1 could not, keeping the overall distribution aligned with the intended percentages:
- 8-10 letters: 2 words (~3%)
- 7 letters: 3 words (~5%)
- 6 letters: 4 words (~7%)
- 5 letters: 6 words (~10%)
- 4 letters: 10 words (~16%)
- 3 letters: 13 words (~21%)
- 2 letters: 23 words (~38%)
