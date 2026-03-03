

## Diagnosis: Why the lag exists

The current flow when the opponent submits a guess:

1. RPC `submit_game_guess` executes → updates `games.current_turn_user_id`
2. Postgres WAL captures the change → Supabase Realtime server processes it → pushes via WebSocket to the client
3. Client receives `games` UPDATE → calls `syncBoardFromServer('turn_to_me')` → 4 parallel DB queries

Step 2 is the bottleneck. The `postgres_changes` pipeline (WAL → Realtime server → WebSocket) has inherent 500ms–2s latency. The notification arrives faster because `pg_net` fires the Edge Function directly from the trigger, bypassing the Realtime pipeline.

## Solution: Supabase Broadcast as a peer-to-peer signal

Use **Supabase Broadcast** (already part of the Realtime channel) to send an instant client-to-client "turn taken" signal. When a player submits a guess, their client broadcasts a message on the game channel. The opponent's client receives it near-instantly and immediately triggers `syncBoardFromServer`.

This bypasses the postgres_changes WAL pipeline entirely for the "trigger a refresh" signal. The postgres_changes listener remains as a backup/fallback.

### Changes to `src/pages/Game.tsx`

1. **Store channel ref** so it's accessible from the guess submission handler
2. **After successful `submit_game_guess` RPC**, broadcast a lightweight signal:
   ```typescript
   channelRef.current?.send({
     type: 'broadcast',
     event: 'turn_taken',
     payload: { user_id: userId }
   });
   ```
3. **Add a broadcast listener** on the existing channel:
   ```typescript
   .on('broadcast', { event: 'turn_taken' }, (payload) => {
     if (payload.payload.user_id !== userIdRef.current) {
       syncBoardFromServer('broadcast_turn');
     }
   })
   ```

This gives near-zero latency for the refresh signal while keeping all existing postgres_changes listeners as a reliable fallback. No database or Edge Function changes needed.

