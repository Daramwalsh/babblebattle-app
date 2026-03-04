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

const NOTCH_R = 26;
const AVATAR_PAD = 5; // gap between avatar ring and SVG stroke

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
  const leftAvatarRef = useRef<HTMLDivElement>(null);
  const rightAvatarRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [avatars, setAvatars] = useState<{
    left: { cx: number; cy: number; r: number } | null;
    right: { cx: number; cy: number; r: number } | null;
  }>({ left: null, right: null });

  const measure = useCallback(() => {
    if (!containerRef.current) return;
    const { offsetWidth: w, offsetHeight: h } = containerRef.current;
    setDims((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));

    const cRect = containerRef.current.getBoundingClientRect();
    const getInfo = (el: HTMLDivElement | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        cx: r.left + r.width / 2 - cRect.left,
        cy: r.top + r.height / 2 - cRect.top,
        r: r.width / 2,
      };
    };
    setAvatars({
      left: getInfo(leftAvatarRef.current),
      right: getInfo(rightAvatarRef.current),
    });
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
  const midX = w / 2;
  const midY = h / 2;

  const buildPath = (isLeft: boolean) => {
    if (w === 0 || h === 0) return "";
    const nr = NOTCH_R;
    const avatar = isLeft ? avatars.left : avatars.right;
    if (!avatar) return "";

    const R = avatar.r + AVATAR_PAD;
    const ax = avatar.cx;
    const ay = avatar.cy;

    if (isLeft) {
      // Left card: border goes top→notch→bottom, then wraps left semicircle of avatar
      return [
        // Start above avatar on top edge
        `M ${ax} 0`,
        // Top edge to notch center
        `L ${midX} 0`,
        // Down to notch
        `L ${midX} ${midY - nr}`,
        // Notch arc (curves right/inward)
        `A ${nr} ${nr} 0 0 0 ${midX} ${midY + nr}`,
        // Down to bottom
        `L ${midX} ${h}`,
        // Bottom edge back to below avatar
        `L ${ax} ${h}`,
        // Down to bottom of avatar circle
        `L ${ax} ${ay + R}`,
        // Semicircle around LEFT half of avatar (counter-clockwise, going left)
        `A ${R} ${R} 0 0 0 ${ax} ${ay - R}`,
        // Up to top edge
        `L ${ax} 0`,
        `Z`,
      ].join(" ");
    } else {
      // Right card: border goes top→wrap avatar→bottom→notch
      return [
        // Start at notch center top
        `M ${midX} 0`,
        // Top edge to above avatar
        `L ${ax} 0`,
        // Down to top of avatar circle
        `L ${ax} ${ay - R}`,
        // Semicircle around RIGHT half of avatar (clockwise, going right)
        `A ${R} ${R} 0 0 1 ${ax} ${ay + R}`,
        // Down to bottom edge
        `L ${ax} ${h}`,
        // Bottom edge to notch center
        `L ${midX} ${h}`,
        // Up to notch
        `L ${midX} ${midY + nr}`,
        // Notch arc (curves left/inward)
        `A ${nr} ${nr} 0 0 0 ${midX} ${midY - nr}`,
        // Up to top
        `L ${midX} 0`,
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
              className={`flex-1 min-w-0 rounded-l-lg p-1.5 sm:p-2 pr-6 sm:pr-7 transition-colors relative cursor-pointer ${
                isTurn ? "bg-muted/50" : "bg-card"
              }`}
              onClick={() => onProfileClick(p.user_id)}
            >
              <div className="flex items-center gap-1.5 sm:gap-3 h-full">
                <div
                  ref={leftAvatarRef}
                  className="flex-shrink-0 aspect-square h-full min-h-[1.7rem] max-h-[3.4rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-1"
                >
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-sm sm:text-lg font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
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
              className={`flex-1 min-w-0 rounded-r-lg p-1.5 sm:p-2 pl-6 sm:pl-7 transition-colors relative cursor-pointer ${
                isTurn ? "bg-muted/50" : "bg-card"
              }`}
              onClick={() => onProfileClick(p.user_id)}
            >
              <div className="flex items-center gap-1.5 sm:gap-3 h-full flex-row-reverse">
                <div
                  ref={rightAvatarRef}
                  className="flex-shrink-0 aspect-square h-full min-h-[1.7rem] max-h-[3.4rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-1"
                >
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-sm sm:text-lg font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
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

      {/* SVG border with avatar wrap */}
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
