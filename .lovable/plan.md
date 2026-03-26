

# Make Gazumped Logic Watertight

## Identified Vulnerabilities

1. **Duplicate realtime events** — channel reconnections can replay the same INSERT, triggering gazumped multiple times
2. **No timeout cleanup** — the 1200ms `setTimeout` is never cancelled on unmount or game transition
3. **History staleness edge case** — current player's own guesses are added to `allGuessHistoryRef` in `handleEnter` (Game.tsx line 512). If the opponent's solve arrives via realtime before that setState completes, the near-miss check could miss the player's last guess. In practice this is extremely unlikely (network round-trip vs local setState), but not impossible.
4. **Loose typing** — feedback entries compared as `string` not the union type, works but fragile

## Changes

### File: `src/hooks/useGameRealtime.ts`

**1. Add a `gazumpedWordIds` Set ref** to track which word IDs have already triggered gazumped. Before firing `onGazumped()`, check if the word ID is already in the set. Add it when triggering.

```text
// At hook top level:
const gazumpedWordIdsRef = useRef<Set<string>>(new Set());

// In the gazumped check (line 119):
if (hadNearMiss && !isGameEnding && !gazumpedWordIdsRef.current.has(g.word_id)) {
  gazumpedWordIdsRef.current.add(g.word_id);
  setTimeout(() => onGazumped(), 1200);
}
```

**2. Store the timeout ID and clear on cleanup.** Add a `gazumpTimerRef` and clear it in the channel cleanup function.

```text
const gazumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

// When triggering:
gazumpTimerRef.current = setTimeout(() => onGazumped(), 1200);

// In cleanup (where supabase.removeChannel is called):
if (gazumpTimerRef.current) clearTimeout(gazumpTimerRef.current);
```

**3. Guard against the overall INSERT dedup** — the existing `isDuplicate` check (line 76-78) only prevents history duplication for opponent guesses. Add an early return for the entire handler if this is a duplicate event. Move the dedup check before all processing:

```text
// Right after extracting `g` from payload (line 70):
const existingHistory = guessState.allGuessHistoryRef.current.get(g.word_id) || [];
const isReplayedEvent = existingHistory.some(
  e => e.guess.toUpperCase() === g.guess.toUpperCase() && e.userId === g.user_id
);
if (isReplayedEvent && g.user_id !== guessState.userIdRef.current) return;
```

This prevents ALL downstream processing (banner, keyboard, crossover, gazumped) from running on replayed events.

### Summary

| Vulnerability | Fix |
|---|---|
| Duplicate gazumped triggers | `gazumpedWordIds` Set dedup |
| Orphaned timeout on unmount | `clearTimeout` in cleanup |
| Replayed realtime events | Early-return dedup guard at top of INSERT handler |
| Loose feedback typing | Already safe — `'correct'` string comparison works with both `string[]` and union type; no change needed |

Four targeted edits in one file. No behavioral change for the happy path — only edge-case hardening.

