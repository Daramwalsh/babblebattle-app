import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";
import { toast } from "sonner";

interface GameInvite {
  id: string;
  game_id: string;
  status: string;
  game: {
    id: string;
    created_at: string;
    created_by_profile: { display_name: string } | null;
  };
}

export const GameInvites = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  const [invites, setInvites] = useState<GameInvite[]>([]);

  useEffect(() => {
    fetchInvites();

    const channel = supabase
      .channel("game-invites")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "game_participants" },
        () => fetchInvites()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const fetchInvites = async () => {
    // Use `as any` to work around stale generated types
    const { data, error } = await (supabase
      .from("game_participants")
      .select("id, game_id, status, games(id, created_at, created_by)") as any)
      .eq("user_id", userId)
      .eq("status", "pending");

    if (error) {
      console.error("Error fetching game invites:", error);
      return;
    }

    if (!data || data.length === 0) {
      setInvites([]);
      return;
    }

    const creatorIds = [...new Set((data as any[]).map((d: any) => d.games?.created_by).filter(Boolean))];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", creatorIds);

    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

    const mapped: GameInvite[] = (data as any[]).map((d: any) => ({
      id: d.id,
      game_id: d.game_id,
      status: d.status,
      game: {
        id: d.games?.id,
        created_at: d.games?.created_at,
        created_by_profile: profileMap.get(d.games?.created_by) || null,
      },
    }));

    setInvites(mapped);
  };

  const acceptInvite = async (invite: GameInvite) => {
    const { error } = await (supabase
      .from("game_participants")
      .update({ status: "accepted" } as any)
      .eq("id", invite.id) as any);

    if (error) {
      toast.error("Failed to accept invite");
    } else {
      toast.success("Game invite accepted!");
      navigate(`/game/${invite.game_id}`);
    }
  };

  const declineInvite = async (invite: GameInvite) => {
    const { error } = await supabase
      .from("game_participants")
      .delete()
      .eq("id", invite.id);

    if (error) {
      toast.error("Failed to decline invite");
    } else {
      toast.success("Game invite declined");
      fetchInvites();
    }
  };

  if (invites.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-sm text-muted-foreground">Pending Game Invites</h3>
      {invites.map((invite) => (
        <div
          key={invite.id}
          className="flex items-center justify-between p-3 border rounded-lg bg-accent/5"
        >
          <div>
            <p className="font-medium text-sm">
              {invite.game.created_by_profile?.display_name || "Someone"} invited you to a game
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(invite.game.created_at).toLocaleDateString()}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => acceptInvite(invite)}>
              <Check className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => declineInvite(invite)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};
