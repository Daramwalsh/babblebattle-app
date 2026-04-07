

# Fix: Banner Shows Chain-Solved Word Instead of Primary Guess

## Problem

When GROWL is played and it chain-solves GO, the banner on reload says "GO" instead of "GROWL". Both records share the same `created_at` timestamp and `is_correct = true`, and the wrong one ends up first.

## Solution

Add an `is_chain_solved` flag to `game_guesses` so the primary (player-selected) guess is always distinguishable from auto-solved crossing words. Then use this flag to select the correct banner guess on reload.

## Changes

### 1. Database migration

- Add `is_chain_solved boolean not null default false` column to `game_guesses`
- Update `submit_game_guess` RPC: set `is_chain_solved = true` on the chain-solved INSERT statements (the ones inside the chain-completion loop). The primary guess INSERT stays `false` (default).

### 2. `src/lib/gameLogic.ts` — `deriveGuessState()`

- Update the `lastGuessOverall` selection (line ~57): instead of blindly taking `savedGuesses[0]`, filter to exclude chain-solved records. Pick the first non-chain-solved guess as `lastGuessOverall`.
- Fallback: if all guesses are chain-solved (shouldn't happen), fall back to `savedGuesses[0]`.

### 3. `src/types/game.ts` — `GuessRecord`

- Add `is_chain_solved?: boolean` to the `GuessRecord` interface.

### 4. `src/integrations/supabase/types.ts`

- Will be auto-updated if regenerated; otherwise manually add the column to the game_guesses type.

### 5. Query updates

- Ensure the game_guesses fetch queries (in `useGameLoader.ts` and `useGameGuessState.ts`) include `is_chain_solved` in their SELECT.

## Technical Details

| Change | Location |
|---|---|
| Add `is_chain_solved` column | New migration |
| Update RPC chain-solved INSERT | Same migration |
| Add field to GuessRecord | `src/types/game.ts` |
| Filter banner selection | `src/lib/gameLogic.ts` ~line 57 |
| Include field in queries | `src/hooks/useGameLoader.ts`, `src/hooks/useGameGuessState.ts` |

Existing games will have `is_chain_solved = false` for all rows (the default), which is fine — the banner picks the first non-chain-solved guess, and for old games all are non-chain-solved so `savedGuesses[0]` is used as before.

