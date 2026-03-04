import { useRef, useState, useEffect, useCallback } from "react";
import GameChat from "./GameChat";

interface Participant {
  user_id: string;
  score: number;
  status: string;
  profiles: {
    display_name: string;
    avatar_url: string | null;
  };
}

interface Props {
  sortedParticipants: Participant[];
  currentTurnUserId: string | null;
  isMultiplayer: boolean;
  gameId: string;
  userId: string;
  profiles: Record<string, { displayName: string; avatarUrl: string | null }>;
  onProfileClick: (userId: string) => void;
}

const NOTCH_R = 26; // notch circle radius
const BR = 8; // card corner border radius

const PlayerCardsWithNotch = ({
  sortedParticipants,
  currentTurnUserId,
  isMultiplayer,
  gameId,
  userId,
  profiles,
  onProfileClick,
}: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });

  const measure = useCallback(() => {
    if (containerRef.current) {
      const { offsetWidth: w, offsetHeight: h } = containerRef.current;
      setDims((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    }
  }, []);

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [measure]);

  const turnIdx = sortedParticipants.findIndex(
    (p) => currentTurnUserId === p.user_id
  );

  const { w, h } = dims;
  const cx = w / 2; // center x
  const cy = h / 2; // center y

  // Build border path for the active card with curved notch
  const buildPath = (isLeft: boolean) => {
    if (w === 0 || h === 0) return "";
    const r = NOTCH_R;

    if (isLeft) {
      // Path: start top-left corner (after border radius), go right along top to notch,
      // curve around notch (arc bulging right), continue along bottom back to start
      return [
        `M ${BR} 0`,
        `L ${cx} 0`, // top edge to center
        `L ${cx} ${cy - r}`, // down to arc start
        `A ${r} ${r} 0 0 0 ${cx} ${cy + r}`, // arc curving right
        `L ${cx} ${h}`, // down to bottom
        `L ${BR} ${h}`, // bottom edge left
        `A ${BR} ${BR} 0 0 1 0 ${h - BR}`, // bottom-left corner
        `L 0 ${BR}`, // left edge up
        `A ${BR} ${BR} 0 0 1 ${BR} 0`, // top-left corner
        `Z`,
      ].join(" ");
    } else {
      // Right card active
      return [
        `M ${cx} 0`, // start at center top
        `L ${w - BR} 0`, // top edge right
        `A ${BR} ${BR} 0 0 1 ${w} ${BR}`, // top-right corner
        `L ${w} ${h - BR}`, // right edge down
        `A ${BR} ${BR} 0 0 1 ${w - BR} ${h}`, // bottom-right corner
        `L ${cx} ${h}`, // bottom edge to center
        `L ${cx} ${cy + r}`, // up to arc start
        `A ${r} ${r} 0 0 0 ${cx} ${cy - r}`, // arc curving left
        `L ${cx} 0`, // up to top
        `Z`,
      ].join(" ");
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      {/* Two cards side by side */}
      <div className="relative flex items-stretch">
        {/* Left card */}
        {(() => {
          const p = sortedParticipants[0];
          const isTurn = currentTurnUserId === p.user_id;
          return (
            <div
              className={`flex-1 min-w-0 rounded-l-lg p-1.5 sm:p-2 pr-6 sm:pr-7 transition-colors relative cursor-pointer ${isTurn ? "bg-muted/50" : "bg-card"}`}
              onClick={() => onProfileClick(p.user_id)}
            >
              <div className="flex items-center gap-1.5 sm:gap-3 h-full">
                <div className="flex-shrink-0 aspect-square h-full min-h-[1.7rem] max-h-[3.4rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-1">
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-sm sm:text-lg font-bold text-muted-foreground">{p.profiles.display_name.charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] sm:text-xs font-bold truncate">{p.profiles.display_name}</p>
                  <p className="text-base sm:text-xl font-bold text-primary">{p.score}</p>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Right card */}
        {(() => {
          const p = sortedParticipants[1];
          const isTurn = currentTurnUserId === p.user_id;
          return (
            <div
              className={`flex-1 min-w-0 rounded-r-lg p-1.5 sm:p-2 pl-6 sm:pl-7 transition-colors relative cursor-pointer ${isTurn ? "bg-muted/50" : "bg-card"}`}
              onClick={() => onProfileClick(p.user_id)}
            >
              <div className="flex items-center gap-1.5 sm:gap-3 h-full flex-row-reverse">
                <div className="flex-shrink-0 aspect-square h-full min-h-[1.7rem] max-h-[3.4rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-1">
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-sm sm:text-lg font-bold text-muted-foreground">{p.profiles.display_name.charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div className="flex-1 min-w-0 text-right">
                  <p className="text-[10px] sm:text-xs font-bold truncate">{p.profiles.display_name}</p>
                  <p className="text-base sm:text-xl font-bold text-primary">{p.score}</p>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* SVG border with curved notch */}
      {turnIdx >= 0 && w > 0 && h > 0 && (
        <svg
          className="absolute inset-0 w-full h-full z-20 pointer-events-none"
          viewBox={`0 0 ${w} ${h}`}
          style={{ overflow: "visible" }}
        >
          <path
            d={buildPath(turnIdx === 0)}
            fill="none"
            stroke="hsl(340, 82%, 52%)"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}

      {/* Chat button centered with bg ring for visual cutout */}
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center justify-center">
          <div
            className="absolute rounded-full bg-background"
            style={{
              width: "44px",
              height: "44px",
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
};

export default PlayerCardsWithNotch;
