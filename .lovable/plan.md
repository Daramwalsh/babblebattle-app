

## Fix Crossover Tile Persistence and Field Name Bug

### Critical Bug Found
The `submit_game_guess` RPC returns crossover updates with field name `index`, but the client (line 980) destructures it as `position`. This means `cu.position` is always `undefined`, so **no crossover updates from the server are being applied**. This is the root cause of crossover tiles not updating.

### Changes

**1. Database Migration: Add `crossover_feedback` column + update RPC**

- Add `crossover_feedback JSONB DEFAULT NULL` column to `game_guesses`
- Update the `submit_game_guess` RPC INSERT statement to persist `v_crossover` into the new column
- No RLS changes needed (existing policies cover the column automatically)

**2. Fix field name mismatch in `src/pages/Game.tsx`**

Change the `crossover_updates` type (line 980) from `position` to `index`:
```typescript
crossover_updates: Array<{ word_id: string; index: number; letter: string; feedback: ... }>
```
Update all references from `cu.position` to `cu.index` (lines 1080-1081).

**3. Fix `deriveGuessState` to include correct guesses in crossover propagation**

Line 139: Remove `g.is_correct` from the skip condition so correctly guessed words' letters propagate to crossing words.

After propagating letters, read `crossover_feedback` from each guess (requires fetching this new column in all query locations) and apply it:
- Write feedback into `prevFbMap` for the crossing word
- If feedback is `correct`, write into `confirmedMap`

**4. Update guess queries to include `crossover_feedback`**

Three locations fetch `game_guesses`:
- `syncBoardFromServer` (line 354)
- Initial load (line 519)
- Both need `crossover_feedback` added to the select

**5. Fix realtime handler (lines 682-693)**

Stop unconditionally deleting `confirmedCorrect` at overlap positions. Instead:
- If the new letter at the overlap matches the confirmed letter, keep the confirmation
- Only clear if the letter actually changed

Apply crossover feedback from the realtime payload's `crossover_feedback` column (available since it's a column on the `game_guesses` table).

**6. Fix `handleEnter` correct-guess branch**

Add crossover_updates processing after a correct guess (currently only done for incorrect guesses). The solved word's letters at crossover positions should update `confirmedCorrect` and `previousFeedback` for crossing words.

### Files Changed

| File | Summary |
|------|---------|
| Database migration | Add `crossover_feedback` column; update RPC INSERT to persist crossover data |
| `src/pages/Game.tsx` | Fix `position` -> `index` bug; update `deriveGuessState` to handle correct guesses + stored crossover feedback; fix realtime handler; add crossover processing to correct-guess branch; update queries to select `crossover_feedback` |

### Risk
- The field name fix alone (`position` -> `index`) will immediately unblock crossover updates for the local player
- The persistence + deriveGuessState changes ensure crossovers survive page reloads and are visible to opponents

