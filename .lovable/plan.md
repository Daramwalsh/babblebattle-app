

# Technical Audit & Refactor Plan

## Prioritized Audit

### Critical

1. **Game.tsx is a 2,000-line god component** with 30+ useState, 15+ useRef mirrors, and all game logic (fetch, realtime, guess submission, keyboard, gazumped, animations, crossover propagation) in one file. Unmaintainable and untestable.

2. **Duplicated `GameWord` interface** — identical definition in `Game.tsx` (line 37) and `WordSearchGrid.tsx` (line 11). `getWordLen` and `wordOrLen` helpers also duplicated.

3. **Duplicated banner-guess restoration logic** — the same ~20-line block building the `lastGuess` banner appears in `syncBoardFromServer` (lines 574-593) AND the initial `fetchGame` effect (lines 711-730).

4. **`gamesWon` stat is incorrect** — Profile.tsx line 70 counts games where `p.score > 0` instead of comparing against the opponent's score. A player who scores 5 but loses 5-20 is counted as a "win".

### High

5. **Silent error handling everywhere** — Profile.tsx password change silently returns on validation failure (lines 141-144) with no user feedback. Login/signup errors in Index.tsx go to `console.error`. FriendsList operations ("User not found", "Already friends", self-add) silently return.

6. **Pervasive `any` typing** — `profile` state in Dashboard (line 37) and Profile (line 19) is `any`. RPC calls cast through `(supabase.rpc as any)`. `pendingFriendRequests` (line 44) and `blockedUsers` (line 35) are `any[]`.

7. **`usedKeys` recomputes every render** — The 45-line IIFE (lines 441-486) runs nested loops over all words and cells on every render cycle, even when unrelated state changes. Should be memoized.

8. **Deprecated `onKeyPress`** — Used in FriendsList.tsx (line 372) and NewGame.tsx (line 380). Should be `onKeyDown`.

9. **Test user code bundled in production** — Index.tsx contains `ensureFriendshipAfterLogin`, `loginAsTestUser`, `handleTestLogin` (lines 97-151) with hardcoded test credentials. Bundled into production even though gated behind `?debug=1`.

### Medium

10. **No JSDoc/TSDoc comments** on any component, hook, or utility function.
11. **Realtime reconnect pattern duplicated 4 times** (Game.tsx, GamesList.tsx, FriendsList.tsx, GameInvites.tsx).
12. **`deriveGuessState` is a 200-line function** with no inline documentation.

### Low

13. **Module-level mutable state** in `wordSearchGenerator.ts` (`ACTIVE_DICTIONARY`).
14. **Premium square sets duplicated** between `WordSearchGrid.tsx` and `scrabbleValues.ts`.

---

## Implementation Plan (Critical + High items)

### Step 1: Extract shared types to `src/types/game.ts`

Create a single `GameWord` interface, `getWordLen`, and `wordOrLen` helpers. Update imports in `Game.tsx` and `WordSearchGrid.tsx` to eliminate duplication.

### Step 2: Extract `buildBannerGuess` helper

Create `src/lib/buildBannerGuess.ts` — a pure function that takes a guess record, words, userId, participants, and the `enrichBannerFeedbackWithPurple` callback, and returns the `lastGuess` object. Used by both `syncBoardFromServer` and the initial load effect to eliminate the duplicated 20-line block.

### Step 3: Extract Game.tsx into custom hooks

Split the 2,000-line component into focused hooks. The component itself becomes ~250 lines of composition and JSX.

```text
src/hooks/
├── useGameLoader.ts       # Auth check, initial fetch, dictionary, board generation
├── useGameRealtime.ts     # RT channel setup, reconnect, INSERT/UPDATE/broadcast handlers
├── useGameGuessState.ts   # All guess Maps + refs, deriveGuessState, syncBoardFromServer
├── useGameSubmission.ts   # handleEnter with RPC, optimistic updates, crossover propagation
└── useGameKeyboard.ts     # handleKeyPress, handleBackspace, global keydown listener
```

Each hook receives refs to shared mutable state (preserving the existing ref-based architecture for stale-closure safety). The Game component composes them:

```typescript
const { game, words, board, userId, dictionary, loading, ... } = useGameLoader(gameId);
const { syncBoardFromServer, ... } = useGameGuessState(gameId, userId, words, ...);
useGameRealtime(gameId, userId, gameRef, wordsRef, syncBoardFromServer, ...);
const { handleEnter } = useGameSubmission(...);
useGameKeyboard(handleKeyPress, handleBackspace, handleEnter);
```

### Step 4: Memoize `usedKeys`

Wrap the current IIFE in `useMemo` with dependencies on `activeWordId`, `perWordUsedKeys`, `words`, `previousFeedback`, `previousGuesses`, `board`.

### Step 5: Fix `gamesWon` calculation in Profile.tsx

Query opponent scores from `game_participants` for completed games and compare. A game is "won" only if the player's score exceeds all opponents' scores.

### Step 6: Add user-facing error toasts

- **Profile.tsx**: Toast for "Current password required", "Password must be 6+ characters", "Passwords don't match", "Current password incorrect", upload failures, block failures.
- **Index.tsx**: Toast for login/signup errors instead of `console.error`.
- **FriendsList.tsx**: Toast for "User not found", "Already friends", "Can't add yourself".

### Step 7: Replace `any` with proper types

- Create `ProfileData` interface for profiles table rows.
- Type `pendingFriendRequests` and `blockedUsers` arrays.
- Type RPC return values explicitly instead of casting through `(supabase.rpc as any)`.

### Step 8: Fix deprecated `onKeyPress`

Replace with `onKeyDown` + `e.key === 'Enter'` filter in FriendsList.tsx and NewGame.tsx.

### Step 9: Isolate test user code

Move test login functions behind a lazy-loaded component or `import()` so they're tree-shaken from production bundles, or gate them behind `import.meta.env.DEV`.

### Step 10: Add JSDoc/TSDoc documentation

Add JSDoc to all exported components, hooks, utility functions, and the `deriveGuessState` transformer. Add inline "why" comments for the crossover propagation algorithm and the ref-mirroring pattern.

---

## Technical Details

The ref-mirroring pattern (useState + useRef pairs) is preserved because realtime handlers and the global keydown listener need access to current values without re-subscribing. The hooks will encapsulate these pairs internally, exposing only the state values and setter functions needed by the component.

Each hook will be a standalone file with full TSDoc, accepting typed parameters rather than relying on component-level closures. This makes them independently testable.

The `syncBoardFromServer` function stays in `useGameGuessState` since it primarily mutates guess-related state, but receives callbacks for game/word updates from the parent.

