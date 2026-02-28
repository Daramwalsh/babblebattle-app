import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Invisible component that keeps the PWA app-icon badge count in sync.
 *
 * Badge = (games where it's your turn) + (pending friend requests to you) + (pending game invites to you)
 */
const AppBadgeSync = () => {
  const [userId, setUserId] = useState<string | null>(null);
  const badgeRef = useRef(0);

  // Track auth state
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => setUserId(user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const setBadge = (count: number) => {
    badgeRef.current = count;
    if (!("setAppBadge" in navigator)) return;
    if (count > 0) {
      (navigator as any).setAppBadge(count).catch(() => {});
    } else {
      (navigator as any).clearAppBadge().catch(() => {});
    }
  };

  const refreshBadge = async (uid: string) => {
    try {
      // Count games where it's your turn
      const { count: turnCount } = await supabase
        .from("games")
        .select("id", { count: "exact", head: true })
        .eq("current_turn_user_id", uid)
        .eq("status", "active");

      // Count pending friend requests TO this user
      const { count: friendCount } = await supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .eq("friend_id", uid)
        .eq("status", "pending");

      // Count pending game invites TO this user
      const { count: inviteCount } = await supabase
        .from("game_participants")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("status", "pending");

      const total = (turnCount ?? 0) + (friendCount ?? 0) + (inviteCount ?? 0);
      setBadge(total);
    } catch (e) {
      console.warn("[Badge] refresh failed:", e);
    }
  };

  // Main effect: initial fetch + realtime subscriptions + fallbacks
  useEffect(() => {
    if (!userId) {
      setBadge(0);
      return;
    }

    refreshBadge(userId);

    // Subscribe to changes that affect badge count
    const channel = supabase
      .channel("app-badge")
      // Turn changes on games
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games" }, () => {
        refreshBadge(userId);
      })
      // New game invites or acceptance
      .on("postgres_changes", { event: "*", schema: "public", table: "game_participants" }, () => {
        refreshBadge(userId);
      })
      // Friend requests
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        refreshBadge(userId);
      })
      .subscribe();

    // Refresh when app comes back to foreground (catches missed events)
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshBadge(userId);
    };
    document.addEventListener("visibilitychange", onVisibility);

    // Periodic fallback poll every 30s
    const interval = setInterval(() => refreshBadge(userId), 30_000);

    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
      setBadge(0);
    };
  }, [userId]);

  return null;
};

export default AppBadgeSync;
