

## Revised Gazumped Logic

**Current behavior**: Triggers if *you* had >50% correct positions when the opponent solves a word.

**New behavior**: Triggers when both players have guessed at a word, and the solver had *fewer* correct positions than the other player before solving it. The player who was "ahead" gets gazumped.

### Changes

**File: `src/pages/Game.tsx`** (lines 761-785) — Replace the gazumped detection block:

1. From `allGuessHistoryRef`, count unique correct positions for **each player** on the solved word (filtering by `userId`)
2. The solver is `g.user_id`. The other player is the current user (since this runs in the opponent's Realtime handler, `g.user_id` is the opponent/solver)
3. Compare: if `myCorrectPositions.size > opponentCorrectPositions.size` (i.e., the current user had more progress but the opponent solved it), trigger gazumped
4. Also require that the current user had at least 1 correct position (they were actually working on it)
5. Keep the existing game-ending suppression check
6. Remove the crossover-based inflation from `confirmedCorrectRef` — only count direct guess feedback to make the comparison fair (both players measured the same way)

This means: "You had more green letters than your opponent on this word, but they solved it first — you've been gazumped!"

