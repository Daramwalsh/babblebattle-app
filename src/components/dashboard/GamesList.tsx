import { useEffect, useState, useRef, useCallback, useLayoutEffect, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trash2, CircleMinus, AlertTriangle, Clock, Play, ChevronDown, CheckCircle2, XCircle, BellRing, Skull, Sparkles, Trophy, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";


export interface GameGuess {
  guess: string;
  user_id: string;
  created_at: string;
}

export interface Game {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
  created_by: string;
  current_turn_user_id: string | null;
  stats_recorded: boolean;
  evil_mode?: boolean | null;
  theme_id?: string | null;
  participants: { user_id: string; score: number; status: string; resigned?: boolean | null; profiles: { display_name: string } }[];
  guesses: GameGuess[];
}

/** Scales the whole panel content down as one unit on narrow screens; content always fills the panel width. */
const ScaledPanelContent = ({ children }: { children: ReactNode }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [outerWidth, setOuterWidth] = useState(0);
  const [scaledHeight, setScaledHeight] = useState<number>();

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const measure = () => {
      const width = outer.clientWidth;
      setOuterWidth(width);
      const nextScale = width > 0 ? Math.min(1, width / Math.max(1, inner.scrollWidth)) : 1;
      setScale(nextScale);
      setScaledHeight(inner.offsetHeight * nextScale);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outerRef} className="w-full overflow-hidden" style={{ height: scaledHeight }}>
      <div
        ref={innerRef}
        className="origin-top-left"
        style={{ transform: `scale(${scale})`, width: outerWidth || "100%" }}
      >
        {children}
      </div>
    </div>
  );
};

/** Keep the status and clock inside their column without squeezing the player box. */
const ScaledSideColumn = ({ children, centered = false }: { children: ReactNode; centered?: boolean }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number>();
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const measure = () => {
      const nextScale = outer.clientWidth > 0 ? Math.min(1, outer.clientWidth / Math.max(1, inner.scrollWidth)) : 1;
      setScale(nextScale);
      setHeight(inner.offsetHeight * nextScale);
      setOffset(centered ? Math.max(0, (outer.clientWidth - inner.offsetWidth * nextScale) / 2) : Math.max(0, outer.clientWidth - inner.offsetWidth * nextScale));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [centered]);

  return (
    <div ref={outerRef} className="relative w-full min-w-0 self-center overflow-hidden" style={{ height }}>
      <div
        ref={innerRef}
        className={`absolute top-0 flex w-max max-w-40 flex-col justify-center gap-1.5 ${centered ? "items-center" : "items-end"}`}
        style={{ left: offset, transform: `scale(${scale})`, transformOrigin: "top left" }}
      >
        {children}
      </div>
    </div>
  );
};

