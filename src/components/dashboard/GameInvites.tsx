import { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Check, X, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

interface GameInvite {
  id: string;
  game_id: string;
  status: string;
  game: {
    id: string;
    created_at: string;
    theme_id: string | null;
    created_by_profile: { display_name: string } | null;
  };
}

export const GameInvites = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  const [invites, setInvites] = useState<GameInvite[]>([]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const isActiveRef = useRef(true);

  const fetchInvites = useCallback(async () => {
    const { data, error } = await (supabase
      .from("game_participants")
       .select("id, game_id, status, games(id, created_at, created_by, theme_id)") as any)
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
         theme_id: d.games?.theme_id ?? null,
        created_by_profile: profileMap.get(d.games?.created_by) || null,
      },
    }));

    setInvites(mapped);
  }, [userId]);

  useEffect(() => {
    isActiveRef.current = true;
    let reconnectTimeout: ReturnType<typeof setTimeout>;

    let backoff = 3000;

    const createChannel = () => {
      if (!isActiveRef.current) return;
      if (channelRef.current) supabase.removeChannel(channelRef.current);

      const channel = supabase
        .channel(`game-invites-${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "game_participants", filter: `user_id=eq.${userId}` },
          () => fetchInvites()
        )
        .subscribe((status, err) => {
          if (status === "SUBSCRIBED") {
            backoff = 3000;
            fetchInvites();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            console.warn(`Invites channel ${status}, reconnecting in ${backoff / 1000}s...`, err || "");
            if (isActiveRef.current) {
              reconnectTimeout = setTimeout(createChannel, backoff);
              backoff = Math.min(backoff * 2, 30000);
            }
          }
        });

      channelRef.current = channel;
    };

    createChannel();

    return () => {
      isActiveRef.current = false;
      clearTimeout(reconnectTimeout);
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [userId, fetchInvites]);

  const acceptInvite = async (invite: GameInvite) => {
    const { error } = await supabase.rpc("accept_game_invite", {
      p_participant_id: invite.id,
    });

    if (error) {
      console.error("Failed to accept invite", error);
      toast.error("Failed to accept invite: " + error.message);
    } else {
      toast.success("Invite accepted!");
      navigate(`/game/${invite.game_id}`);
    }
  };

  const declineInvite = async (invite: GameInvite) => {
    // Mark participant as declined
    const { error: partError } = await supabase
      .from("game_participants")
      .update({ status: "declined" })
      .eq("id", invite.id);

    if (partError) {
      console.error("Failed to decline invite", partError);
      toast.error("Failed to decline invite");
      return;
    }

    // Mark the game as declined
    await supabase
      .from("games")
      .update({ status: "declined" })
      .eq("id", invite.game_id);

    toast.success("Invite declined");
    fetchInvites();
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
             {invite.game.theme_id && (
               <Badge variant="outline" className="mt-1 gap-1 border-primary/50 text-primary">
                 <Sparkles className="h-3 w-3" aria-hidden="true" /> Themed
               </Badge>
             )}
            <p className="text-xs text-muted-foreground">
              {new Date(invite.game.created_at).toLocaleDateString()}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => acceptInvite(invite)} aria-label="Accept invite">
              <Check className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => declineInvite(invite)} aria-label="Decline invite">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};
