

## Analysis: Keyboard Status Propagation at Crossover Tiles

After reviewing the codebase thoroughly, here is what's currently covered and what's missing:

### What's Already Covered

1. **Own guess — direct word**: Keyboard updates for the guessed word with correct > present > absent priority (lines 1524-1537)
2. **Own guess — crossover propagation**: `crossover_updates` from server are applied to `perWordUsedKeys` for crossing words (lines 1562-1579, and again for correct-guess path at 1458-1475)
3. **Opponent guess via realtime — direct word**: Keyboard updated for opponent's word (lines 799-811)
4. **Opponent guess via realtime — crossover_feedback**: Propagated to crossing words' keyboard state (lines 944-965)
5. **Initial load / sync**: `deriveGuessState` builds `perWordUsedKeys` from all historical guesses and their `crossover_feedback` (lines 130-141, 232-244)
6. **Purple enrichment**: The `usedKeys` computed property (lines 419-464) enriches 'present' keys to 'purple' when the letter is present in the active word but not confirmed present in crossing words

### Potential Gap: Absent feedback not downgrading on crossover

There is one subtle issue with the `absent` crossover propagation to keyboard state. Currently at lines 1573-1574 (and similarly in all other crossover keyboard propagation blocks):

```typescript
} else if (cu.feedback === 'absent' && !existingFb) {
  copy.set(letterUpper, 'absent');
}
```

This only sets a key to 'absent' if there's **no existing feedback** for that letter. This is correct behavior — the priority hierarchy (correct > present > absent) should be maintained. A letter marked 'correct' or 'present' in one position shouldn't be downgraded to 'absent' just because it's absent at a crossover position.

### Real Gap: Keyboard state not cleaned up when a word is solved

When a word is solved, `perWordUsedKeys` for that word is deleted (line 1415). But the **crossing words' keyboard state is not recalculated**. If a crossing word had a letter marked 'absent' from its own guesses, but that letter is now confirmed 'correct' at the crossover position (because the solved word revealed it), the keyboard for that crossing word might still show 'absent' for that letter until the board re-syncs.

However, the `syncBoardFromServer('word_solved')` call at line 1481 already handles this by re-running `deriveGuessState` which rebuilds all keyboard state from scratch.

### Verdict

The current implementation appears to **correctly handle all scenarios**:

- Direct guess feedback updates keyboard for the active word
- Crossover feedback propagates to crossing words' keyboards  
- Priority hierarchy (correct > present > absent) is respected everywhere
- `syncBoardFromServer` after word-solved events re-derives everything cleanly
- Purple enrichment in the `usedKeys` getter correctly identifies letters present only in one direction

There is **one minor edge case** worth hardening: when an opponent's realtime guess clears feedback at overlap positions (lines 873-891), the corresponding keyboard state for the crossing word is **not** cleaned up. If a letter was marked 'present' or 'absent' at that overlap from a prior guess, and the opponent's new guess changes the letter at that position, the old keyboard coloring for the crossing word could be stale until the next sync.

### Plan

Fix the one identified gap: when an opponent's realtime guess updates crossover positions and clears feedback at overlaps, also update `perWordUsedKeys` for the affected crossing words by removing stale letter statuses that came exclusively from the cleared overlap position. Since rebuilding per-word keyboard state from scratch for a single word requires iterating all its guesses, the simplest correct fix is to trigger `syncBoardFromServer` after processing opponent realtime crossover updates, similar to the word-solved path. This ensures `deriveGuessState` recalculates all keyboard state from the full guess history.

**File: `src/pages/Game.tsx`** — After the opponent realtime crossover cleanup block (around line 913, after the `setPreviousFeedback` and `setConfirmedCorrect` updates for overlaps), add a call to `syncBoardFromServer('opponent_crossover')` to re-derive all state cleanly.

