/**
 * Turn rotation helpers shared by the game screen.
 * Mirrors the server-side `next_turn_user_id` function: players sit in a
 * fixed order (`turn_order`) and play rotates round the table, skipping
 * anyone who has resigned.
 */
import type { GameParticipant } from '@/types/game';

/** Accepted, still-playing participants ordered by their seat. */
export const orderedActivePlayers = (participants: GameParticipant[]): GameParticipant[] =>
  participants
    .filter(p => p.status === 'accepted' && !p.resigned)
    .sort((a, b) => (a.turn_order ?? 0) - (b.turn_order ?? 0));

/** The player whose turn comes after `currentUserId`. */
export const nextPlayer = (
  participants: GameParticipant[],
  currentUserId: string,
): GameParticipant | undefined => {
  const ordered = orderedActivePlayers(participants);
  if (ordered.length === 0) return undefined;
  const idx = ordered.findIndex(p => p.user_id === currentUserId);
  if (idx < 0) return ordered[0];
  return ordered[(idx + 1) % ordered.length];
};
