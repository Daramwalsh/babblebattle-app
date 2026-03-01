

## Server-Side Only Validation (No Server Dictionary Check)

### Goal
Remove all duplicate client-side feedback logic. The server computes Wordle feedback and crossover tile colors; the client renders them. Target words are hidden from the client to prevent cheating. Dictionary validation stays client-side only -- no server-side dictionary table needed.

### Architecture Change

```text
BEFORE:
  Client checks dictionary (instant) --> kept
  Client computes Wordle feedback locally (~50 lines) --> removed
  Client computes crossover propagation using word.word --> removed
  Client calls RPC, ignores feedback response --> changed
  Client sees all target words in game_words --> fixed

AFTER:
  Client checks dictionary (instant) --> kept as-is
  Client sends guess to RPC
  RPC computes feedback + crossover updates + chain completions
  RPC returns everything; client renders it
  Client never sees unsolved target words
```

### Phase 1: Expand `submit_game_guess` RPC

Update the existing RPC to return three additional fields alongside `is_correct` and `points`:

1. **`feedback`**: The Wordle color array (already computed as `v_feedback`, just not returned). One-line change.

2. **`crossover_updates`**: For each cell where the guessed word intersects another unsolved word, compute whether the guessed letter is `correct`, `present`, or `absent` relative to that crossing word. Uses the same two-pass letter-count approach already in the RPC. Returns `[{word_id, index, letter, feedback}]`.

3. **`chain_solved`**: After marking crossover greens, check if any unsolved word now has ALL positions confirmed correct (from this guess plus previously solved intersections). If so, auto-solve it, award points, and include it in the response as `[{word_id, word (revealed), points}]`. Recurse for chain completions.

No server-side dictionary validation -- the RPC trusts that the client already validated the word. Invalid words submitted via the API will just get "all absent" feedback, which is harmless.

### Phase 2: Create `game_words_safe` View

A database view that masks unsolved words:

```text
CREATE VIEW game_words_safe AS
SELECT
  id, game_id, start_row, start_col, direction, points,
  is_solved, solved_by_user_id, created_at,
  length(word) AS word_length,
  CASE WHEN is_solved THEN word ELSE NULL END AS word
FROM game_words;
```

Apply RLS policies matching existing `game_words` policies. The client queries this view instead of the table.

### Phase 3: Refactor Client Code

**`src/pages/Game.tsx`**:

1. **Fetch words from `game_words_safe`** instead of `game_words`. Update `GameWord` interface: `word` becomes `string | null`, add `word_length: number`.

2. **Delete lines 953-1001** (client-side Wordle feedback computation -- the two-pass letter counting, pre-decrement, letter frequency maps).

3. **Refactor `handleEnter` for incorrect guesses**: Instead of computing feedback locally then calling RPC and ignoring the response:
   - Call RPC first
   - Use returned `feedback` array to populate `previousFeedback`, `letterFeedback`, `perWordUsedKeys`, `confirmedCorrect`
   - Use returned `crossover_updates` to populate crossing word state (replaces lines 1009-1100 propagation logic)
   - Show a brief disabled state on the keyboard while waiting (~100-300ms)

4. **Refactor `handleEnter` for correct guesses** (lines 882-951): The chain completion iteration currently accesses `word.word` at crossing positions. Replace with the server's `chain_solved` response which returns all auto-completed words.

5. **Refactor `submitGuess` helper** (line 1135): Update to use expanded RPC response.

6. **Board generation** (lines 430-439): When the client creates a new game and inserts words, it has the words temporarily. After insert, on subsequent loads (or for the opponent), words come from `game_words_safe` with `word: null` for unsolved.

7. **`reconstructBoardFromWords`**: For unsolved words (null word), use `word_length` + position data to place cells without actual letters. Letters only appear via guesses/feedback.

**`src/components/game/WordSearchGrid.tsx`**:

1. **Delete `evaluateCrossoverFeedback` function** (lines 54-95): This accesses `word.word` directly to determine purple/orange colors. No longer needed since the server computes crossover feedback.

2. **Update `GameWord` interface**: `word` becomes `string | null`, add `word_length: number`.

3. **Remove all `word.word[cellIndex]` comparisons**: Lines 64, 256, 311 all compare against the hidden target. Replace with logic that reads from `previousFeedback` maps (now populated authoritatively by the server).

4. **Simplify `getCellContent`**: Crossover colors come from stored feedback. Solved words still show letters (the view reveals `word` when `is_solved = true`).

5. **Update `cellToWordMap` computation** (line 116): Currently uses `word.word` to determine cell count. Change to use `word_length` for unsolved words.

**`src/lib/wordSearchGenerator.ts`**:

1. **`reconstructBoardFromWords`**: Accept `word: string | null` + `word_length: number`. For unsolved words, fill grid cells with a placeholder (e.g., empty string) since the actual letters are hidden.

2. **`getCellsForWord`**: May need a variant that accepts `word_length` instead of a word string for positioning.

### Latency Handling

Guesses now wait for the server before showing colors. This adds ~100-300ms. Mitigate by:
- Disabling the keyboard briefly with a subtle loading indicator
- The dictionary check is still instant, so invalid words get immediate rejection without any server call
- The UX remains snappy for the common case

### Files Changed

| File | Summary |
|------|---------|
| Database migration | Expand `submit_game_guess` return to include `feedback`, `crossover_updates`, `chain_solved` |
| Database migration | Add crossover + chain-completion logic to the RPC |
| Database migration | Create `game_words_safe` view with word masking + RLS |
| `src/pages/Game.tsx` | Remove ~120 lines of client feedback/propagation logic, use server response instead |
| `src/components/game/WordSearchGrid.tsx` | Remove `evaluateCrossoverFeedback`, remove `word.word` access, simplify to feedback-map rendering |
| `src/lib/wordSearchGenerator.ts` | Handle null words in board reconstruction |
| `src/integrations/supabase/types.ts` | Will auto-update with new view/RPC types |

### Risks

- **RPC complexity**: The crossover + chain logic in SQL is more involved, but it becomes the single source of truth -- no more divergence bugs
- **Board rendering without words**: Grid layout uses `start_row`, `start_col`, `direction`, and `word_length` -- all available without the actual word. Letters on the grid come only from guesses and server feedback.
- **Existing saved games**: Games already in progress have guesses with feedback stored in `game_guesses`. The `deriveGuessState` function (lines 53-130) still works since it reads from stored feedback, not target words.

