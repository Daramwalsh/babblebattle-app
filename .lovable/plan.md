## Goal
Once every tile of a given letter on the board has been correctly placed (via solved words / crossover-revealed cells), prevent that letter from being typed in any further guess, and visually disable its key in the on-screen keyboard.

## Approach
The client-side board masks unsolved letters, so it cannot compute per-letter totals on its own. We need the server to expose an aggregate letter-frequency map for the game (safe — no position info, no individual word reveal). Solved counts are derived client-side from solved cells whose letters the client already knows.

## Steps

### 1. Server: expose letter counts (Supabase migration)
Add an RPC `get_game_letter_counts(p_game_id uuid)` returning `jsonb` like `{"A": 4, "B": 1, ...}`. It sums letter occurrences across every cell of every word in `game_words` for that game (caller must be a participant). Counts all tiles including crossovers double-counted only once — i.e., we aggregate over the unique cell set (solved or not). Implementation: iterate words, expand to cells with row/col, dedupe by `(row,col)`, then count letters.

### 2. Client: fetch letter counts after game load
In `useGameLoader`, after `finalWords` is set, call the new RPC and expose `boardLetterCounts: Map<string, number>` from the hook. One-shot fetch per game.

### 3. Client: derive solved letter counts and exhausted set
In `Game.tsx`, compute (memoized on `solvedCells` + `board`):
- `solvedLetterCounts`: for each cell key in `solvedCells`, read `board[row][col].letter` (always populated for solved cells since `reconstructBoardFromWords` fills letters from solved words), increment the map for that letter.
- `exhaustedLetters = new Set(letters where solvedLetterCounts[L] >= boardLetterCounts[L])`.

### 4. Block typing of exhausted letters
- In `Game.tsx` `handleKeyPress`, early-return if `exhaustedLettersRef.current.has(key)` (use a ref so the global keydown listener sees latest value without re-subscribing).
- In `Keyboard.tsx`, accept new prop `exhaustedKeys?: Set<string>`. In `handleKeyClick` for a letter key, ignore if exhausted. Visually: render exhausted letters with `disabled` styling (reduced opacity, no hover, cursor not-allowed) — keep the existing `absent`/colour state but layer a disabled treatment on top so the user still sees it's a "used up" key.

### 5. Visual treatment
Keep current key colour (most exhausted letters will already be `correct` green), add `opacity-50` and `pointer-events-none` when exhausted, plus a thin strikethrough or muted border to make "fully placed" obvious without breaking the existing 3D scrabble style.

## Technical notes
- The RPC must be `security definer` with a participant check (`exists (select 1 from game_participants where game_id = p_game_id and user_id = auth.uid())`).
- No change to `submit_game_guess` server-side validation needed; the client block is sufficient for UX. (Server already validates dictionary + position.) If we want a hard server guarantee we could add a check, but not requested.
- The `usedKeys` map / feedback engine is unchanged — exhaustion is a separate orthogonal concept.
- All work is presentation + a single read-only RPC.

## Files touched
- `supabase/migrations/<new>.sql` — RPC
- `src/hooks/useGameLoader.ts` — fetch + expose `boardLetterCounts`
- `src/pages/Game.tsx` — compute `exhaustedLetters`, block in `handleKeyPress`, pass to `Keyboard`
- `src/components/game/Keyboard.tsx` — `exhaustedKeys` prop + disabled styling
- `src/integrations/supabase/types.ts` — regenerated RPC types
