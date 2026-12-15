import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { setNativeBadgeCount, onNativeMessage } from "@/lib/nativeBridge";


/**
 * Invisible component that keeps the PWA app-icon badge count in sync.
 *
 * Badge = (games where it's your turn) + (pending friend requests to you) + (pending game invites to you)
 *
 * The authoritative count is also delivered inside every push payload and applied
 * by the service worker, so the badge stays correct while the app is closed
 * (including in Do Not Disturb). This component keeps the foreground in sync.
 */
const AppBadgeSync = () => {
  const [userId, setUserId] = useState<string | null>(null);
  const badgeRef = useRef(0);

  // Track auth state
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => setUserId(user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUserId(session?.user?.id ?? null);
      // Only clear the badge on an explicit sign-out
      if (event === "SIGNED_OUT") setBadge(0);
    });
    return () => subscription.unsubscribe();
  }, []);

  const setBadge = (count: number) => {
    badgeRef.current = count;
    // Mirror to the Capacitor native shell
    setNativeBadgeCount(count);
    if (!("setAppBadge" in navigator)) return;
    if (count > 0) {
      (navigator as any).setAppBadge(count).catch(() => {});
    } else {
      (navigator as any).clearAppBadge().catch(() => {});
    }
  };


  const refreshBadge = async (uid: string) => {
    try {
      // Server-side authoritative count (same function used by push notifications)
      const { data, error } = await supabase.rpc("get_badge_count" as any, { p_user_id: uid });
      if (!error && typeof data === "number") {
        setBadge(data);
        return;
      }

      // Fallback: compute client-side
      const { count: turnCount } = await supabase
        .from("games")
        .select("id", { count: "exact", head: true })
        .eq("current_turn_user_id", uid)
        .eq("status", "active");

      const { count: friendCount } = await supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .eq("friend_id", uid)
        .eq("status", "pending");

      const { count: inviteCount } = await supabase
        .from("game_participants")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("status", "pending");

      setBadge((turnCount ?? 0) + (friendCount ?? 0) + (inviteCount ?? 0));
    } catch (e) {
      console.warn("[Badge] refresh failed:", e);
    }
  };

  // Main effect: initial fetch + realtime subscriptions + fallbacks
  useEffect(() => {
    if (!userId) return;

    refreshBadge(userId);

    // Subscribe to changes that affect badge count
    const channel = supabase
      .channel("app-badge")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games" }, () => {
        refreshBadge(userId);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "game_participants" }, () => {
        refreshBadge(userId);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        refreshBadge(userId);
      })
      .subscribe();

    // Refresh when app comes back to foreground (catches missed events, e.g. after DND)
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshBadge(userId);
    };
    const onFocus = () => refreshBadge(userId);
    const onPageShow = () => refreshBadge(userId);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);

    // Imperative refresh requested by other parts of the app (e.g. after a guess)
    const onRefreshBadge = () => refreshBadge(userId);
    window.addEventListener("babble:refresh-badge", onRefreshBadge);

    // Apply badge counts pushed by the service worker immediately
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "PUSH_RECEIVED") {
        if (typeof event.data.badge === "number") {
          setBadge(event.data.badge);
        } else {
          refreshBadge(userId);
        }
      } else if (event.data?.type === "NOTIFICATION_CLICKED") {
        // User tapped a notification; refresh the badge right away in case the
        // app was closed and missed realtime updates.
        if (typeof event.data.badge === "number") {
          setBadge(event.data.badge);
        } else {
          refreshBadge(userId);
        }
      }
    };
    navigator.serviceWorker?.addEventListener("message", onSwMessage);

    const stopNativeMessages = onNativeMessage(message => {
      if (
        message.type === "PUSH_RECEIVED" ||
        message.type === "NOTIFICATION_CLICKED" ||
        message.type === "APP_RESUMED"
      ) {
        void refreshBadge(userId);
      }
    });


    // Periodic fallback poll every 30s
    const interval = setInterval(() => refreshBadge(userId), 30_000);

    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("babble:refresh-badge", onRefreshBadge);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
      stopNativeMessages();
      clearInterval(interval);
    };
  }, [userId]);

  return null;
};

export default AppBadgeSync;
