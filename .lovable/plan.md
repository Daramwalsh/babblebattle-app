

# Consolidate Letter Validation & Color-Coding Logic

## Problem

Feedback computation and color-coding is fragmented across 4 files with the same patterns reimplemented 3-5 times:

- **Keyboard priority** (`correct > present > absent`) — implemented in `gameLogic.ts:98-107`, `Game.tsx:518-526`, `useGameRealtime.ts:135-148`, `useGameRealtime.ts:276-296`, `Game.tsx:464-477`
- **Crossover propagation** (write letters + clear stale feedback in crossing words) — `Game.tsx:427-477` (correct branch), `Game.tsx:534-621` (incorrect branch), `useGameRealtime.ts:160-242`
- **Purple/orange resolution** at crossover tiles — `WordSearchGrid.tsx:254-283` (active word view), `WordSearchGrid.tsx:336-347` (inactive word view), `Game.tsx:107-136` (keyboard), `gameLogic.ts:269-313` (banner)
- **`'both-present' as any`** cast in WordSearchGrid — a type hack that should be a proper `'purple'` type

The purple rule is also inconsistently applied. The clarified rules:
- **Purple** = letter is `present` in exactly ONE of the two intersecting words
- **Orange** = letter is `present` in BOTH intersecting words  
- **Green** = `correct` in either word (trumps all)
- Keyboard shows **purple for both words** when a letter is purple at an intersection (don't reveal which word it belongs to)

## Plan

### Step 1: Create `src/lib/feedbackEngine.ts`

Single source of truth with pure, documented functions:

```text
feedbackEngine.ts
├── FEEDBACK_PRIORITY           — { correct: 3, purple: 2.5, present: 2, absent: 1 }
├── mergeKeyboardFeedback()     — priority-aware single letter→status merge
├── buildKeyboardStateForWord() — full keyboard Map for one word from perWordUsedKeys + prefilled + purple pass
├── applyCrossoverUpdates()     — process crossover_updates array → returns deltas for all state Maps
├── resolveCrossoverTileColor() — (activeFb, crossFb) → 'correct' | 'present' | 'purple' | activeFb
└── enrichBannerFeedbackWithPurple() — moved from gameLogic.ts, uses resolveCrossoverTileColor internally
```

**Key functions:**

**`mergeKeyboardFeedback(existing, incoming)`** — replaces the 5 inline implementations of `if correct → set; else if present && !correct → set; else if !existing → absent`.

**`resolveCrossoverTileColor(activeFb, crossFb)`**:
- Either is `correct` → `'correct'`
- Both are `present` → `'present'` (orange)
- Exactly one is `present` → `'purple'`
- Otherwise → fallback to whichever has feedback

**`buildKeyboardStateForWord(wordId, words, perWordUsedKeys, previousFeedback, previousGuesses, prefilledGuess)`** — replaces the 40-line `usedKeys` memo in Game.tsx. Includes the purple propagation pass: at each crossover tile where the letter is `present` in one direction only, mark it `purple` in the keyboard for **both** words.

**`applyCrossoverUpdates(crossoverUpdates, wordsRef)`** — returns structured deltas `{ confirmedCorrect, previousFeedback, previousGuesses, perWordUsedKeys }` that callers apply via setState. Replaces the ~80 lines duplicated between Game.tsx correct/incorrect branches and useGameRealtime.ts.

### Step 2: Update `src/types/game.ts`

Add `'purple'` to the `perWordUsedKeys` type in `DerivedGuessState` so it flows through without runtime casts:
```typescript
perWordUsedKeys: Map<string, Map<string, 'correct' | 'present' | 'absent' | 'purple'>>;
```

### Step 3: Refactor `src/lib/gameLogic.ts`

- Move `enrichBannerFeedbackWithPurple` to `feedbackEngine.ts`, keep a re-export for backward compatibility
- In `deriveGuessState`, replace the inline keyboard accumulation (lines 98-107) with calls to `mergeKeyboardFeedback`
- After crossover propagation, add a purple pass using `resolveCrossoverTileColor` to mark purple in `perWordUsedKeys` for both intersecting words
- Replace inline crossover_feedback keyboard merge (lines 206-216) with `mergeKeyboardFeedback`

### Step 4: Refactor `src/pages/Game.tsx`

- **`usedKeys` memo (lines 94-139)** → replace with `buildKeyboardStateForWord()` call (~5 lines)
- **Correct guess crossover (lines 427-477)** → replace with `applyCrossoverUpdates()` call
- **Incorrect guess crossover (lines 534-621)** → replace with `applyCrossoverUpdates()` call
- **Incorrect guess keyboard (lines 518-526)** → use `mergeKeyboardFeedback()`

### Step 5: Refactor `src/hooks/useGameRealtime.ts`

- **Opponent keyboard accumulation (lines 135-148)** → `mergeKeyboardFeedback()`
- **Opponent crossover propagation (lines 160-242)** → `applyCrossoverUpdates()` where applicable
- **Crossover_feedback keyboard merge (lines 276-296)** → `mergeKeyboardFeedback()`

### Step 6: Refactor `src/components/game/WordSearchGrid.tsx`

- **Lines 254-283** (active word crossover color) → `resolveCrossoverTileColor(activeFb, crossFb)` — returns `'purple'` instead of `'both-present' as any`
- **Lines 336-347** (inactive word crossover color) → same function
- Remove all `as any` casts for `'both-present'` — use proper `'purple'` type throughout
- The rendering code that maps feedback to CSS colors already handles `'both-present'` → just rename to `'purple'`

## Technical Details

- All engine functions are pure (Maps in, Maps/values out) — no React state, no side effects
- Net reduction: ~200 lines of duplicated logic removed
- No visual changes — same colors, same behavior, same priority rules
- The `'both-present'` string throughout WordSearchGrid becomes `'purple'` with proper typing
- Keyboard purple propagation to both words at intersections is the only behavioral fix

