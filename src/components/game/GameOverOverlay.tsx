import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Trophy, Frown, PartyPopper, Swords, User, Users, Clock, Check, X } from "lucide-react";
import confetti from "canvas-confetti";
import GameChat from "./GameChat";

const REACTION_EMOJIS = [
  { emoji: "😡", label: "Angry" },
  { emoji: "🤬", label: "Cursing" },
  { emoji: "😂", label: "Laughing" },
  { emoji: "😢", label: "Crying" },
  { emoji: "👏", label: "Clapping" },
  { emoji: "❤️", label: "Heart" },
];

interface Participant {
  user_id: string;
  score: number;
  profiles: {
    display_name: string;
    avatar_url: string | null;
  };
}

interface GameOverOverlayProps {
  isMultiplayer: boolean;
  userId: string;
  participants: Participant[];
  gameStatus: string; // 'completed' | 'resigned'
  opponentId?: string;
  onReaction?: (emoji: string) => void;
  startedAt?: string;
  endedAt?: string;
  gameId?: string;
  onDismiss?: () => void;
}

const formatDuration = (ms: number): string => {
  if (!ms || ms < 0) return "";
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
};

const GameOverOverlay = ({ isMultiplayer, userId, participants, gameStatus, opponentId, onReaction, startedAt, endedAt, gameId, onDismiss }: GameOverOverlayProps) => {
  const navigate = useNavigate();
  const confettiFired = useRef(false);
  const [sentEmoji, setSentEmoji] = useState<string | null>(null);
  const reactionSent = sentEmoji !== null;

  const duration = startedAt && endedAt
    ? formatDuration(new Date(endedAt).getTime() - new Date(startedAt).getTime())
    : "";

  const myScore = participants.find(p => p.user_id === userId)?.score ?? 0;
  const others = participants.filter(p => p.user_id !== userId);
  const maxScore = participants.reduce((max, p) => Math.max(max, p.score), 0);
  const topScorers = participants.filter(p => p.score === maxScore).length;

  const isWin = isMultiplayer && myScore === maxScore && topScorers === 1;
  const isDraw = isMultiplayer && myScore === maxScore && topScorers > 1;
  const isLoss = isMultiplayer && myScore < maxScore;
  const showConfetti = isWin || !isMultiplayer;
  const chatProfiles = Object.fromEntries(
    participants.map((participant) => [
      participant.user_id,
      {
        displayName: participant.profiles.display_name,
        avatarUrl: participant.profiles.avatar_url,
      },
    ]),
  );

  useEffect(() => {
    if (!showConfetti || confettiFired.current) return;
    confettiFired.current = true;

    const duration = 3000;
    const end = Date.now() + duration;

    const frame = () => {
      confetti({
        zIndex: 9001,
        particleCount: 3,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.6 },
        colors: ["#de0046", "#f472b6", "#fbbf24", "#34d399", "#60a5fa"],
      });
      confetti({
        zIndex: 9001,
        particleCount: 3,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.6 },
        colors: ["#de0046", "#f472b6", "#fbbf24", "#34d399", "#60a5fa"],
      });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, [showConfetti]);

  useEscapeKey(onDismiss);

  const handleRematch = () => {
    if (others.length === 1) {
      navigate(`/new-game?invite=${others[0].user_id}`);
    } else {
      navigate("/new-game");
    }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Game over" className="fixed inset-0 z-[9000] flex items-center justify-center bg-background/85 backdrop-blur-sm animate-fade-in p-4">
      <div className={`relative flex flex-col items-center gap-4 overflow-y-auto p-6 sm:p-8 rounded-2xl bg-card border border-border shadow-2xl max-w-sm w-[90%] max-h-[calc(100dvh-2rem)] text-center ${isMultiplayer ? "min-h-[min(38rem,calc(100dvh-2rem))] justify-between" : ""}`}>
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="absolute top-3 right-3 z-10 rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="View finished board"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        {/* Icon */}
        {isMultiplayer ? (
          isWin ? (
            <Trophy className="h-14 w-14 text-warning drop-shadow-lg" />
          ) : isLoss ? (
            <Frown className="h-14 w-14 text-muted-foreground" />
          ) : (
            <Swords className="h-14 w-14 text-muted-foreground" />
          )
        ) : (
          <PartyPopper className="h-14 w-14 text-primary drop-shadow-lg" />
        )}

        {/* Headline */}
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
          {isMultiplayer
            ? isWin
              ? "You Won!"
              : isLoss
                ? "You Lost!"
                : "It's a Draw!"
            : "Congratulations!"}
        </h2>

        {!isMultiplayer && (
          <p className="text-sm text-muted-foreground -mt-2">You completed the game!</p>
        )}

        {gameStatus === "resigned" && (
          <p className="text-xs text-muted-foreground -mt-2">Game ended by resignation</p>
        )}

        {duration && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground -mt-1">
            <Clock className="h-3.5 w-3.5" />
            <span>Played for {duration}</span>
          </div>
        )}

        {/* Scores */}
        <div className={`w-full grid ${isMultiplayer ? "grid-cols-2" : "grid-cols-1"} gap-3 mt-2`}>
          {/* My score */}
          <div className={`rounded-xl p-3 ${isMultiplayer && isWin ? "bg-primary/15 ring-2 ring-primary" : "bg-muted"}`}>
            <p className="text-xs text-muted-foreground mb-0.5 truncate">
              {participants.find(p => p.user_id === userId)?.profiles.display_name || "You"}
            </p>
            <p className={`text-3xl font-black ${isLoss ? "text-foreground" : "text-primary"}`}>{myScore}</p>
          </div>

          {/* Other players' scores */}
          {isMultiplayer && others.map((p) => (
            <div key={p.user_id} className={`rounded-xl p-3 ${p.score === maxScore && topScorers === 1 ? "bg-primary/15 ring-2 ring-primary" : "bg-muted"}`}>
              <p className="text-xs text-muted-foreground mb-0.5 truncate">
                {p.profiles.display_name}
              </p>
              <p className="text-3xl font-black text-foreground">{p.score}</p>
            </div>
          ))}
        </div>

        {/* Reaction bar — only when you lost */}
        {isLoss && onReaction && (
          <div className="flex flex-col items-center gap-2 w-full mt-1">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              {reactionSent ? (
                <>
                  <Check className="h-3.5 w-3.5 text-primary" />
                  <span>Reaction sent</span>
                </>
              ) : (
                "Send a reaction"
              )}
            </p>
            <div className="flex gap-2 bg-muted rounded-full px-3 py-2">
              {REACTION_EMOJIS.map(({ emoji, label }) => {
                const isSelected = sentEmoji === emoji;
                const isOther = reactionSent && !isSelected;
                return (
                  <motion.button
                    key={label}
                    className={`text-2xl rounded-full w-10 h-10 flex items-center justify-center transition-all ${
                      isSelected
                        ? "bg-primary/20 ring-2 ring-primary"
                        : "bg-background/60 active:bg-background"
                    } ${isOther ? "opacity-30" : ""}`}
                    animate={isSelected ? { scale: [1, 1.4, 1.15] } : { scale: 1 }}
                    transition={{ duration: 0.4 }}
                    whileTap={{ scale: 0.8 }}
                    disabled={reactionSent}
                    onClick={() => {
                      onReaction(emoji);
                      setSentEmoji(emoji);
                    }}
                    aria-label={label}
                  >
                    {emoji}
                  </motion.button>
                );
              })}
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-col gap-2 w-full mt-2">
          {isMultiplayer ? (
            <>
              {gameId && (
                <GameChat gameId={gameId} userId={userId} profiles={chatProfiles} triggerLabel="Chat" />
              )}
              <Button onClick={handleRematch} className="w-full gap-2" size="lg">
                <Swords className="h-4 w-4" /> Rematch
              </Button>
              <Button variant="outline" onClick={() => navigate("/dashboard")} className="w-full">
                Back to Dashboard
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => navigate("/new-game")} className="w-full gap-2" size="lg">
                <User className="h-4 w-4" /> New Solo Game
              </Button>
              <Button variant="outline" onClick={() => navigate("/new-game")} className="w-full gap-2">
                <Users className="h-4 w-4" /> Challenge a Friend
              </Button>
              <Button variant="ghost" onClick={() => navigate("/dashboard")} className="w-full text-muted-foreground">
                Back to Dashboard
              </Button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default GameOverOverlay;
