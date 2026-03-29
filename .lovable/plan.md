

# Balance Game Scoring via Smarter Board Generation

## Problem

With current letter values and premium tiles unchanged, score imbalance comes from:
- **23 two-letter words** that are trivially easy low-value fillers — one player can hoover these up
- Long words landing on triple-word or triple-letter squares by chance, creating 40-60 point words that swing the game
- No awareness of premium squares during word placement

## Proposed Changes (all in `src/lib/wordSearchGenerator.ts`)

### 1. Rebalance word-length distribution targets

Reduce short filler words, increase medium-length words that are more equally challenging:

| Length | Current | Proposed |
|--------|---------|----------|
| 8-10   | 2       | 2        |
| 7      | 3       | 4        |
| 6      | 4       | 6        |
| 5      | 6       | 8        |
| 4      | 10      | 12       |
| 3      | 13      | 10       |
| 2      | 23      | 12       |

This shifts the board toward medium-length words (4-6 letters) that take real effort to solve and carry moderate point values, while cutting the 2-letter words nearly in half. The total tile count stays at 98 — fewer short words are offset by more medium words.

### 2. Premium-square-aware placement for long words

Add a placement preference system: when placing words of **6+ letters**, score each candidate position and **penalize** placements where the word lands on triple-word or triple-letter squares. The generator will try non-premium positions first and only fall back to premium positions if no alternative exists.

This prevents lucky high-value word + premium square combos that create insurmountable leads.

### 3. Score-balanced placement ordering

After all words are placed, calculate total potential points on the board. If any single word exceeds **25% of the total board points**, attempt to re-place that word in a position with fewer premium bonuses. This acts as a safety net against outlier words.

## Technical Details

All changes are in **`src/lib/wordSearchGenerator.ts`** only:

- Update `targetCounts` array (line ~685) with new distribution
- Add a `scorePenalty` function that evaluates premium square overlap for a candidate placement
- Modify `tryPlaceWordOnBoard` to sort candidate positions by score penalty (prefer lower-scoring positions for 6+ letter words)
- Add a post-placement rebalance pass that checks for outlier words

No database changes needed — scoring rules and premium tile values stay exactly as they are. Only **new games** are affected.

