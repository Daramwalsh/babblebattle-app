

## Problem: Gazumped Detection Never Triggers

### Root Cause: Race Condition with Duplicate History Entries

The gazumped check runs inside the `game_guesses INSERT` realtime handler. It compares correct positions between both players from the guess history for that word. However, by the time the `INSERT` event arrives, the solving guess is **already in the history** — causing a duplicate that breaks the comparison.

Here's the race:

```text
1. Opponent submits correct guess via RPC
2. RPC inserts guess, marks word solved, switches turn
3. Opponent's client broadcasts 'turn_taken' signal (line 1547)
4. Current player receives broadcast → syncBoardFromServer('broadcast_turn')
5. Sync FETCHES all guesses from DB (including the solving guess)
6. allGuessHistoryRef is rebuilt with solving guess included
7. THEN the game_guesses INSERT realtime event arrives
8. Line 767 appends the solving guess AGAIN → DUPLICATE
9. priorHistory = wordHistory.slice(0, -1) removes only ONE copy
10. Remaining copy has all-correct feedback → opponentCorrectPositions = ALL
11. myCorrect > opponentCorrect → FALSE → gazumped never triggers
```

The same race also happens via `syncBoardFromServer('turn_to_me')` triggered by the `games UPDATE` realtime event (turn switch), which can arrive before the `game_guesses INSERT`.

### Fix

**File: `src/pages/Game.tsx`** — Two changes:

1. **Deduplicate on append (line ~767)**: Before appending the opponent's guess to `allGuessHistoryRef`, check if the history already contains a guess with the same `word_id`, `guess` text, and `userId`. If it does, skip the append. This prevents the duplicate that poisons the gazumped comparison.

2. **Deduplicate in gazumped check (line ~788)**: As a safety net, when building `priorHistory`, deduplicate entries by `(guess, userId)` to ensure the comparison is always accurate even if other code paths introduce duplicates.

### Technical Details

```typescript
// At line ~765, before appending:
const existingArr = updatedHistory.get(g.word_id) || [];
const isDuplicate = existingArr.some(
  e => e.guess.toUpperCase() === g.guess.toUpperCase() && e.userId === g.user_id
);
if (!isDuplicate) {
  const arr = [...existingArr];
  arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id });
  updatedHistory.set(g.word_id, arr);
}
```

This is a minimal, targeted fix that addresses the race condition without restructuring the sync architecture.

