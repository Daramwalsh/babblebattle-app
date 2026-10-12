import React, { useRef, useState, useEffect, useLayoutEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Pointer } from "lucide-react";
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
  isGameOver: boolean;
  currentTurnUserId: string | null;
  isMultiplayer: boolean;
  gameId: string;
  userId: string;
  gameUpdatedAt: string;
  profiles: Record<string, { displayName: string; avatarUrl: string | null }>;
  onProfileClick: (userId: string) => void;
}

const NOTCH_R = 26;

const POKE_DELAY_MS = 5 * 60 * 1000; // 5 minutes

const POKE_MESSAGES = [
  "Oi! Your tiles are getting cold 🥶",
  "Did you fall asleep on the board? 😴",
  "The letters miss you... come back! 💌",
  "Are you strategising or napping? 🤔💤",
  "Your opponent is growing old waiting ⏳👴",
  "The tiles are staging a protest 🪧",
  "Hello? Is anybody home? 🏠👀",
  "Even the dictionary is yawning 📖🥱",
  "Tick tock, tick tock... ⏰",
  "The board called — it wants attention 📞",
  "Your letters are filing a missing persons report 🔍",
  "Speed round? More like sleep round 😂",
  "Legend has it, they're still thinking... 🤣",
  "Come on, even a sloth would've played by now 🦥",
  "Your opponent just aged a year waiting 🎂",
];

