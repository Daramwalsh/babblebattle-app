

# Decouple Emoji Reactions from Chat + Persist for Offline Delivery

## Problem

1. Emoji reactions are stored in `game_messages` (a chat table), creating coupling issues — base64 encoding breaks prefix detection, chat has to filter them out, and notifications fire for reactions
2. Broadcast-only delivery requires both players online simultaneously — if the gazumping player isn't in the game, they never see the rain

## Solution

Create a dedicated `emoji_reactions` table for persistence, and load unseen reactions when the opponent enters the game.

## Changes

### 1. New `emoji_reactions` table (migration)

```sql
CREATE TABLE public.emoji_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  seen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_emoji_reactions_game ON public.emoji_reactions(game_id, seen);
ALTER TABLE public.emoji_reactions ENABLE ROW LEVEL SECURITY;

-- Participants can view reactions in their games
CREATE POLICY "View reactions in own games" ON public.emoji_reactions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = emoji_reactions.game_id AND game_participants.user_id = auth.uid()));

-- Participants can insert reactions
CREATE POLICY "Send reactions in own games" ON public.emoji_reactions FOR INSERT TO authenticated
WITH CHECK (sender_id = auth.uid() AND EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = emoji_reactions.game_id AND game_participants.user_id = auth.uid()));

-- Participants can mark reactions as seen
CREATE POLICY "Mark reactions seen" ON public.emoji_reactions FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM game_participants WHERE game_participants.game_id = emoji_reactions.game_id AND game_participants.user_id = auth.uid()))
WITH CHECK (seen = true);

-- Add to realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.emoji_reactions;
```

### 2. `src/pages/Game.tsx` — Update reaction handler

Replace the `game_messages` insert + broadcast with:
- Insert into `emoji_reactions` table
- Keep broadcast for instant delivery when both online

### 3. `src/hooks/useGameRealtime.ts` — Replace emoji listeners

- Remove the `game_messages` INSERT listener for emoji detection (lines 374-385)
- Add `emoji_reactions` INSERT listener — when a new reaction arrives for the opponent, trigger emoji rain and mark it `seen`
- Keep the broadcast handler for instant delivery

### 4. `src/hooks/useGameLoader.ts` or `Game.tsx` — Load unseen reactions on game entry

When the game loads, query `emoji_reactions` where `game_id = X`, `sender_id != currentUser`, `seen = false`. If any exist:
- Trigger emoji rain with the emoji
- Mark them as `seen` (update `seen = true`)

This ensures the gazumping player sees the rain even if they open the game hours later.

### 5. `src/components/game/GameChat.tsx` — Remove emoji filtering

No longer needed since emoji reactions won't be in `game_messages` at all. Remove any `emoji:` prefix filtering/decoding logic.

## Flow

```text
Gazumped player sends reaction:
  → INSERT into emoji_reactions (persistent)
  → Broadcast emoji_reaction (instant, best-effort)

Opponent is in game:
  → Broadcast listener fires → emoji rain plays → mark seen

Opponent enters game later:
  → Game load queries unseen reactions → emoji rain plays → mark seen
```

## Summary

| Change | File |
|---|---|
| New table + RLS | Migration SQL |
| Insert reaction to new table | Game.tsx |
| Load unseen on game entry | Game.tsx |
| Realtime listener swap | useGameRealtime.ts |
| Remove emoji chat filtering | GameChat.tsx |