/** Scales a player name's font size down to fit the available width — never truncates or wraps. */
const FitName = ({ children }: { children: ReactNode }) => {
  const boxRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [fontSize, setFontSize] = useState(14);
  const fontSizeRef = useRef(14);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const text = textRef.current;
    if (!box || !text) return;
    const BASE = 14;
    const measure = () => {
      const avail = box.clientWidth;
      const natural = text.scrollWidth * (BASE / fontSizeRef.current);
      if (avail > 0 && natural > 0) {
        const next = Math.min(BASE, (avail / natural) * BASE);
        fontSizeRef.current = next;
        setFontSize(next);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  return (
    <span ref={boxRef} className="block min-w-0 flex-1 overflow-hidden" style={{ fontSize }}>
      <span ref={textRef} className="block whitespace-nowrap">{children}</span>
    </span>
  );
};

const formatStartDate = (dateStr: string) => {
  const d = new Date(dateStr);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `Started on ${months[d.getMonth()]} ${d.getDate()}`;
};

const getTimeSinceLastPlay = (updatedAt: string) => {
  const now = Date.now();
  const updated = new Date(updatedAt).getTime();
  const diffMs = now - updated;
  const diffMins = diffMs / (1000 * 60);
  const diffHours = diffMs / (1000 * 60 * 60);

  if (diffMins < 60) {
    return { label: `${Math.ceil(diffMins)}m`, hours: diffHours };
  }
  return { label: `${Math.ceil(diffHours)}h`, hours: diffHours };
};

const getTimeColor = (hours: number) => {
  if (hours < 3) return "text-green-500";
  if (hours < 6) return "text-orange-500";
  return "text-red-500";
};

export const SwipeableGameCard = ({
  game, userId, canSwipe, onNavigate, onDelete, unreadCount = 0,
}: {
  game: Game; userId: string; canSwipe: boolean; onNavigate: () => void; onDelete: () => void; unreadCount?: number;
}) => {
  const iResigned = !!game.participants.find(p => p.user_id === userId)?.resigned;
  const isSwipeResign = game.status === "active" && !iResigned && game.participants.filter(p => p.status === "accepted").length > 1;
  const containerRef = useRef<HTMLDivElement>(null);

  // Last guess info
  const lastGuess = game.guesses?.length
    ? game.guesses.reduce((a, b) => new Date(a.created_at) > new Date(b.created_at) ? a : b)
    : null;
  const opponent = game.participants.find(p => p.user_id !== userId && (p.status === "accepted" || p.status === "pending" || p.status === "declined"));
  const lastGuesser = lastGuess
    ? game.participants.find(p => p.user_id === lastGuess.user_id)
    : undefined;
  const lastGuessPlayerName = lastGuess
    ? lastGuess.user_id === userId
      ? "You"
      : lastGuesser?.profiles.display_name || opponent?.profiles.display_name || "Opponent"
    : null;
  const startXRef = useRef(0);
  const currentXRef = useRef(0);
  const swipingRef = useRef(false);
  const [offset, setOffset] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const THRESHOLD = 70;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!canSwipe) return;
    startXRef.current = e.touches[0].clientX;
    currentXRef.current = 0;
    swipingRef.current = false;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (!canSwipe) return;
    const diff = startXRef.current - e.touches[0].clientX;
    currentXRef.current = diff;
    if (diff > 10) swipingRef.current = true;
    if (revealed) {
      setOffset(diff < 0 ? Math.max(0, THRESHOLD + diff) : THRESHOLD);
    } else {
      setOffset(Math.max(0, Math.min(diff, THRESHOLD)));
    }
  };
  const handleTouchEnd = () => {
    if (offset > THRESHOLD / 2) { setOffset(THRESHOLD); setRevealed(true); }
    else { setOffset(0); setRevealed(false); }
  };
  const handleClick = () => {
    if (swipingRef.current) return;
    if (revealed) { setOffset(0); setRevealed(false); return; }
    onNavigate();
  };

  // opponent already computed above
  const myScore = game.participants.find(p => p.user_id === userId)?.score || 0;
  const opponentScore = opponent?.score || 0;
  const isActive = game.status === "active";
  const isPendingGame = game.status === "waiting" || game.status === "pending";

  const acceptedPlayers = game.participants.filter(p => p.status === "accepted");
  const pendingPlayers = game.participants.filter(p => p.status === "pending");
  const isCreator = game.created_by === userId;
  const reminderKey = `babble_invite_reminder_${game.id}`;
  const { toast } = useToast();
  const [reminderSending, setReminderSending] = useState(false);
  const [reminderSent, setReminderSent] = useState(() => {
    const ts = Number(localStorage.getItem(reminderKey) || 0);
    return Date.now() - ts < 60 * 60 * 1000; // 1 hour cooldown
  });

  const handleSendReminder = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (reminderSending || reminderSent) return;
    setReminderSending(true);
    try {
      const actorName = game.participants.find(p => p.user_id === userId)?.profiles.display_name || "Someone";
      const { data: { session } } = await supabase.auth.getSession();
      const results = await Promise.all(
        pendingPlayers.map(p =>
          fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-turn-notification`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session?.access_token}`,
            },
            body: JSON.stringify({
              type: "invite_reminder",
              target_user_id: p.user_id,
              game_id: game.id,
              actor_name: actorName,
            }),
          }).then(r => r.ok).catch(() => false)
        )
      );
      if (results.some(Boolean)) {
        localStorage.setItem(reminderKey, String(Date.now()));
        setReminderSent(true);
        toast({ title: "Reminder sent", description: "We nudged the players who haven't accepted yet." });
      } else {
        toast({ title: "Reminder failed", description: "Try again later", variant: "destructive" });
      }
    } finally {
      setReminderSending(false);
    }
  };
  const isGroupGame = game.participants.filter(p => p.status !== "declined").length > 2;
  const topScore = Math.max(...acceptedPlayers.map(p => p.score), 0);
  const leaders = acceptedPlayers.filter(p => p.score === topScore);
  const groupOutcome = leaders.length > 1
    ? "It's a draw"
    : leaders[0]?.user_id === userId
      ? "You won!"
      : `${leaders[0]?.profiles.display_name} won`;

  const topStatusText = isPendingGame
    ? "Get ready!"
    : null;

  const lastActivityTime = lastGuess?.created_at || game.updated_at;
  const timeSince = getTimeSinceLastPlay(lastActivityTime);
  const timeColor = getTimeColor(timeSince.hours);

  // 72h expiry: warn in last 24 hours (48-72h)
  const hoursTotal = timeSince.hours;
  const isExpiring = isActive && hoursTotal >= 48 && hoursTotal < 72;
  const remainingHours = Math.max(0, 72 - hoursTotal);
  const remainingMins = Math.max(0, Math.ceil(remainingHours * 60));
  const expiryLabel = remainingMins >= 60 
    ? `Game expires in ${Math.ceil(remainingMins / 60)}h — play now!`
    : `Game expires in ${remainingMins}m — play now!`;

  return (
    <div className="relative overflow-hidden rounded-lg" ref={containerRef}>
      <div className="absolute inset-y-0 right-0 flex flex-col items-center justify-center bg-destructive text-destructive-foreground cursor-pointer" style={{ width: THRESHOLD }}
        role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label={isSwipeResign ? "Resign game" : "Delete game"}
        onClick={(e) => { e.stopPropagation(); onDelete(); setOffset(0); setRevealed(false); }}>
        {isSwipeResign ? <CircleMinus className="h-5 w-5" /> : <Trash2 className="h-5 w-5" />}
        <span className="text-[10px] font-semibold mt-0.5">{isSwipeResign ? "Resign" : "Delete"}</span>
      </div>
      <div className="relative border border-border rounded-lg bg-card transition-transform cursor-pointer"
        style={{ transform: `translateX(-${offset}px)`, transition: swipingRef.current ? "none" : "transform 0.2s ease-out" }}
        onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} onClick={handleClick}
        role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label="Open game">

        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground pointer-events-none">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
        {isActive && (
          <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-destructive rounded-l-lg" aria-hidden="true" />
        )}
        {isExpiring && (
          <div className="flex items-center gap-1.5 px-4 py-1.5 bg-red-500/20 text-red-400 text-xs font-bold border-b border-red-500/30">
            <AlertTriangle className="h-3.5 w-3.5" />
            {expiryLabel}
          </div>
        )}

        <ScaledPanelContent>
        <div className="flex flex-col gap-3 p-4">
          <div className={`grid items-stretch gap-3 ${isActive ? "grid-cols-[minmax(0,85fr)_minmax(0,15fr)]" : "grid-cols-[minmax(0,4fr)_minmax(0,1fr)]"}`}>

            {/* Players & scores box */}
            <div className="flex min-w-0 flex-col justify-center gap-1.5 self-center rounded-md border border-border/60 bg-muted/40 px-2 py-3 sm:px-4">
              {isPendingGame ? (
                game.participants.map((p) => (
                  <div key={p.user_id} className="flex items-center gap-2 text-sm">
                    {p.status === "accepted" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
                    ) : p.status === "declined" ? (
                      <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                     <span className={`text-sm font-semibold uppercase flex items-center gap-1.5 min-w-0 flex-1 ${p.status === "declined" ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      <User className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                       <FitName>{p.user_id === userId ? "You" : p.profiles.display_name}</FitName>
                    </span>
                  </div>
                ))
              ) : acceptedPlayers.length > 0 ? (
                [...acceptedPlayers]
                  .sort((a, b) => (a.user_id === userId ? -1 : b.user_id === userId ? 1 : b.score - a.score))
                  .map((p) => {
                    const isYou = p.user_id === userId;
                    const isLeader = acceptedPlayers.length > 1 && p.score === topScore && topScore > 0;
                    const isWinner = !isActive && isLeader;
                    return (
                  <div key={p.user_id} className="flex items-start justify-between gap-2">
                     <span className={`text-sm uppercase leading-snug flex items-center gap-1.5 min-w-0 flex-1 ${isWinner ? "font-bold text-green-500" : isYou ? "font-bold text-foreground" : "font-semibold text-foreground/90"}`}>
                      {isWinner ? <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <User className={`h-3.5 w-3.5 shrink-0 ${isActive && p.user_id === game.current_turn_user_id ? "text-primary" : "opacity-70"}`} aria-hidden="true" />}
                       <FitName>{isYou ? "You" : p.profiles.display_name}</FitName>
                    </span>
                     <span className={`flex items-center gap-1 shrink-0 text-sm font-bold tabular-nums ${isLeader ? "text-green-500" : !isActive ? "text-foreground" : "text-foreground/70"}`}>
                      {p.score}
                    </span>
                  </div>
                    );
                  })
              ) : (
                <span className="text-sm text-muted-foreground whitespace-nowrap">Waiting...</span>
              )}
              {isPendingGame && isCreator && pendingPlayers.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-1.5 w-full h-7 gap-1.5 text-xs"
                  disabled={reminderSending || reminderSent}
                  onClick={handleSendReminder}
                >
                  <BellRing className="h-3.5 w-3.5" />
                  {reminderSent ? "Reminder sent" : reminderSending ? "Sending..." : "Send reminder"}
                </Button>
              )}
            </div>

            {/* Right column — status text and time since last play */}
            <ScaledSideColumn centered={isActive}>
              {!isActive && (
                <Badge variant={iResigned ? "destructive" : (game.status === "resigned" || game.status === "declined") ? "destructive" : "secondary"}>{iResigned ? "resigned" : game.status}</Badge>
              )}
              {!isPendingGame && acceptedPlayers.length <= 1 && (
                <p className="text-xs text-muted-foreground text-right">
                  {game.status === "waiting" || game.status === "pending" ? "Waiting for opponent..." : "Solo game"}
                </p>
              )}
              {!isPendingGame && opponent?.status === "declined" && (
                <p className="text-xs text-muted-foreground text-right break-words max-w-full">{opponent.profiles.display_name} declined</p>
              )}
              {topStatusText && (
                <span className="text-xs text-muted-foreground text-right">{topStatusText}</span>
              )}
              {isActive && (
                <div className="flex items-center">
                  <Clock className={`h-4 w-4 ${timeColor}`} />
                  <span className={`ml-1 font-semibold text-sm ${timeColor}`}>{timeSince.label}</span>
                </div>
              )}
            </ScaledSideColumn>
          </div>

          {isActive && (
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                {lastGuess && (
                  <p className="text-xs font-semibold text-foreground/80 break-words">
                    {lastGuessPlayerName} played <span className="font-bold uppercase">{lastGuess.guess}</span>
                  </p>
                )}
                <div className="mt-1 text-xs text-muted-foreground">
                  {formatStartDate(game.created_at)}
                </div>
              </div>
              {/* Labels — bottom-right, beside played/started lines */}
              <div className="flex flex-row items-center gap-1.5 shrink-0">
                {iResigned && (
                  <Badge variant="destructive">resigned</Badge>
                )}
                {game.theme_id && (
                  <Badge variant="outline" className="gap-1 border-primary/50 text-primary">
                    <Sparkles className="h-3 w-3" aria-hidden="true" /> Themed
                  </Badge>
                )}
                {game.evil_mode && (
                  <Badge variant="destructive" className="gap-1">
                    <Skull className="h-3 w-3" /> Evil
                  </Badge>
                )}
              </div>
            </div>
          )}
        </div>
        </ScaledPanelContent>
      </div>
    </div>
  );
};

export const GamesList = ({ userId, onFinishedGames, onUnreadCounts }: { userId: string; onFinishedGames?: (games: Game[]) => void; onUnreadCounts?: (counts: Record<string, number>) => void }) => {
  const navigate = useNavigate();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmGame, setConfirmGame] = useState<Game | null>(null);
  const gameIdsRef = useRef<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const [showAllFinished, setShowAllFinished] = useState(false);
  const [unreadByGame, setUnreadByGame] = useState<Record<string, number>>({});

  const fetchUnreadCounts = useCallback(async (gameIds: string[]) => {
    if (gameIds.length === 0) { setUnreadByGame({}); return; }
    const [readsRes, msgsRes] = await Promise.all([
      (supabase.from("game_chat_reads").select("game_id, last_read_at") as any)
        .eq("user_id", userId).in("game_id", gameIds),
      (supabase.from("game_messages").select("game_id, user_id, created_at") as any)
        .in("game_id", gameIds).neq("user_id", userId),
    ]);
    const lastRead: Record<string, string> = {};
    (readsRes.data || []).forEach((r: any) => { lastRead[r.game_id] = r.last_read_at; });
    const counts: Record<string, number> = {};
    (msgsRes.data || []).forEach((m: any) => {
      const lr = lastRead[m.game_id];
      if (!lr || m.created_at > lr) counts[m.game_id] = (counts[m.game_id] || 0) + 1;
    });
    setUnreadByGame(counts);
  }, [userId]);

  const fetchGames = useCallback(async () => {
    const { data, error } = await (supabase
      .from("game_participants")
      .select(`
        game_id,
        status,
        games (
           id, status, created_at, updated_at, created_by, current_turn_user_id, evil_mode, theme_id,
          game_participants (user_id, score, status, resigned, profiles (display_name)),
          game_guesses (guess, user_id, created_at)
        )
      `) as any)
      .eq("user_id", userId)
      .eq("status", "accepted");

    if (error) {
      console.error("Error fetching games:", error);
    } else {
      const gamesData = (data as any[])
        .map((item: any) => ({ ...item.games, participants: item.games.game_participants, guesses: item.games.game_guesses || [] }))
        .filter(Boolean);
      setGames(gamesData);
      gameIdsRef.current = gamesData.map((g: Game) => g.id);
      fetchUnreadCounts(gameIdsRef.current);
    }
    setLoading(false);
  }, [userId, fetchUnreadCounts]);

  const debouncedFetchGames = useCallback(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(fetchGames, 300);
  }, [fetchGames]);

  // Refetch when returning to the dashboard (tab focus or navigation)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchGames();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    // Also refetch on mount (covers navigation back from game)
    fetchGames();
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [fetchGames]);

  useEffect(() => {
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let currentChannel: ReturnType<typeof supabase.channel> | null = null;

    let backoff = 3000;

    const createChannel = () => {
      if (!isActive) return;
      if (currentChannel) supabase.removeChannel(currentChannel);

      const channel = supabase
        .channel(`games-dashboard-${userId}`);
      
      // Listen to all games UPDATEs — RLS scopes to games user participates in
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "games" }, () => {
        debouncedFetchGames();
      });

      // Detect new game invites/changes targeting this user
      channel.on("postgres_changes", { event: "*", schema: "public", table: "game_participants", filter: `user_id=eq.${userId}` }, () => {
        debouncedFetchGames();
      });

      // New chat messages → refresh unread counts
      channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "game_messages" }, () => {
        fetchUnreadCounts(gameIdsRef.current);
      });

      channel.subscribe((status, err) => {
        console.log(`Dashboard realtime status: ${status}`, err || '');
        if (status === 'SUBSCRIBED') {
          backoff = 3000;
          fetchGames();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.warn(`Dashboard channel ${status}, reconnecting in ${backoff / 1000}s...`);
          if (isActive) {
            reconnectTimeout = setTimeout(createChannel, backoff);
            backoff = Math.min(backoff * 2, 30000);
          }
        }
      });

      currentChannel = channel;
    };

    createChannel();

    return () => {
      isActive = false;
      clearTimeout(reconnectTimeout);
      clearTimeout(debounceRef.current);
      if (currentChannel) supabase.removeChannel(currentChannel);
    };
  }, [userId, fetchGames, debouncedFetchGames, fetchUnreadCounts]);

  const isSoloGame = (game: Game) => game.participants.filter(p => p.status === "accepted").length <= 1;
  const iResignedFrom = (game: Game) => !!game.participants.find(p => p.user_id === userId)?.resigned;
  const isFinishedGame = (game: Game) => game.status === "completed" || game.status === "resigned" || game.status === "declined" || iResignedFrom(game);

  const handleDeleteGame = async (game: Game) => {
    try {
      await supabase.from("game_guesses").delete().eq("game_id", game.id);
      await supabase.from("game_words").delete().eq("game_id", game.id);
      await supabase.from("game_participants").delete().eq("game_id", game.id);
      await supabase.from("games").delete().eq("id", game.id);
      fetchGames();
    } catch (error) {
      console.error("Error deleting game:", error);
    }
  };

  const handleResignGame = async (game: Game) => {
    try {
      const { data, error } = await supabase.rpc("resign_game", { p_game_id: game.id });
      if (error) { console.error("Failed to resign: " + error.message); return; }
      if (data && typeof data === 'object' && 'error' in data) {
        console.error("Failed to resign: " + (data as any).error);
        return;
      }
      fetchGames();
    } catch (error) {
      console.error("Error resigning game:", error);
    }
  };

  const handleDeleteOrResign = async (game: Game) => {
    if (isFinishedGame(game) || isSoloGame(game)) await handleDeleteGame(game);
    else await handleResignGame(game);
  };

  const byRecent = (a: Game, b: Game) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  const finishedGames = games.filter(isFinishedGame).sort(byRecent);

  // Report finished games to parent (must be before early returns)
  useEffect(() => {
    onFinishedGames?.(finishedGames);
  }, [games]); // eslint-disable-line react-hooks/exhaustive-deps

  // Report unread counts to parent (for finished game cards)
  useEffect(() => {
    onUnreadCounts?.(unreadByGame);
  }, [unreadByGame]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="text-center py-8 text-muted-foreground">Loading games...</div>;
  
  if (games.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground mb-4">No games yet</p>
        <Button onClick={() => navigate("/new-game")}>Start your first game!</Button>
      </div>
    );
  }

  const yourTurnGames = games.filter(g => g.status === "active" && !iResignedFrom(g) && g.current_turn_user_id === userId).sort(byRecent);
  const opponentTurnGames = games.filter(g => g.status === "active" && !iResignedFrom(g) && g.current_turn_user_id !== userId).sort(byRecent);
  const pendingGames = games.filter(g => (g.status === "waiting" || g.status === "pending") && !iResignedFrom(g)).sort(byRecent);
  const hasNoGames = yourTurnGames.length === 0 && opponentTurnGames.length === 0 && pendingGames.length === 0 && finishedGames.length === 0;

  return (
    <>
      {hasNoGames && (
        <div className="text-center py-12">
          <p className="text-muted-foreground mb-4">No games yet</p>
          <Button onClick={() => navigate("/new-game")}>Start your first game!</Button>
        </div>
      )}

      {yourTurnGames.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-semibold text-sm flex items-center gap-1.5 text-green-500">
            <Play className="h-3.5 w-3.5 fill-green-500" />
            Your Turn
          </h3>
          {yourTurnGames.map((game) => (
            <SwipeableGameCard key={game.id} game={game} userId={userId} canSwipe={true} unreadCount={unreadByGame[game.id] || 0}
              onNavigate={() => navigate(`/game/${game.id}`)} onDelete={() => setConfirmGame(game)} />
          ))}
        </div>
      )}

      {opponentTurnGames.length > 0 && (
        <div className="space-y-3 mt-6">
          <h3 className="font-semibold text-sm flex items-center gap-1.5 text-orange-500">
            <Play className="h-3.5 w-3.5 fill-orange-500 rotate-180" />
            Opponent's Turn
          </h3>
          {opponentTurnGames.map((game) => (
            <SwipeableGameCard key={game.id} game={game} userId={userId} canSwipe={true} unreadCount={unreadByGame[game.id] || 0}
              onNavigate={() => navigate(`/game/${game.id}`)} onDelete={() => setConfirmGame(game)} />
          ))}
        </div>
      )}

      {pendingGames.length > 0 && (
        <div className="space-y-3 mt-6">
          <h3 className="font-semibold text-sm text-muted-foreground">Pending <span className="font-normal text-xs">(waiting for opponent)</span></h3>
          {pendingGames.map((game) => (
            <SwipeableGameCard key={game.id} game={game} userId={userId} canSwipe={true} unreadCount={unreadByGame[game.id] || 0}
              onNavigate={() => navigate(`/game/${game.id}`)} onDelete={() => setConfirmGame(game)} />
          ))}
        </div>
      )}

      {/* Finished games rendered by parent via onFinishedGames callback */}

      <AlertDialog open={!!confirmGame} onOpenChange={(open) => !open && setConfirmGame(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmGame && isFinishedGame(confirmGame) ? "Delete Game?" : confirmGame && isSoloGame(confirmGame) ? "Delete Game?" : "Resign Game?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmGame && (isFinishedGame(confirmGame) || isSoloGame(confirmGame))
                ? "This will permanently delete this game and all its data. This action cannot be undone."
                : "Resigning will end the game and your opponent will win all remaining points. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (confirmGame) handleDeleteOrResign(confirmGame); setConfirmGame(null); }}>
              {confirmGame && (isFinishedGame(confirmGame) || isSoloGame(confirmGame)) ? "Delete" : "Resign"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
