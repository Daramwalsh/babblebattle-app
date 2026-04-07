
Fix the played-word animation selection so it uses the latest primary selected-word guess, not a chain-solved row.

What’s happening
- The real-time submit path in `src/pages/Game.tsx` already animates the correct primary word using `currentActiveId`.
- The wrong word appears when game state is rebuilt from saved guesses: `deriveGuessState()` currently picks the first non-chain-solved guess anywhere in the list for `lastGuessOverall`.
- That means if the newest DB row is chain-solved (`GO`) and the next non-chain row is older or mismatched, the restored banner/highlight can still point at the wrong word batch.

Implementation plan
1. Tighten latest-guess selection in `src/lib/gameLogic.ts`
- Change `lastGuessOverall` logic to first identify the newest guess timestamp (the latest batch).
- Within only that latest batch, prefer the first row where `is_chain_solved = false`.
- Fallback to the first row in that same latest batch if needed.
- Apply the same “latest batch first” rule to `lastOpponentGuess` so opponent restore state is also consistent.

2. Keep banner/highlight restoration tied to that primary row
- Continue using `buildBannerGuess()` in `src/hooks/useGameLoader.ts` and `src/hooks/useGameGuessState.ts`.
- No broad refactor needed there; once `deriveGuessState()` returns the correct primary row, both the “You played …” text and `lastPlayedWordId` restore correctly.

3. Verify chain animation behavior stays intact
- Do not change the live celebration sequence in `src/pages/Game.tsx`, since it already:
  - animates the selected word first via `currentActiveId`
  - then animates each `chain_solved` word after delays
- This avoids breaking the intended sequential chain-solve celebrations.

Technical details
- Files:
  - `src/lib/gameLogic.ts`
  - likely no functional edits needed in `src/hooks/useGameLoader.ts`
  - likely no functional edits needed in `src/hooks/useGameGuessState.ts`
- Logic shape:
```text
latestTimestamp = savedGuesses[0]?.created_at
latestBatch = savedGuesses.filter(g => g.created_at === latestTimestamp)

lastGuessOverall = latestBatch.find(g => !g.is_chain_solved) ?? latestBatch[0] ?? null
```
- This keeps the selected word as the restored played word while still allowing chain-solved rows to exist for bonus scoring and sequential animations.

Expected result
- If you played `GROWL` and it chain-solves `GO`, the restored “played” word and highlighted animation target will stay on `GROWL`.
- Chain-solved words can still animate afterward during the live solve flow, but they won’t replace the primary played word on restore/reload.
