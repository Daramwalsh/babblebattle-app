import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { usePushNotifications } from "@/hooks/usePushNotifications";

/**
 * Invisible component that ensures push subscription is synced
 * whenever the user is authenticated, regardless of which page they're on.
 */
const PushNotificationSync = () => {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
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
