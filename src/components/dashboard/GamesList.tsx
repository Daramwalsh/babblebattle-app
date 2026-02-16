import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trophy, Users, Trash2 } from "lucide-react";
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
import { toast } from "sonner";

interface Game {
  id: string;
  status: string;
  created_at: string;
  created_by: string;
  current_turn_user_id: string | null;
  stats_recorded: boolean;
  participants: { user_id: string; score: number; status: string; profiles: { display_name: string } }[];
}

const SwipeableGameCard = ({
  game,
  userId,
  canSwipe,
  onNavigate,
  onDelete,
}: {
  game: Game;
  userId: string;
  canSwipe: boolean;
  onNavigate: () => void;
  onDelete: () => void;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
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
      // Allow swiping back
      const newOffset = Math.max(0, THRESHOLD - (startXRef.current - e.touches[0].clientX) * -1);
      setOffset(diff < 0 ? Math.max(0, THRESHOLD + diff) : THRESHOLD);
    } else {
      setOffset(Math.max(0, Math.min(diff, THRESHOLD)));
    }
  };

  const handleTouchEnd = () => {
    if (offset > THRESHOLD / 2) {
      setOffset(THRESHOLD);
      setRevealed(true);
    } else {
      setOffset(0);
      setRevealed(false);
    }
  };

  const handleClick = () => {
    if (swipingRef.current) return;
    if (revealed) {
      setOffset(0);
      setRevealed(false);
      return;
    }
    onNavigate();
  };

  const isSolo = game.participants.filter(p => p.status === "accepted").length <= 1;
  const opponent = game.participants.find(p => p.user_id !== userId && p.status === "accepted");

  return (
    <div className="relative overflow-hidden rounded-lg" ref={containerRef}>
      {/* Delete button behind */}
      <div
        className="absolute inset-y-0 right-0 flex items-center justify-center bg-destructive text-destructive-foreground cursor-pointer"
        style={{ width: THRESHOLD }}
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
          setOffset(0);
          setRevealed(false);
        }}
      >
        <Trash2 className="h-5 w-5" />
      </div>

      {/* Main card */}
      <div
        className="relative flex items-center justify-between p-4 border rounded-lg bg-background transition-transform cursor-pointer"
        style={{ transform: `translateX(-${offset}px)`, transition: swipingRef.current ? "none" : "transform 0.2s ease-out" }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleClick}
      >
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <Badge variant={game.status === "active" ? "default" : game.status === "resigned" ? "destructive" : "secondary"}>
              {game.status}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {new Date(game.created_at).toLocaleDateString()}
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Users className="h-4 w-4 text-muted-foreground" />
            <span>
              {opponent ? opponent.profiles.display_name : "Solo game"}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-warning" />
          <span className="font-semibold">
            {game.participants.find((p: any) => p.user_id === userId)?.score || 0}
          </span>
        </div>
      </div>
    </div>
  );
};

