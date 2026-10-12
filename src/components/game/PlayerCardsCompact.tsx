import React from "react";
import GameChat from "./GameChat";
import { PokeButton, usePokeTarget } from "./PokeButton";
import type { GameParticipant } from "@/types/game";

interface Props {
  participants: GameParticipant[];
  isGameOver: boolean;
  currentTurnUserId: string | null;
  gameId: string;
  userId: string;
  gameUpdatedAt?: string;
  profiles: Record<string, { displayName: string; avatarUrl: string | null }>;
  onProfileClick: (userId: string) => void;
}

/**
 * Scoreboard for 3-4 player games: a compact row of avatars with scores,
 * the player whose turn it is highlighted. Chat sits at the end of the row.
 */
const PlayerCardsCompact = ({
  participants,
  isGameOver,
  currentTurnUserId,
  gameId,
  userId,
  gameUpdatedAt,
  profiles,
  onProfileClick,
}: Props) => {
  const poke = usePokeTarget({
    currentTurnUserId,
    userId,
    gameUpdatedAt,
    resigned: (id) => !!participants.find((p) => p.user_id === id)?.resigned,
  });

  const actorName =
    profiles[userId]?.displayName ||
    participants.find((p) => p.user_id === userId)?.profiles.display_name ||
    "Someone";
  const winningScore = Math.max(...participants.map(player => player.score));

  // 4 players: 2x2 grid with the chat button in the middle (like the 1v1 notch).
  // Height stays within the 1v1 card height.
  if (participants.length === 4) {
    return (
      <div className="relative rounded-lg bg-card p-1">
        <div className="grid grid-cols-2 gap-0.5">
          {participants.map((p, idx) => {
            const isTurn = currentTurnUserId === p.user_id;
            const hasResigned = !!p.resigned;
            const isLeftCol = idx % 2 === 0;
            const showPoke = !!poke && poke.targetId === p.user_id;
            return (
              <div
                key={p.user_id}
                onClick={() => onProfileClick(p.user_id)}
                role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label={`View ${p.profiles?.display_name ?? "player"} profile`}
                className={`flex min-w-0 items-center gap-1 rounded-md px-1 py-0 cursor-pointer transition-colors ${
                  isTurn ? "bg-primary text-primary-foreground" : "bg-transparent"
                } ${hasResigned ? "opacity-60 grayscale" : ""} ${isLeftCol ? "pr-6" : "pl-6"}`}
              >
                <div className="flex-shrink-0 h-5 w-5 rounded-full bg-muted flex items-center justify-center overflow-hidden ring-1 ring-primary m-0.5">
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[9px] font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <p className={`flex-1 min-w-0 text-left text-[10px] font-bold truncate leading-tight ${hasResigned ? "text-muted-foreground line-through" : ""}`}>
                  {p.user_id === userId ? "You" : p.profiles.display_name}
                </p>
                {showPoke && (
                  <PokeButton
                    gameId={gameId}
                    targetUserId={poke.targetId}
                    actorName={actorName}
                    onPoked={poke.handlePoked}
                  />
                )}
                 <p className={`flex-shrink-0 text-[11px] font-bold leading-tight ${isGameOver && p.score < winningScore ? "text-foreground" : hasResigned ? "text-muted-foreground" : isTurn ? "text-primary-foreground" : "text-primary"}`}>
                  {p.score}
                </p>
              </div>
            );
          })}
        </div>

        {/* Chat button centered between the four quadrants */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative flex items-center justify-center">
            <div
              className="absolute rounded-full bg-background"
              style={{
                width: "38px",
                height: "38px",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
              }}
            />
            <div className="relative">
              <GameChat gameId={gameId} userId={userId} profiles={profiles} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-stretch gap-1 rounded-lg bg-card p-1">
      {participants.map((p) => {
        const isTurn = currentTurnUserId === p.user_id;
        const hasResigned = !!p.resigned;
        const showPoke = !!poke && poke.targetId === p.user_id;
        return (
          <div
            key={p.user_id}
            onClick={() => onProfileClick(p.user_id)}
                role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label={`View ${p.profiles?.display_name ?? "player"} profile`}
            className={`flex-1 min-w-0 flex items-center gap-1 rounded-md px-1 py-0.5 cursor-pointer transition-colors ${
              isTurn ? "bg-primary text-primary-foreground" : "bg-transparent"
            } ${hasResigned ? "opacity-60 grayscale" : ""}`}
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
            <div className="min-w-0 flex-1 text-left leading-tight">
              <p className={`text-[10px] font-bold truncate ${hasResigned ? "text-muted-foreground line-through" : ""}`}>
                {p.user_id === userId ? "You" : p.profiles.display_name}
              </p>
               <p className={`text-xs font-bold ${isGameOver && p.score < winningScore ? "text-foreground" : hasResigned ? "text-muted-foreground" : isTurn ? "text-primary-foreground" : "text-primary"}`}>
                {p.score}
              </p>
            </div>
            {showPoke && (
              <PokeButton
                gameId={gameId}
                targetUserId={poke.targetId}
                actorName={actorName}
                onPoked={poke.handlePoked}
              />
            )}
          </div>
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
