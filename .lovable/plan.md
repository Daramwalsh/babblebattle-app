

# Fix: Emoji Reactions Leaking Across Games

## Problem

When a user sends a gazumped reaction emoji, the recipient sees it even if they're in a different game. The Supabase Realtime `postgres_changes` filter (`game_id=eq.${gameId}`) on the `emoji_reactions` table is not reliably filtering server-side — INSERT events can leak through to all subscribers.

## Solution

Add a defensive `game_id` check inside the `postgres_changes` INSERT handler for `emoji_reactions`, so even if Supabase delivers events from other games, they are ignored.

## Changes

**`src/hooks/useGameRealtime.ts`** (~line 383-397):

In the `postgres_changes` handler for `emoji_reactions` INSERT, add a guard that checks `reaction.game_id === gameId` before triggering the emoji rain. Currently it only checks `sender_id !== myId`.

```text
Before:
  if (reaction.sender_id !== guessState.userIdRef.current) {

After:
  if (reaction.game_id === gameId && reaction.sender_id !== guessState.userIdRef.current) {
```

This is a one-line fix — the `game_id` field is already present in the `payload.new` object.