export const GamesList = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmGame, setConfirmGame] = useState<Game | null>(null);

  const fetchGames = async () => {
    const { data, error } = await supabase
      .from("game_participants")
      .select(`
        game_id,
        status,
        games (
          id,
          status,
          created_at,
          created_by,
          current_turn_user_id,
          game_participants (
            user_id,
            score,
            status,
            profiles (display_name)
          )
        )
      `)
      .eq("user_id", userId)
      .eq("status", "accepted");

    if (error) {
      console.error("Error fetching games:", error);
    } else {
      const gamesData = data
        .map((item: any) => ({
          ...item.games,
          participants: item.games.game_participants,
        }))
        .filter(Boolean);
      setGames(gamesData);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchGames();

    const channel = supabase
      .channel("games-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "games" }, () => fetchGames())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  const isSoloGame = (game: Game) =>
    game.participants.filter(p => p.status === "accepted").length <= 1;

  const isFinishedGame = (game: Game) =>
    game.status === "completed" || game.status === "resigned";

  const handleDeleteGame = async (game: Game) => {
    try {
      await supabase.from("game_guesses").delete().eq("game_id", game.id);
      await supabase.from("game_words").delete().eq("game_id", game.id);
      await supabase.from("game_participants").delete().eq("game_id", game.id);
      await supabase.from("games").delete().eq("id", game.id);
      toast.success("Game deleted");
      fetchGames();
    } catch (error) {
      console.error("Error deleting game:", error);
      toast.error("Failed to delete game");
    }
  };

  const handleResignGame = async (game: Game) => {
    try {
      const opponent = game.participants.find(p => p.user_id !== userId && p.status === "accepted");
      const { error: resignError } = await supabase
        .from("games")
        .update({ status: "resigned" })
        .eq("id", game.id);

      if (resignError) {
        console.error("Resign error:", resignError);
        toast.error("Failed to resign: " + resignError.message);
        return;
      }

      if (opponent) {
        const { data: unsolvedWords } = await supabase
          .from("game_words")
          .select("points")
          .eq("game_id", game.id)
          .eq("is_solved", false);

        const bonusPoints = (unsolvedWords || []).reduce((sum, w) => sum + w.points, 0);

        await supabase
          .from("game_participants")
          .update({ score: opponent.score + bonusPoints })
          .eq("game_id", game.id)
          .eq("user_id", opponent.user_id);
      }

      toast.success("You resigned. Your opponent wins!");
      fetchGames();
    } catch (error) {
      console.error("Error resigning game:", error);
      toast.error("Failed to resign");
    }
  };

  const handleDeleteOrResign = async (game: Game) => {
    if (isFinishedGame(game) || isSoloGame(game)) {
      await handleDeleteGame(game);
    } else {
      await handleResignGame(game);
    }
  };

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground">Loading games...</div>;
  }

  if (games.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground mb-4">No games yet</p>
        <Button onClick={() => navigate("/new-game")}>Start your first game!</Button>
      </div>
    );
  }

  const yourTurnGames = games.filter(g => g.status === "active" && g.current_turn_user_id === userId);
  const opponentTurnGames = games.filter(g => g.status === "active" && g.current_turn_user_id !== userId);
  const finishedGames = games.filter(g => g.status !== "active" && g.status !== "pending");

  const hasNoGames = yourTurnGames.length === 0 && opponentTurnGames.length === 0 && finishedGames.length === 0;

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
          <h3 className="font-semibold text-sm text-muted-foreground">Your Turn</h3>
          {yourTurnGames.map((game) => (
            <SwipeableGameCard
              key={game.id}
              game={game}
              userId={userId}
              canSwipe={game.created_by === userId}
              onNavigate={() => navigate(`/game/${game.id}`)}
              onDelete={() => setConfirmGame(game)}
            />
          ))}
        </div>
      )}

      {opponentTurnGames.length > 0 && (
        <div className="space-y-3 mt-6">
          <h3 className="font-semibold text-sm text-muted-foreground">Opponent's Turn</h3>
          {opponentTurnGames.map((game) => (
            <SwipeableGameCard
              key={game.id}
              game={game}
              userId={userId}
              canSwipe={game.created_by === userId}
              onNavigate={() => navigate(`/game/${game.id}`)}
              onDelete={() => setConfirmGame(game)}
            />
          ))}
        </div>
      )}

      {finishedGames.length > 0 && (
        <div className="space-y-3 mt-6">
          <h3 className="font-semibold text-sm text-muted-foreground">Finished Games <span className="font-normal text-xs">(auto-removed after 7 days)</span></h3>
          {finishedGames.map((game) => (
            <SwipeableGameCard
              key={game.id}
              game={game}
              userId={userId}
              canSwipe={game.created_by === userId}
              onNavigate={() => navigate(`/game/${game.id}`)}
              onDelete={() => setConfirmGame(game)}
            />
          ))}
        </div>
      )}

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
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (confirmGame) handleDeleteOrResign(confirmGame);
                setConfirmGame(null);
              }}
            >
              {confirmGame && (isFinishedGame(confirmGame) || isSoloGame(confirmGame)) ? "Delete" : "Resign"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
