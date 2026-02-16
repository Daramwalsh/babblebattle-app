

## Plan: Optimize Multiplayer Realtime Architecture

### Problem Summary
The audit identified that DB subscriptions are being used as transport (broadcasting every mutable state change) rather than as signals (notifying that something changed). This causes write amplification, unnecessary fanout, and will break at scale.

### Changes

#### 1. Game.tsx -- Reduce to single INSERT listener
- Remove the 3 UPDATE listeners (`games`, `game_words`, `game_participants`)
- Keep only the `game_guesses INSERT` listener (already filtered by `game_id`)
- On receiving any new guess INSERT, call the debounced fetch to refresh all game state
- Keep the `games UPDATE` listener ONLY for `status` changes (game completion/resignation) since those aren't triggered by guesses

This reduces per-turn realtime events from 4-5 down to 1 actionable signal.

#### 2. GamesList.tsx -- Server-side filtered subscription
- Remove `game_words` and `game_participants` table listeners entirely (dashboard doesn't need word-level updates)
- Filter the `games` table subscription server-side using `filter: id=in.(id1,id2,...)` with the user's active game IDs
- Re-create the channel whenever the game list changes (new game created, game deleted)
- Add a single `game_participants` listener filtered to `user_id=eq.${userId}` to detect new game invites

#### 3. Database Migration -- Revert REPLICA IDENTITY
- `ALTER TABLE public.games REPLICA IDENTITY DEFAULT`
- With INSERT-only signaling, `payload.old` is no longer needed for change detection

### Files to modify
- `src/pages/Game.tsx` -- simplify subscription to INSERT-only signal + status changes
- `src/components/dashboard/GamesList.tsx` -- server-side filtered, fewer tables
- New database migration to revert REPLICA IDENTITY

### Impact
- Per-turn realtime events received by client: 4-5 down to 1-2
- Dashboard fanout: O(all_games) down to O(user_games)
- Wire payload size: full old+new rows down to single INSERT row
- Scales cleanly to 10k+ concurrent games

