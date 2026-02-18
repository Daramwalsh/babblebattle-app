import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X, SkipForward, CircleMinus, User, LogOut } from "lucide-react";
import { Separator } from "@/components/ui/separator";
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
  onResigned?: () => void;
}

const GameMenu = ({ gameId, isMultiplayer, isMyTurn, gameStatus, onResigned }: GameMenuProps) => {
  const [open, setOpen] = useState(false);
  const [resignConfirm, setResignConfirm] = useState(false);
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
      toast({ title: "Turn passed", description: "It's now your opponent's turn." });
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

      if (isMultiplayer) {
        // Fetch unsolved words and participants in parallel
        const [unsolvedRes, participantsRes] = await Promise.all([
          supabase.from("game_words").select("points").eq("game_id", gameId).eq("is_solved", false),
          supabase.from("game_participants").select("user_id, score").eq("game_id", gameId),
        ]);

        if (unsolvedRes.error) throw unsolvedRes.error;
        if (participantsRes.error) throw participantsRes.error;

        const totalRemaining = (unsolvedRes.data || []).reduce((sum, w) => sum + w.points, 0);
        const opponent = participantsRes.data?.find(p => p.user_id !== user.id);

        if (opponent && totalRemaining > 0) {
          const { error: scoreErr } = await supabase.from("game_participants")
            .update({ score: opponent.score + totalRemaining })
            .eq("game_id", gameId).eq("user_id", opponent.user_id);
          if (scoreErr) {
            console.error("Error awarding points:", scoreErr);
            throw scoreErr;
          }
        }
      }

      const { error } = await supabase.from("games").update({ status: "resigned" }).eq("id", gameId);
      if (error) {
        console.error("Error updating game status:", error);
        throw error;
      }

      // Record stats
      const { error: statsErr } = await supabase.rpc("record_game_stats", { p_game_id: gameId });
      if (statsErr) console.error("Error recording stats:", statsErr);

      toast({ title: "Game resigned" });
      setOpen(false);
      onResigned?.();
    } catch (err: any) {
      console.error("Error resigning:", err);
      toast({ title: "Error", description: err?.message || "Failed to resign.", variant: "destructive" });
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const isActive = gameStatus === "active";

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
          <div className="fixed inset-0 z-[99] bg-black/50" onClick={() => setOpen(false)} />
          <div className="fixed inset-y-0 right-0 w-1/2 z-[100] bg-background flex flex-col animate-in slide-in-from-right duration-200">
          {/* Close button */}
          <div className="flex justify-end p-4">
            <button onClick={() => setOpen(false)} className="text-white hover:text-white/80 h-10 w-10 flex items-center justify-center">
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Menu items */}
          <div className="flex flex-col items-center gap-4 px-8 pt-2">
            {isActive && isMultiplayer && (
              <button
                onClick={handlePass}
                disabled={!isMyTurn}
                className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-border text-foreground text-lg font-medium transition-colors hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <SkipForward className="h-6 w-6 text-primary" />
                Pass
              </button>
            )}

            {isActive && (
              <button
                onClick={() => { setOpen(false); setResignConfirm(true); }}
                className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-destructive/50 text-foreground text-lg font-medium transition-colors hover:bg-destructive/10"
              >
                <CircleMinus className="h-6 w-6 text-destructive" />
                Resign
              </button>
            )}
          </div>

          <div className="flex-1" />

          {/* Bottom section */}
          <div className="flex flex-col items-center gap-3 px-8 pb-8">
            <Separator className="mb-2 bg-border/40" />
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

      <AlertDialog open={resignConfirm} onOpenChange={setResignConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resign Game?</AlertDialogTitle>
            <AlertDialogDescription>
              {isMultiplayer
                ? "Resigning will end the game and your opponent will win all remaining points. This cannot be undone."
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
