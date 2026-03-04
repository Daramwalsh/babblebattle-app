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
const AVATAR_PAD = 5; // padding outside avatar ring for SVG border
const AVATAR_OVERFLOW = 8; // px the avatar extends above/below the card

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

    // If avatar not measured yet, return empty
    if (!avatar) return "";

    const R = avatar.r + AVATAR_PAD;
    const ax = avatar.cx;
    const ay = avatar.cy;

    // Check if avatar circle extends beyond card top and bottom
    const exAbove = R > ay;
    const exBelow = R > (h - ay);

    if (exAbove && exBelow) {
      // Avatar extends above and below — draw wrap path
      const dxT = Math.sqrt(Math.max(0, R * R - ay * ay));
      const dxB = Math.sqrt(Math.max(0, R * R - (h - ay) * (h - ay)));

      if (isLeft) {
        return [
          `M ${ax + dxT} 0`,
          `L ${midX} 0`,
          `L ${midX} ${midY - nr}`,
          `A ${nr} ${nr} 0 0 0 ${midX} ${midY + nr}`,
          `L ${midX} ${h}`,
          `L ${ax + dxB} ${h}`,
          `A ${R} ${R} 0 1 0 ${ax + dxT} 0`,
          `Z`,
        ].join(" ");
      } else {
        return [
          `M ${midX} 0`,
          `L ${ax - dxT} 0`,
          `A ${R} ${R} 0 1 1 ${ax - dxB} ${h}`,
          `L ${midX} ${h}`,
          `L ${midX} ${midY + nr}`,
          `A ${nr} ${nr} 0 0 0 ${midX} ${midY - nr}`,
          `L ${midX} 0`,
          `Z`,
        ].join(" ");
      }
    }

    // Fallback: avatar doesn't overflow enough, use original rectangular path
    const BR = 8;
    if (isLeft) {
      return [
        `M ${BR} 0`,
        `L ${midX} 0`,
        `L ${midX} ${midY - nr}`,
        `A ${nr} ${nr} 0 0 0 ${midX} ${midY + nr}`,
        `L ${midX} ${h}`,
        `L ${BR} ${h}`,
        `A ${BR} ${BR} 0 0 1 0 ${h - BR}`,
        `L 0 ${BR}`,
        `A ${BR} ${BR} 0 0 1 ${BR} 0`,
        `Z`,
      ].join(" ");
    } else {
      return [
        `M ${midX} 0`,
        `L ${w - BR} 0`,
        `A ${BR} ${BR} 0 0 1 ${w} ${BR}`,
        `L ${w} ${h - BR}`,
        `A ${BR} ${BR} 0 0 1 ${w - BR} ${h}`,
        `L ${midX} ${h}`,
        `L ${midX} ${midY + nr}`,
        `A ${nr} ${nr} 0 0 0 ${midX} ${midY - nr}`,
        `L ${midX} 0`,
        `Z`,
      ].join(" ");
    }
  };

  const avatarClasses =
    "flex-shrink-0 aspect-square rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary";

  const avatarStyle = {
    height: `calc(100% + ${AVATAR_OVERFLOW * 2}px)`,
    marginTop: `-${AVATAR_OVERFLOW}px`,
    marginBottom: `-${AVATAR_OVERFLOW}px`,
    minHeight: "1.7rem",
    maxHeight: "3.8rem",
  };

  return (
    <div className="relative" ref={containerRef} style={{ overflow: "visible" }}>
      {/* Two cards side by side */}
      <div className="relative flex items-stretch" style={{ overflow: "visible" }}>
        {/* Left card */}
        {(() => {
          const p = sortedParticipants[0];
          const isTurn = currentTurnUserId === p.user_id;
          return (
            <div
              className={`flex-1 min-w-0 rounded-l-lg p-1.5 sm:p-2 pr-6 sm:pr-7 transition-colors relative cursor-pointer ${
                isTurn ? "bg-muted/50" : "bg-card"
              }`}
              style={{ overflow: "visible" }}
              onClick={() => onProfileClick(p.user_id)}
            >
              <div className="flex items-center gap-1.5 sm:gap-3 h-full">
                <div
                  ref={leftAvatarRef}
                  className={avatarClasses}
                  style={{ ...avatarStyle, marginLeft: "4px", marginRight: "0" }}
                >
                  {p.profiles.avatar_url ? (
                    <img
                      src={p.profiles.avatar_url}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-sm sm:text-lg font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] sm:text-xs font-bold truncate">
                    {p.profiles.display_name}
                  </p>
                  <p className="text-base sm:text-xl font-bold text-primary">
                    {p.score}
                  </p>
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
              style={{ overflow: "visible" }}
              onClick={() => onProfileClick(p.user_id)}
            >
              <div className="flex items-center gap-1.5 sm:gap-3 h-full flex-row-reverse">
                <div
                  ref={rightAvatarRef}
                  className={avatarClasses}
                  style={{ ...avatarStyle, marginRight: "4px", marginLeft: "0" }}
                >
                  {p.profiles.avatar_url ? (
                    <img
                      src={p.profiles.avatar_url}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-sm sm:text-lg font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0 text-right">
                  <p className="text-[10px] sm:text-xs font-bold truncate">
                    {p.profiles.display_name}
                  </p>
                  <p className="text-base sm:text-xl font-bold text-primary">
                    {p.score}
                  </p>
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
