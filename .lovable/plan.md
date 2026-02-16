

## Plan: Fix Multiplayer Turn-Taking and Game Flow

### Overview
The multiplayer game flow has several issues that prevent proper two-player gameplay across devices. The core problem is that games start as "active" immediately, bypassing the invite acceptance step, and multiplayer detection relies on client-side participant counting rather than explicit game state.

### Changes

#### 1. NewGame.tsx - Set game status to "waiting" when inviting friends
- When friends are selected, create the game with `status: "waiting"` instead of `"active"`
- When no friends are selected (solo game), keep `status: "active"`
- Do NOT navigate to the game page for multiplayer games; instead navigate to dashboard with a toast saying "Invite sent, waiting for opponent"

#### 2. Database Migration - Add a trigger or update the accept-invite flow
- Create a database function `accept_game_invite(p_participant_id uuid)` that:
  - Updates the participant status to "accepted"
  - Checks if all invited participants have accepted
  - If so, sets the game status to "active" and assigns `current_turn_user_id` to the game creator
- This ensures the game only becomes playable once all players have joined

#### 3. GameInvites.tsx - Use the new RPC instead of direct update
- Replace the direct `update` call with a call to the new `accept_game_invite` RPC
- This ensures atomic state transitions

#### 4. Game.tsx - Add waiting state and fix realtime
- Add a "Waiting for opponent" UI when `game.status === "waiting"`
- Block all input (cell clicks, keyboard) when status is not "active"
- Filter the `game_participants` realtime subscription by `game_id`
- When the game status changes from "waiting" to "active" via realtime, refresh game data and enable play
- Listen for game status changes in the realtime subscription (already partially done on line 287-288 but only reads `current_turn_user_id` -- also read `status`)

#### 5. Game.tsx - Fix incorrect guess submission flow
- Remove the optimistic turn switch for incorrect guesses (lines 577-582) since the RPC already handles turn switching server-side
- After the RPC returns, call `fetchGameData()` which already refreshes the authoritative state
- The realtime subscription on the `games` table will also push the new `current_turn_user_id` to the opponent

### Technical Details

**New database function:**
```sql
CREATE OR REPLACE FUNCTION accept_game_invite(p_participant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_participant game_participants%ROWTYPE;
  v_pending_count int;
  v_game games%ROWTYPE;
BEGIN
  SELECT * INTO v_participant FROM game_participants WHERE id = p_participant_id;
  IF v_participant IS NULL OR v_participant.user_id != auth.uid() THEN
    RETURN;
  END IF;

  UPDATE game_participants SET status = 'accepted' WHERE id = p_participant_id;

  SELECT * INTO v_game FROM games WHERE id = v_participant.game_id;

  -- Count remaining pending participants
  SELECT count(*) INTO v_pending_count
  FROM game_participants
  WHERE game_id = v_participant.game_id AND status = 'pending';

  -- If no more pending participants, activate the game
  IF v_pending_count = 0 AND v_game.status = 'waiting' THEN
    UPDATE games
    SET status = 'active', current_turn_user_id = v_game.created_by
    WHERE id = v_participant.game_id;
  END IF;
END;
$$;
```

**Game.tsx realtime fix (line 286-288):**
- Add `filter: game_id=eq.${gameId}` to the `game_participants` subscription
- Update the `games` subscription handler to also read `status` from payload and update game state accordingly

**Game.tsx waiting state:**
- When `game.status === 'waiting'`, show a centered message: "Waiting for your opponent to accept the invite..."
- Hide the keyboard and disable cell clicks
- The realtime subscription on `games` will detect when status changes to "active" and refresh

**NewGame.tsx changes:**
- Line 87: `status: selectedFriends.length > 0 ? "waiting" : "active"`
- Line 117: Navigate to `/game/${gameData.id}` only for solo; for multiplayer, navigate to `/dashboard`

**Files to modify:**
- `src/pages/NewGame.tsx` -- conditional game status and navigation
- `src/pages/Game.tsx` -- waiting state UI, fix realtime filters, remove optimistic turn switch
- `src/components/dashboard/GameInvites.tsx` -- use new RPC
- New database migration -- `accept_game_invite` function

