
Objective
- Make board state reliably refresh with the latest opponent guess exactly when turn ownership changes to the local player, without adding polling.
- Clean up and de-duplicate realtime logic so state updates are consistent, maintainable, and well-commented.

What I found in the current implementation (Game.tsx)
1) Realtime logic is fragmented
- Guess-state logic exists in multiple places:
  - initial load guess hydration
  - `game_guesses INSERT` handler
  - turn-change catch-up in `games UPDATE`
  - unused fetch helpers (`fetchGuessesData`, etc.)
- These paths do not apply identical transformations, so they can drift.

2) Turn-change catch-up is partial
- Current turn catch-up fetches only one latest opponent guess and does not fully apply all logic used in the live insert path (keyboard aggregation, confirmed positions, crossover conflict clearing, full history reconciliation).
- This can leave stale board overlays/letters in edge cases.

3) Turn-transition detection can be brittle
- Catch-up currently depends on `gameRef.current` comparisons that can be stale during rapid event timing.
- If events are delayed/reordered, turn may update but guess visuals may still lag.

4) Local transient input can conflict with authoritative state
- `guesses` / `activeWordId` can preserve local in-progress visuals that may mask opponent updates after handoff unless explicitly reconciled.

Implementation plan
1) Introduce a single authoritative “board sync” function (inside `src/pages/Game.tsx`)
- Add one internal async helper, e.g. `syncBoardFromServer(reason)`, that fetches in parallel:
  - `games` minimal turn/status
  - `game_words`
  - `game_participants`
  - `game_guesses` (full ordered set for that game)
- This helper will be the only path that rehydrates board/guess-derived state from DB snapshots.

2) Centralize guess-state derivation into one pure transformer
- Create one reusable function that receives `savedGuesses + currentWords` and returns:
  - `allGuessHistory`
  - `previousGuesses`
  - `previousFeedback`
  - `perWordUsedKeys`
  - `confirmedCorrect`
  - optional `lastGuess` (latest opponent guess)
- Use the exact same transformer for:
  - initial load
  - turn handoff catch-up
  - subscribe/reconnect catch-up
- Remove duplicated guess parsing blocks to prevent future divergence.

3) Make turn-handoff sync deterministic
- In `games UPDATE` handler, when new turn is local user and game is active:
  - always call `syncBoardFromServer("turn_to_me")` (guarded to avoid duplicate concurrent calls)
- Add a lightweight in-flight guard ref (e.g. `isSyncingRef`) plus last-sync marker (e.g. last seen `updated_at` or timestamp) to avoid redundant overlapping fetches.
- Keep this as event-driven, not interval-based.

4) Keep fast realtime updates, but unify application path
- Retain `game_guesses INSERT` for immediate UI responsiveness.
- Refactor it to call shared helper(s) for applying incoming guess payloads, so live path and catch-up path produce consistent state mutations.
- If desired for simplicity and correctness, on turn-to-me we favor full snapshot over incremental patching.

5) Resolve transient-state conflicts on turn handoff
- On successful turn-to-me sync:
  - clear stale typing buffer for words that should reflect server truth (or fully reset `guesses` if safer)
  - clear/normalize `activeWordId` when needed so old local selections don’t override refreshed opponent guess visuals
- Ensure this does not affect solved-word rendering or score cards.

6) Reuse same sync on channel (re)subscribe
- Replace ad-hoc subscribe catch-up with the same `syncBoardFromServer("subscribed")`.
- This closes race windows consistently with one code path and clear comments.

7) Clean code + comments pass
- Add concise comments only at key boundaries:
  - why we sync on turn-to-me
  - why snapshot rehydrate is authoritative
  - why we guard concurrent syncs
- Remove unused helper functions after consolidation to reduce confusion.

Files to update
- `src/pages/Game.tsx` (primary refactor, no database/schema changes required)

Performance and reliability characteristics
- No polling introduced.
- One authoritative fetch bundle only on:
  - channel subscribe/reconnect
  - turn handoff to local player
- This keeps DB load low while eliminating stale-board edge cases.

Validation checklist (end-to-end)
1) Two-player live test:
- A makes guess -> B sees updated board/feedback immediately when turn flips.
- Repeat across multiple turns, including repeated guesses and crossing words.

2) Reconnect/race test:
- Temporarily throttle/disrupt one client network, then restore.
- Confirm on re-subscribe and next turn handoff the board fully reconciles without manual refresh.

3) State-conflict test:
- Leave a partially typed local guess, let opponent play, then regain turn.
- Confirm stale local letters do not mask opponent’s latest guess.

4) Regression checks:
- Scores, solved-word highlighting, last-guess banner, and guess history remain correct.
- No extra noisy toasts or repeated turn notifications.

Technical notes
- No Supabase migration needed.
- Maintain stable long-lived channel pattern already used.
- Prefer one authoritative snapshot hydrator to avoid subtle divergence bugs across incremental handlers.
