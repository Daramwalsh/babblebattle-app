import React from "react";
import GameChat from "./GameChat";
import type { GameParticipant } from "@/types/game";

interface Props {
  participants: GameParticipant[];
  currentTurnUserId: string | null;
  gameId: string;
  userId: string;
  profiles: Record<string, { displayName: string; avatarUrl: string | null }>;
  onProfileClick: (userId: string) => void;
}

/**
 * Scoreboard for 3-4 player games: a compact row of avatars with scores,
 * the player whose turn it is highlighted. Chat sits at the end of the row.
 */
const PlayerCardsCompact = ({
  participants,
  currentTurnUserId,
  gameId,
  userId,
  profiles,
  onProfileClick,
}: Props) => {
  return (
    <div className="flex items-stretch gap-1 rounded-lg bg-card p-1">
      {participants.map((p) => {
        const isTurn = currentTurnUserId === p.user_id;
        const hasResigned = !!p.resigned;
        return (
          <button
            key={p.user_id}
            onClick={() => onProfileClick(p.user_id)}
            className={`flex-1 min-w-0 flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors ${
              isTurn ? "bg-primary text-primary-foreground" : "bg-transparent"
            } ${hasResigned ? "opacity-40" : ""}`}
          >
            <div className="flex-shrink-0 h-7 w-7 rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary">
              {p.profiles.avatar_url ? (
                <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[11px] font-bold text-muted-foreground">
                  {p.profiles.display_name.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0 text-left leading-tight">
              <p className="text-[10px] font-bold truncate">
                {p.user_id === userId ? "You" : p.profiles.display_name}
              </p>
              <p className={`text-xs font-bold ${isTurn ? "text-primary-foreground" : "text-primary"}`}>
                {p.score}
              </p>
            </div>
          </button>
        );
      })}

      <div
        className="flex-shrink-0 flex items-center justify-center pl-0.5"
        onClick={(e) => e.stopPropagation()}
      >
        <GameChat gameId={gameId} userId={userId} profiles={profiles} />
      </div>
    </div>
  );
};

export default React.memo(PlayerCardsCompact);