const PlayerCardsWithNotch = ({
  sortedParticipants,
  isGameOver,
  currentTurnUserId,
  isMultiplayer,
  gameId,
  userId,
  gameUpdatedAt,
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
  const [showPoke, setShowPoke] = useState(false);
  const [poking, setPoking] = useState(false);
  const { toast } = useToast();

  // Determine if opponent is the one whose turn it is and they've been inactive 5min+
  const opponentId = sortedParticipants.find(p => p.user_id !== userId)?.user_id;
  const isOpponentsTurn = currentTurnUserId === opponentId;

  useEffect(() => {
    if (!isOpponentsTurn || !gameUpdatedAt) {
      setShowPoke(false);
      return;
    }

    const updatedMs = new Date(gameUpdatedAt).getTime();
    const elapsed = Date.now() - updatedMs;
    const remaining = POKE_DELAY_MS - elapsed;

    if (remaining <= 0) {
      setShowPoke(true);
      return;
    }

    setShowPoke(false);
    const timer = setTimeout(() => setShowPoke(true), remaining);
    return () => clearTimeout(timer);
  }, [isOpponentsTurn, gameUpdatedAt]);

  const handlePoke = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (poking || !opponentId) return;
    setPoking(true);

    try {
      const message = POKE_MESSAGES[Math.floor(Math.random() * POKE_MESSAGES.length)];

      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-turn-notification`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({
            type: "poke",
            target_user_id: opponentId,
            game_id: gameId,
            actor_name: sortedParticipants.find(p => p.user_id === userId)?.profiles.display_name || "Someone",
            poke_message: message,
          }),
        }
      );

      if (res.ok) {
        toast({ title: "Poked! 👉", description: "They'll get the message 😏" });
        // Hide button for a while after poking
        setShowPoke(false);
        setTimeout(() => setShowPoke(true), 60_000); // re-show after 1min
      } else {
        toast({ title: "Poke failed", description: "Try again later", variant: "destructive" });
      }
    } catch {
      toast({ title: "Poke failed", description: "Try again later", variant: "destructive" });
    } finally {
      setPoking(false);
    }
  };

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
    const newLeft = getInfo(leftAvatarRef.current);
    const newRight = getInfo(rightAvatarRef.current);
    setAvatars(prev => {
      const same = (a: typeof newLeft, b: typeof newLeft) =>
        a === b || (a != null && b != null && a.cx === b.cx && a.cy === b.cy && a.r === b.r);
      if (same(prev.left, newLeft) && same(prev.right, newRight)) return prev;
      return { left: newLeft, right: newRight };
    });
  }, []);

  useLayoutEffect(() => {
    measure();
    const rafId = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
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

    const ax = avatar.cx;
    const arcR = h / 2;

    if (isLeft) {
      return [
        `M ${ax} 0`,
        `L ${midX} 0`,
        `L ${midX} ${midY - nr}`,
        `A ${nr} ${nr} 0 0 0 ${midX} ${midY + nr}`,
        `L ${midX} ${h}`,
        `L ${ax} ${h}`,
        `A ${arcR} ${arcR} 0 0 1 ${ax} 0`,
        `Z`,
      ].join(" ");
    } else {
      return [
        `M ${midX} 0`,
        `L ${ax} 0`,
        `A ${arcR} ${arcR} 0 0 1 ${ax} ${h}`,
        `L ${midX} ${h}`,
        `L ${midX} ${midY + nr}`,
        `A ${nr} ${nr} 0 0 0 ${midX} ${midY - nr}`,
        `L ${midX} 0`,
        `Z`,
      ].join(" ");
    }
  };

  // Determine which side the opponent is on
  const opponentIdx = sortedParticipants.findIndex(p => p.user_id === opponentId);
  const pokeIsLeft = opponentIdx === 0;
  const winningScore = Math.max(...sortedParticipants.map(player => player.score));

  return (
    <div className="relative" ref={containerRef}>
      {/* Two cards side by side */}
      <div className="relative flex items-stretch z-20">
        {/* Left card */}
        {(() => {
          const p = sortedParticipants[0];
          return (
            <div
              className="flex-1 min-w-0 rounded-l-lg p-1 sm:p-1.5 pr-6 sm:pr-7 transition-colors relative cursor-pointer"
              onClick={() => onProfileClick(p.user_id)}
              role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label={`View ${p.profiles?.display_name ?? "player"} profile`}
            >
              <div className="flex items-center gap-1.5 sm:gap-2 h-full">
                <div
                  ref={leftAvatarRef}
                  className="flex-shrink-0 aspect-square h-full min-h-[1.4rem] max-h-[2.5rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-0.5"
                >
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs sm:text-sm font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs sm:text-sm font-bold truncate">{p.profiles.display_name}</p>
                  <div className="flex items-center gap-1.5">
                     <p className={`text-xs sm:text-sm font-bold ${isGameOver && p.score < winningScore ? 'text-foreground' : currentTurnUserId === p.user_id ? 'text-background' : 'text-primary'}`}>{p.score}</p>
                    {showPoke && pokeIsLeft && (
                      <button
                        onClick={handlePoke}
                        disabled={poking}
                        className="text-[8px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-white/90 text-gray-900 hover:bg-white border border-white/60 shadow-sm transition-all animate-in fade-in zoom-in-90 duration-300 disabled:opacity-50 z-40 whitespace-nowrap"
                      >
                        {poking ? "..." : <><Pointer className="inline h-3 w-3 mr-0.5" /> Poke</>}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Right card */}
        {(() => {
          const p = sortedParticipants[1];
          return (
            <div
              className="flex-1 min-w-0 rounded-r-lg p-1 sm:p-1.5 pl-6 sm:pl-7 transition-colors relative cursor-pointer"
              onClick={() => onProfileClick(p.user_id)}
              role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label={`View ${p.profiles?.display_name ?? "player"} profile`}
            >
              <div className="flex items-center gap-1.5 sm:gap-2 h-full flex-row-reverse">
                <div
                  ref={rightAvatarRef}
                  className="flex-shrink-0 aspect-square h-full min-h-[1.4rem] max-h-[2.5rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-0.5"
                >
                  {p.profiles.avatar_url ? (
                    <img src={p.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs sm:text-sm font-bold text-muted-foreground">
                      {p.profiles.display_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0 text-right">
                  <p className="text-xs sm:text-sm font-bold truncate">{p.profiles.display_name}</p>
                  <div className="flex items-center gap-1.5 justify-end">
                    {showPoke && !pokeIsLeft && (
                      <button
                        onClick={handlePoke}
                        disabled={poking}
                        className="text-[8px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-white/90 text-gray-900 hover:bg-white border border-white/60 shadow-sm transition-all animate-in fade-in zoom-in-90 duration-300 disabled:opacity-50 z-40 whitespace-nowrap"
                      >
                        {poking ? "..." : <>Poke <Pointer className="inline h-3 w-3 ml-0.5" /></>}
                      </button>
                    )}
                     <p className={`text-xs sm:text-sm font-bold ${isGameOver && p.score < winningScore ? 'text-foreground' : currentTurnUserId === p.user_id ? 'text-background' : 'text-primary'}`}>{p.score}</p>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* SVG shaped backgrounds for both cards */}
      {w > 0 && h > 0 && (
        <svg
          className="absolute inset-0 w-full h-full z-10 pointer-events-none"
          viewBox={`0 0 ${w} ${h}`}
          style={{ overflow: "visible" }}
        >
          {turnIdx >= 0 && (
            <path
              d={buildPath(turnIdx !== 0)}
              fill="hsl(var(--card))"
              stroke="none"
            />
          )}
          {turnIdx >= 0 && (
            <path
              d={buildPath(turnIdx === 0)}
              fill="hsl(var(--primary))"
              stroke="hsl(var(--primary))"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      )}

      {/* Chat button centered */}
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

export default React.memo(PlayerCardsWithNotch);
