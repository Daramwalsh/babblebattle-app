import { signOut as mobileSignOut } from "@/mobile/push";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { Menu, X, SkipForward, CircleMinus, User, LogOut, Share2, HelpCircle, Sparkles } from "lucide-react";
import HowToPlayContent from "@/components/HowToPlayContent";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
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

interface GameMenuProps {
  gameId: string;
  isMultiplayer: boolean;
  isMyTurn: boolean;
  gameStatus: string;
  onResigned?: (gameContinues: boolean) => void;
  activePlayerCount?: number;
  hasResigned?: boolean;
  activeWordId?: string | null;
  guessHistory?: Map<string, Array<import('@/types/game').GuessHistoryEntry>>;
  profiles?: Record<string, { displayName: string; avatarUrl: string | null }>;
  channelRef?: React.RefObject<ReturnType<typeof supabase.channel> | null>;
  onShowWhatsNew?: () => void;
}

const GameMenu = ({ gameId, isMultiplayer, isMyTurn, gameStatus, onResigned, activePlayerCount, hasResigned, activeWordId, guessHistory, profiles, channelRef, onShowWhatsNew }: GameMenuProps) => {
  const [open, setOpen] = useState(false);
  const [resignConfirm, setResignConfirm] = useState(false);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  useEscapeKey(() => (showHowToPlay ? setShowHowToPlay(false) : setOpen(false)), open || showHowToPlay);
  const navigate = useNavigate();
  const { toast } = useToast();

  const handlePass = async () => {
    if (!isMultiplayer || !isMyTurn) {
      toast({ title: "Can't pass", description: "You can only pass in multiplayer on your turn.", variant: "destructive" });
      return;
    }
    try {
      const { data, error } = await (supabase.rpc as any)("pass_turn", { p_game_id: gameId });
      if (error) throw error;
      if (data?.error) {
        toast({ title: "Can't pass", description: data.error, variant: "destructive" });
        return;
      }
      // Broadcast instant signal to opponent
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (currentUser) {
        channelRef?.current?.send({ type: 'broadcast', event: 'turn_taken', payload: { user_id: currentUser.id } });
      }
      // turn passed — no toast needed
      setOpen(false);
    } catch (err) {
      console.error("Error passing turn:", err);
      toast({ title: "Error", description: "Failed to pass turn.", variant: "destructive" });
    }
  };

  const handleResign = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast({ title: "Error", description: "You must be logged in.", variant: "destructive" });
        return;
      }

      const { data, error } = await supabase.rpc("resign_game", { p_game_id: gameId });
      if (error) throw error;
      if (data && typeof data === 'object' && 'error' in data) {
        throw new Error((data as any).error);
      }

      // Broadcast instant signal to opponent
      channelRef?.current?.send({ type: 'broadcast', event: 'turn_taken', payload: { user_id: user.id } });
      const gameContinues = !!(data && typeof data === 'object' && (data as any).game_continues);
      // game resigned — no toast needed
      setOpen(false);
      onResigned?.(gameContinues);
    } catch (err: any) {
      console.error("Error resigning:", err);
      toast({ title: "Error", description: err?.message || "Failed to resign.", variant: "destructive" });
    }
  };

  const handleLogout = async () => {
    await mobileSignOut();
    navigate("/");
  };

  const isActive = gameStatus === "active";
  const wordGuesses = activeWordId ? guessHistory?.get(activeWordId) || [] : [];

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-white hover:text-white/80 h-8 w-8 flex items-center justify-center flex-shrink-0"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[99] bg-black/50" onClick={() => setOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label="Game menu" className="fixed inset-y-0 right-0 w-3/4 z-[100] bg-background flex flex-col animate-in slide-in-from-right duration-200">
            {/* Logo + Close */}
            <div className="flex items-center justify-between p-4">
              <img src={babbleBattleLogo} alt="BabbleBattle" className="h-10" />
              <button aria-label="Close menu" onClick={() => setOpen(false)} className="text-white hover:text-white/80 h-10 w-10 flex items-center justify-center">
                <X className="h-6 w-6" />
              </button>
            </div>

            {/* Menu items */}
            <div className="flex flex-col items-center gap-4 px-8 pt-2">
              {isActive && isMultiplayer && !hasResigned && (
                <button
                  onClick={handlePass}
                  disabled={!isMyTurn}
                  className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-border text-foreground text-lg font-medium transition-colors hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <SkipForward className="h-6 w-6 text-primary" />
                  Pass
                </button>
              )}

              {isActive && hasResigned && (
                <div className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-border text-muted-foreground text-lg font-medium">
                  <CircleMinus className="h-6 w-6" />
                  You resigned
                </div>
              )}

              {isActive && !hasResigned && (
                <button
                  onClick={() => { setOpen(false); setResignConfirm(true); }}
                  className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-destructive/50 text-foreground text-lg font-medium transition-colors hover:bg-destructive/10"
                >
                  <CircleMinus className="h-6 w-6 text-destructive" />
                  Resign
                </button>
              )}
            </div>

            {/* Guess History */}
            {wordGuesses.length > 0 && (
              <div className="px-6 pt-4">
                <Separator className="mb-3 bg-border/40" />
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Guess History</p>
                <ScrollArea className="max-h-[40vh]">
                  <div className="flex flex-col gap-1.5">
                    {wordGuesses.map((g, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="text-[10px] font-medium text-muted-foreground w-3 text-right tabular-nums">{i + 1}</span>
                        <div className="flex gap-0.5">
                          {g.guess.split('').map((letter, j) => {
                            const fb = g.feedback[j];
                            const tileBg = fb === 'correct' ? 'bg-green-600' : fb === 'present' ? 'bg-yellow-600' : 'bg-white';
                            const textColor = fb === 'correct' || fb === 'present' ? 'text-white' : 'text-gray-900';
                            const borderClass = fb === 'correct'
                              ? 'border-t-green-400/60 border-l-green-400/60 border-b-green-800/80 border-r-green-800/80'
                              : fb === 'present'
                              ? 'border-t-yellow-400/60 border-l-yellow-400/60 border-b-yellow-800/80 border-r-yellow-800/80'
                              : 'border-t-white/40 border-l-white/40 border-b-gray-400/60 border-r-gray-400/60';
                            return (
                              <div
                                key={j}
                                className={cn(
                                  "flex items-center justify-center rounded border",
                                  tileBg,
                                  borderClass,
                                  "shadow-[0_1px_2px_rgba(0,0,0,0.3),0_2px_4px_rgba(0,0,0,0.15)]"
                                )}
                                style={{ width: 20, height: 20 }}
                              >
                                <span className={cn("text-[13px] font-bold drop-shadow-sm leading-none", textColor)}>
                                  {letter.toUpperCase()}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {profiles && (
                          <div className="w-4 h-4 rounded-full border border-muted-foreground flex items-center justify-center flex-shrink-0">
                            <span className="text-[8px] font-bold text-muted-foreground">
                              {(profiles[g.userId]?.displayName || '?').charAt(0).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            )}

            {/* Colour Guide */}
            <div className="px-6 pt-4">
              <Separator className="mb-3 bg-border/40" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Colour Guide</p>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <div className="bg-green-600 w-5 h-5 rounded-[2px] flex-shrink-0" />
                  <span className="text-xs text-muted-foreground">Correct letter, correct spot</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="bg-yellow-600 w-5 h-5 rounded-[2px] flex-shrink-0" />
                  <span className="text-xs text-muted-foreground">Correct letter, wrong spot in this word</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="bg-muted w-5 h-5 rounded-[2px] flex-shrink-0" />
                  <span className="text-xs text-muted-foreground">Letter not in the word</span>
                </div>
                <div className="mt-2 pt-2 border-t border-border/40">
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Crossover squares</p>
                  <div className="flex items-start gap-2">
                    <div className="bg-yellow-600 w-5 h-5 rounded-[2px] flex-shrink-0 mt-0.5" />
                    <span className="text-xs text-muted-foreground"><span className="text-orange-400 font-medium">Orange</span> — letter belongs in both crossing words (just not at this square)</span>
                  </div>
                  <div className="flex items-start gap-2 mt-1.5">
                    <div className="bg-purple-600 w-5 h-5 rounded-[2px] flex-shrink-0 mt-0.5" />
                    <span className="text-xs text-muted-foreground"><span className="text-purple-400 font-medium">Purple</span> — letter belongs in only one of the two crossing words</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-1" />

            {/* Bottom section */}
            <div className="flex flex-col items-center gap-3 px-8 pb-8">
              <Separator className="mb-2 bg-border/40" />
              <button
                onClick={() => setShowHowToPlay(true)}
                className="w-full max-w-xs flex items-center gap-4 px-6 py-3 rounded-xl text-muted-foreground text-base font-medium transition-colors hover:text-foreground hover:bg-card"
              >
                <HelpCircle className="h-5 w-5" />
                How to Play
              </button>
              {onShowWhatsNew && (
                <button
                  onClick={() => { setOpen(false); onShowWhatsNew(); }}
                  className="w-full max-w-xs flex items-center gap-4 px-6 py-3 rounded-xl text-muted-foreground text-base font-medium transition-colors hover:text-foreground hover:bg-card"
                >
                  <Sparkles className="h-5 w-5" />
                  What's New
                </button>
              )}
              <button
                onClick={async () => {
                  const shareData = {
                    title: "BabbleBattle",
                    text: "Come play BabbleBattle with me! A fun multiplayer word search game.",
                    url: window.location.origin,
                  };
                  if (navigator.share) {
                    try { await navigator.share(shareData); } catch {}
                  } else {
                    await navigator.clipboard.writeText(`${shareData.text} ${shareData.url}`);
                    toast({ title: "Copied to clipboard!", description: "Share link copied." });
                  }
                }}
                className="w-full max-w-xs flex items-center gap-4 px-6 py-3 rounded-xl text-muted-foreground text-base font-medium transition-colors hover:text-foreground hover:bg-card"
              >
                <Share2 className="h-5 w-5" />
                Share
              </button>
              <button
                onClick={() => { setOpen(false); navigate("/profile"); }}
                className="w-full max-w-xs flex items-center gap-4 px-6 py-3 rounded-xl text-muted-foreground text-base font-medium transition-colors hover:text-foreground hover:bg-card"
              >
                <User className="h-5 w-5" />
                Profile
              </button>
              <button
                onClick={handleLogout}
                className="w-full max-w-xs flex items-center gap-4 px-6 py-3 rounded-xl text-muted-foreground text-base font-medium transition-colors hover:text-destructive hover:bg-card"
              >
                <LogOut className="h-5 w-5" />
                Logout
              </button>
            </div>
          </div>
        </>
      )}

      {/* How to Play Overlay */}
      {showHowToPlay && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[110] bg-black/60" onClick={() => setShowHowToPlay(false)} />
          <div role="dialog" aria-modal="true" aria-label="How to play" className="fixed inset-0 z-[111] flex items-center justify-center p-4">
            <div className="bg-background rounded-2xl border border-border w-full max-w-md max-h-[85vh] overflow-y-auto p-6 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-primary">How to Play</h2>
                <button aria-label="Close how to play" onClick={() => setShowHowToPlay(false)} className="text-muted-foreground hover:text-foreground h-8 w-8 flex items-center justify-center">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <HowToPlayContent />
            </div>
          </div>
        </>
      )}

      <AlertDialog open={resignConfirm} onOpenChange={setResignConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resign Game?</AlertDialogTitle>
            <AlertDialogDescription>
              {isMultiplayer
                ? (activePlayerCount ?? 2) > 2
                  ? "You will leave the game, but the remaining players will keep playing. This cannot be undone."
                  : "Resigning will end the game and your opponent will win all remaining points. This cannot be undone."
                : "Resigning will end the game. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { setResignConfirm(false); handleResign(); }}
            >
              Resign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default GameMenu;
