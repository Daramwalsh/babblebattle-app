import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { usePushNotifications } from "@/hooks/usePushNotifications";

/**
 * Invisible component that ensures push subscription is synced
 * whenever the user is authenticated, regardless of which page they're on.
 * 
 * Also ensures the service worker is registered before the push hook runs,
 * handling cases where vite-plugin-pwa's auto-registration hasn't completed yet.
 */
const PushNotificationSync = () => {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    // Pre-register the service worker if not already controlling
    if ("serviceWorker" in navigator && !navigator.serviceWorker.controller) {
      console.log("[PushSync] No active SW controller — pre-registering /sw.js");
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(
        (reg) => console.log("[PushSync] SW pre-registered, scope:", reg.scope),
        (err) => console.warn("[PushSync] SW pre-registration failed:", err)
      );
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });

    // Check current session
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // The hook auto-ensures subscription on mount when permission is granted
  usePushNotifications(userId);

  return null;
};

export default PushNotificationSync;
