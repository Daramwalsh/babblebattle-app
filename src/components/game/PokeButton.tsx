import React, { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Pointer } from "lucide-react";

export const POKE_DELAY_MS = 5 * 60 * 1000; // 5 minutes

export const POKE_MESSAGES = [
  "Oi! Your tiles are getting cold 🥶",
  "Did you fall asleep on the board? 😴",
  "The letters miss you... come back! 💌",
  "Are you strategising or napping? 🤔💤",
  "Your opponents are growing old waiting ⏳👴",
  "The tiles are staging a protest 🪧",
  "Hello? Is anybody home? 🏠👀",
  "Even the dictionary is yawning 📖🥱",
  "Tick tock, tick tock... ⏰",
  "The board called — it wants attention 📞",
  "Your letters are filing a missing persons report 🔍",
  "Speed round? More like sleep round 😂",
  "Legend has it, they're still thinking... 🤣",
  "Come on, even a sloth would've played by now 🦥",
  "Your opponents just aged a year waiting 🎂",
];

interface PokeButtonProps {
  gameId: string;
  targetUserId: string;
  actorName: string;
  onPoked: () => void;
}

/** Small button that pokes the player whose turn it is. Shown once they go quiet. */
export const PokeButton = ({ gameId, targetUserId, actorName, onPoked }: PokeButtonProps) => {
  const [poking, setPoking] = useState(false);
  const { toast } = useToast();

  const handlePoke = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (poking) return;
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
            target_user_id: targetUserId,
            game_id: gameId,
            actor_name: actorName,
            poke_message: message,
          }),
        }
      );

      if (res.ok) {
        toast({ title: "Nudged! 👉", description: "They'll get the message 😏" });
        onPoked();
      } else {
        toast({ title: "Nudge failed", description: "Try again later", variant: "destructive" });
      }
    } catch {
      toast({ title: "Nudge failed", description: "Try again later", variant: "destructive" });
    } finally {
      setPoking(false);
    }
  };

  return (
    <button
      onClick={handlePoke}
      disabled={poking}
      aria-label="Nudge"
      title="Nudge"
      className="flex-shrink-0 flex items-center justify-center h-4 w-4 rounded-full bg-white/90 text-gray-900 hover:bg-white border border-white/60 shadow-sm transition-all animate-in fade-in zoom-in-90 duration-300 disabled:opacity-50 z-40"
    >
      {poking ? (
        <span className="text-[7px] font-bold leading-none">...</span>
      ) : (
        <Pointer className="h-2.5 w-2.5" />
      )}
    </button>
  );
};

interface UsePokeAvailabilityArgs {
  currentTurnUserId: string | null;
  userId: string;
  gameUpdatedAt: string | undefined;
  resigned: (userId: string) => boolean;
}

/**
 * Returns the user id to poke (the player whose turn it is, if it's not me and
 * they've been inactive 5+ minutes), or null. After poking, hides for 1 minute.
 */
export const usePokeTarget = ({ currentTurnUserId, userId, gameUpdatedAt, resigned }: UsePokeAvailabilityArgs) => {
  const targetId =
    currentTurnUserId && currentTurnUserId !== userId && !resigned(currentTurnUserId)
      ? currentTurnUserId
      : null;

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!targetId || !gameUpdatedAt) {
      setVisible(false);
      return;
    }

    const elapsed = Date.now() - new Date(gameUpdatedAt).getTime();
    const remaining = POKE_DELAY_MS - elapsed;

    if (remaining <= 0) {
      setVisible(true);
      return;
    }

    setVisible(false);
    const timer = setTimeout(() => setVisible(true), remaining);
    return () => clearTimeout(timer);
  }, [targetId, gameUpdatedAt]);

  const handlePoked = () => {
    setVisible(false);
    setTimeout(() => setVisible(true), 60_000); // re-show after 1min
  };

  return visible && targetId ? { targetId, handlePoked } : null;
};
