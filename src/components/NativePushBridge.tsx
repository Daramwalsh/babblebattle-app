import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { isNativeApp, isNativeAndroid, isNativeIOS, onExpoPushToken, requestNativePushToken } from "@/lib/nativeBridge";

/**
 * When running inside the Expo native shell, register the Expo push token in
 * the same `push_subscriptions` table so the backend can route notifications
 * via Expo Push instead of (or alongside) Web Push.
 */
const NativePushBridge = () => {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => setUserId(user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;
    // Nudge the native shell — it may already have a token but waits to be asked.
    requestNativePushToken();
  }, []);

  useEffect(() => {
    if (!isNativeApp() || !userId) return;

    const off = onExpoPushToken(async (token) => {
      const endpoint = `expo://${token}`;
      const platform = isNativeIOS() ? "ios" : isNativeAndroid() ? "android" : "unknown";
      const subJson = {
        endpoint,
        expo: true,
        token,
        platform,
      };
      const deviceLabel =
        platform === "ios" ? "iOS Native" : platform === "android" ? "Android Native" : "Native";

      try {
        const { data: existing } = await (supabase
          .from("push_subscriptions")
          .select("id") as any)
          .eq("user_id", userId)
          .eq("subscription->>endpoint", endpoint);

        if (existing && existing.length > 0) return;

        const { error } = await (supabase.from("push_subscriptions") as any).insert({
          user_id: userId,
          subscription: subJson,
          device_label: isNativeIOS() ? "iOS Native" : "Android Native",
        });
        if (error && error.code !== "23505") {
          console.warn("[NativePush] insert failed", error.message);
        }
      } catch (e) {
        console.warn("[NativePush] sync error", e);
      }
    });
    return off;
  }, [userId]);

  return null;
};

export default NativePushBridge;
