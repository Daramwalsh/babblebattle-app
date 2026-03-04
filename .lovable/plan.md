

## Root Cause Analysis

The bug is in the **crossover feedback "present" calculation** inside `submit_game_guess` (lines 243-267 of the latest migration).

When determining whether a guessed letter at a crossover tile should be marked **"present"** (orange) or **"absent"** (grey) in the crossing word, the algorithm:

1. Counts total occurrences of that letter in the crossing word's target
2. Subtracts positions already confirmed as "correct" from **direct guesses** on that crossing word
3. If remaining > 0, marks it "present"

**The problem**: It only checks `game_guesses WHERE word_id = crossing_word_id` for confirmed greens. It does **not** account for:

- **Crossover confirmations**: Letters confirmed as "correct" at positions in the crossing word via guesses on *other* words (stored in `crossover_feedback` JSONB on those other words' guess records)
- **Solved crossing words' tiles covering positions**: If another solved word covers a tile of the crossing word, that position's letter is effectively confirmed but not counted

This means the letter count available for "present" is inflated — the algorithm thinks there are still unconfound instances of a letter when they've actually been confirmed through crossover propagation, leading to false orange/purple highlights.

### Example from the screenshot

The word "DITTO" (top right) has O and I highlighted as orange/present. But looking at the keyboard, O and I are already green from other words. The crossover tiles where O and I sit were already confirmed correct through other solved crossing words. The algorithm didn't subtract those crossover-confirmed positions, so it incorrectly reported "present" instead of "absent."

---

## Fix Plan

### 1. Update `submit_game_guess` RPC — crossover "present" logic

In the crossover feedback section (around line 243), after counting `v_letter_total` and `v_confirmed_count` from direct guesses, **also** count positions in the crossing word that have been confirmed correct via crossover feedback from other guesses:

```sql
-- After existing v_confirmed_count loop, add:
-- Count positions confirmed via crossover feedback from OTHER guesses
FOR v_prev_guess IN
  SELECT crossover_feedback FROM game_guesses
  WHERE game_id = p_game_id
    AND crossover_feedback IS NOT NULL
LOOP
  FOR m IN 0..jsonb_array_length(v_prev_guess.crossover_feedback)-1 LOOP
    IF (v_prev_guess.crossover_feedback->m->>'word_id')::uuid = v_cross_word.id
       AND (v_prev_guess.crossover_feedback->m->>'feedback') = 'correct'
       AND upper(v_prev_guess.crossover_feedback->m->>'letter') = v_guess_letter THEN
      v_confirmed_count := v_confirmed_count + 1;
    END IF;
  END LOOP;
END LOOP;

-- Also count positions covered by solved words intersecting this crossing word
-- (letters from solved words that match v_guess_letter at crossing positions)
```

Additionally, check positions in the crossing word that are covered by **already-solved words** sharing those cells. For each position in the crossing word, if a solved word occupies that cell and the target letter there equals `v_guess_letter`, increment `v_confirmed_count`.

### 2. Account for current guess's own crossover accumulation

The `v_crossover` array is built iteratively. If a single guess produces multiple crossover "correct" entries for the same crossing word, earlier entries should be factored into later calculations. Add a check against the already-built `v_crossover` array entries for the same `v_cross_word.id`.

### 3. No client-side changes needed

The client renders whatever feedback the server returns. Fixing the server logic will correct the orange/purple display and keyboard coloring automatically.

