

# Technical Audit & Refactor Plan (Iteration 3)

## What Was Already Fixed

The previous iteration successfully addressed:
- Centralized shared types in `src/types/game.ts` (GameWord, GameData, etc.)
- Extracted `deriveGuessState`, `buildBannerGuess`, `enrichBannerFeedbackWithPurple` to `src/lib/gameLogic.ts`
- Memoized `usedKeys` with `useMemo`
- Fixed `gamesWon` to use `player_stats` table
- Added toasts for login/signup errors in Index.tsx
- Added toasts for password validation in Profile.tsx
- Fixed `onKeyPress` -> `onKeyDown` in FriendsList.tsx and NewGame.tsx
- Gated test user code behind `import.meta.env.DEV`
- WordSearchGrid.tsx now imports `GameWord` from shared types

## Remaining Issues

### Critical

1. **Game.tsx is still 1,683 lines** — the god component was not decomposed into hooks. All realtime subscription logic (~400 lines), guess submission (~430 lines), keyboard handling, and initial load remain in one file. This was the #1 item from prior audits and remains unaddressed.

### High

2. **Silent error handling in FriendsList.tsx** — `sendFriendRequest` silently returns on "User not found" (line 201), "Can't add yourself" (line 207), and "Already friends" (line 220-229). No toast or user feedback.

3. **Silent error handling in Profile.tsx** — `handleAvatarUpload` (line 118), `handleUpdateProfile` (line 135), `handleBlockUser` (lines 177-178) all `console.error` without user feedback. `handleChangePassword` success has no toast confirmation.

4. **Dashboard.tsx `profile` is still `any`** (line 37) — was flagged previously but not fixed.

5. **`pendingFriendRequests` is still `any[]`** in Dashboard.tsx (line 44).

6. **Pervasive `(supabase.rpc as any)` and `(supabase.from(...) as any)` casts** — 15+ occurrences across Game.tsx, Dashboard.tsx, NewGame.tsx, FriendsList.tsx, GameInvites.tsx. These defeat type safety. The Supabase generated types in `src/integrations/supabase/types.ts` should be leveraged or extended.

7. **`GuessRecord.feedback` is typed as `any`** in `src/types/game.ts` (line 79) — should be `Array<'correct' | 'present' | 'absent'>`.

### Medium

8. **No JSDoc on any component** — Game.tsx header comment was added, but FriendsList, GamesList, GameInvites, Dashboard, Profile, NewGame, WordSearchGrid, Keyboard, and all sub-components lack documentation.

9. **Realtime reconnect pattern duplicated** across Game.tsx, GamesList.tsx, FriendsList.tsx, GameInvites.tsx — identical backoff logic in each.

10. **Premium square sets duplicated** between WordSearchGrid.tsx (lines 31-55) and scrabbleValues.ts — should be a single source.

### Low

11. **`profile` in Profile.tsx is `Record<string, any>`** (line 21) — should use `ProfileData` from types/game.ts.

---

## Implementation Plan (Critical + High)

### Step 1: Extract Game.tsx into custom hooks

Split the 1,683-line component into five focused hooks:

**`src/hooks/useGameLoader.ts`** (~150 lines)
- Auth check, initial game fetch, dictionary/word pool loading, board generation/reconstruction
- Word insertion for new games
- Initial guess hydration via `deriveGuessState`
- Returns: `{ game, setGame, words, setWords, board, userId, dictionary, loading, ... }`

**`src/hooks/useGameRealtime.ts`** (~250 lines)
- Full realtime channel lifecycle: create, subscribe, reconnect with backoff
- Handlers for: game_guesses INSERT, game_words UPDATE, games UPDATE, broadcast events
- Gazumped detection logic
- Crossover propagation from opponent guesses
- Returns: `channelRef`

**`src/hooks/useGameGuessState.ts`** (~100 lines)
- Owns all guess-related state: guesses, letterFeedback, previousGuesses, previousFeedback, perWordUsedKeys, confirmedCorrect, allGuessHistory
- Owns all corresponding refs
- Exposes `syncBoardFromServer` (the authoritative sync function)
- Exposes state setters and `getPrefilledGuess`

**`src/hooks/useGameSubmission.ts`** (~300 lines)
- `handleEnter`: validation, bidirectional cross-word dictionary check, RPC call, optimistic updates, crossover propagation, chain-solve handling, score animations, turn switching
- Returns: `{ handleEnter, isSubmitting }`

**`src/hooks/useGameKeyboard.ts`** (~50 lines)
- `handleKeyPress`, `handleBackspace`, global `keydown` listener
- Ref-based forwarding pattern for stale-closure safety

The Game.tsx component becomes ~200 lines: hook composition + JSX rendering.

### Step 2: Add user-facing error toasts to FriendsList.tsx

- Line 201: `toast({ title: "User not found", description: "No user with that username exists." })`
- Line 207: `toast({ title: "Can't add yourself", variant: "destructive" })`
- Lines 220-229: `toast({ title: "Already friends" })` or `toast({ title: "Request sent!" })` on success
- Line 240: `toast({ title: "Request already sent" })`
- Line 249: `toast({ title: "Error", description: error.message, variant: "destructive" })`

### Step 3: Add user-facing error toasts to Profile.tsx

- Line 118 (avatar upload failure): `toast({ title: "Upload failed", description: err.message, variant: "destructive" })`
- Line 135 (profile update failure): `toast({ title: "Update failed", description: err.message, variant: "destructive" })`
- Line 135 (profile update success): `toast({ title: "Profile updated" })`
- Line 163 (password change success): `toast({ title: "Password updated" })`
- Line 164 (password change failure): `toast({ title: "Failed to change password", description: err.message, variant: "destructive" })`
- Lines 177-178 (block user not found / self-block): Add toasts

### Step 4: Fix remaining `any` types

- **Dashboard.tsx line 37**: `profile: ProfileData | null` (import from types/game.ts)
- **Dashboard.tsx line 44**: Type `pendingFriendRequests` with a proper interface
- **types/game.ts line 79**: Change `feedback: any` to `feedback: Array<'correct' | 'present' | 'absent'>`
- **types/game.ts line 82**: Change `crossover_feedback?: any` to `crossover_feedback?: CrossoverFeedbackEntry[] | null`
- **Profile.tsx line 21**: Use `ProfileData` instead of `Record<string, any>`

### Step 5: Add JSDoc to all components and hooks

Add JSDoc headers to every exported component and hook:
- All new hooks from Step 1
- FriendsList, GamesList, GameInvites, GameChat, GameMenu
- WordSearchGrid, Keyboard, PlayerCardsWithNotch
- Dashboard, Profile, NewGame, Auth, Index
- All utility functions in gameLogic.ts, dictionaryLoader.ts, wordSearchGenerator.ts

---

## Technical Details

The hook decomposition preserves the existing ref-mirroring pattern. Each hook owns its own `useState`/`useRef` pairs internally and exposes only what the parent component needs. Hooks communicate through shared refs passed as parameters — this is the existing architecture, just organized into separate files.

```text
Game.tsx (composition + JSX)
  ├── useGameLoader()        → game, words, board, userId, dictionary
  ├── useGameGuessState()    → guess Maps, syncBoardFromServer
  ├── useGameRealtime()      → channelRef (side-effect only)
  ├── useGameSubmission()    → handleEnter, isSubmitting
  └── useGameKeyboard()      → (side-effect only: global listener)
```

The hooks will receive refs to each other's state where cross-cutting access is needed (e.g., `useGameRealtime` needs `wordsRef`, `guessesRef`). This avoids circular dependencies while maintaining the stale-closure safety that the ref pattern provides.

