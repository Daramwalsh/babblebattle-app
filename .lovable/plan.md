

# Chain Completion on Crossover Tiles (Even for Incorrect Guesses)

## Problem
The `submit_game_guess` database function wraps its chain completion logic inside `IF v_is_correct THEN`. This means if you guess incorrectly but place a correct letter on a crossover tile, the crossing word won't be auto-completed and you won't earn its points -- even if every position in that crossing word is now confirmed correct.

## Solution
Move the chain completion loop so it also runs when a crossover update contains at least one `'correct'` feedback entry, not only when the direct guess is correct.

### Database Migration
Modify `submit_game_guess` to change:

```text
IF v_is_correct THEN
  ... mark word solved, award points ...
  ... chain completion loop ...
END IF;
```

To:

```text
IF v_is_correct THEN
  ... mark word solved, award points ...
END IF;

-- Run chain completion when the guess is correct OR any crossover produced a 'correct' hit
v_has_correct_crossover := false;
IF jsonb_array_length(v_crossover) > 0 THEN
  FOR i IN 0..jsonb_array_length(v_crossover)-1 LOOP
    IF (v_crossover->i->>'feedback') = 'correct' THEN
      v_has_correct_crossover := true;
      EXIT;
    END IF;
  END LOOP;
END IF;

IF v_is_correct OR v_has_correct_crossover THEN
  ... chain completion loop (unchanged) ...
END IF;
```

This is the only change needed. The chain completion loop already checks all confirmation sources (solved words, direct guess feedback, and crossover entries) so the logic itself is correct -- it just wasn't being triggered.

### No Frontend Changes
The frontend already handles chain-solved words from the `chain_solved` response field. Points display, word list updates, and game completion all work automatically.

