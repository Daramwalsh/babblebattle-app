# Support 2-4 players per game

Today every multiplayer game is strictly 1v1: the creator picks one friend, the scoreboard draws exactly two cards, and the turn always flips to "the other player". This plan widens that to games of 2, 3 or 4 players.

## What the player will see

- **New Game**: after choosing Multiplayer, pick how many players (2, 3 or 4) and then select that many friends. The game waits until everyone has accepted before it starts.
- **Scoreboard**: a compact row of avatars with scores, the player whose turn it is highlighted. Chat stays where it is. For 2 players the current notched two-card design is kept.
- **Turn order**: play rotates in a fixed order round the table. The first player is picked at random when the game starts, as it is now.
- **Dashboard game cards**: instead of "You 40 - 32 Alice", multi-player games show your score and the leader, e.g. "You 40 · Alice 32 · Bob 18". Pending games show how many invites are still outstanding.
- **Game over**: the highest score wins; ties are shared draws (this already works for any number of players).
- **Invites and notifications**: each invited friend gets their own invite; turn notifications name whoever's turn it now is.

## Technical work

### Database
- `games`: add `max_players` (default 2) so the app knows how many acceptances to wait for.
- `game_participants`: add `turn_order` (int) assigned when the game starts.
- `accept_game_invite`: unchanged trigger condition (starts when zero pending), but it must also assign a random `turn_order` to each accepted participant when flipping the game to active.
- `submit_game_guess`: replace the `WHERE user_id != v_user_id ... LIMIT 1` next-player lookup with a rotation on `turn_order` (next higher order, wrapping to the lowest). This is the single functional change needed in the RPC.
- `resign` / expiry paths: a resignation in a 3-4 player game should drop that player from the rotation rather than ending the game; the game ends when fewer than two active players remain or all words are solved.
- `record_game_stats` already handles N players correctly.
- `get_badge_count` already counts per-participant invites correctly.

### Frontend
- `src/pages/NewGame.tsx`: player-count selector, multi-select friend picker validated against the count, insert N pending participants and `max_players`.
- New `PlayerCardsCompact` component for 3-4 players; `src/pages/Game.tsx` chooses it over `PlayerCardsWithNotch` based on participant count.
- `src/pages/Game.tsx`: remove the two places that compute `opponent = participants.find(p => p.user_id !== userId)` for optimistic turn handoff, and use the same `turn_order` rotation locally. The "Poke" button and gazumped/emoji features target the player whose turn it is rather than "the opponent".
- `src/components/dashboard/GamesList.tsx`: replace opponent-centric labels with a scores list and a "waiting on N players" state for pending games.
- `src/components/dashboard/GameInvites.tsx`: declining should only remove that player. With "start when everyone accepts", one decline cancels the game — keep the current cancel behaviour and tell the other invitees the game was cancelled.
- `src/components/game/GameChat.tsx` and notification copy: name the actor rather than assuming "your opponent".
- Regenerate `src/integrations/supabase/types.ts` for the new columns.

### Out of scope
Board size, word count and scoring stay as they are; a 4-player game uses the same board. If games feel short with four players we can revisit board generation separately.

## Effort

Medium. The database change is small and well contained; most of the work is UI (new scoreboard, friend multi-select, dashboard labels) and removing the "one opponent" assumption in roughly six frontend files.
