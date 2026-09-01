# Unread chat messages should count towards the app badge

## What's wrong

The badge total comes from `get_badge_count(p_user_id)`, which currently sums only:

- active games where it's your turn
- pending friend requests
- pending game invites

Chat messages are not part of it, so a new message push arrives with a badge number that ignores it — and can even be `0`, wiping the badge.

There is also no server-side record of what you've read: `GameChat` tracks the last-read timestamp in `localStorage` only (`chat-last-read-{gameId}`). So the server has no way to know a message is unread.

## The fix

1. **Track reads in the database.** New table `game_chat_reads` (`user_id`, `game_id`, `last_read_at`, unique on the pair), with RLS so a user can only read/write their own rows, plus the required grants.
2. **Include unread messages in the badge.** Extend `get_badge_count` to add the number of `game_messages` in games you participate in, sent by someone else, newer than your `last_read_at` for that game (all messages count if there is no row yet). Every unread message adds 1, as requested.
3. **Mark as read from the app.** `GameChat` keeps its instant local behaviour but also upserts `game_chat_reads` whenever it marks messages read (chat opened, message received while open), then fires `requestBadgeRefresh()` so the badge drops immediately.
4. **Migrate existing local state.** On first load per game, if `localStorage` has a last-read timestamp and there is no DB row, seed the DB row from it so users don't suddenly see a pile of "unread" history.
5. **Keep pushes accurate.** No change needed in `send-turn-notification` — it already calls `get_badge_count` right before sending, so chat pushes will carry the correct, higher count once the function is updated.

## Technical notes

- Migration: create table + `GRANT SELECT, INSERT, UPDATE ON public.game_chat_reads TO authenticated`, `GRANT ALL ... TO service_role`, enable RLS, policies scoped to `auth.uid()`; then `CREATE OR REPLACE FUNCTION public.get_badge_count` with the extra unread subquery (still `stable security definer, search_path = public`).
- Client changes limited to `src/components/game/GameChat.tsx` (upsert on read + badge refresh) and the regenerated Supabase types.
- Badge clearing on the native shell continues to work through the existing silent badge-sync push path.
