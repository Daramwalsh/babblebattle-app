import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { detectNativePlatform, isNativeApp, onExpoPushToken, requestNativePushToken } from "@/lib/nativeBridge";

/**
 * When running inside the Expo native shell, register the Expo push token in
 * the same `push_subscriptions` table so the backend can route notifications
 * via Expo Push instead of (or alongside) Web Push.
 */
const NativePushBridge = () => {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id ?? null);
      if (user && isNativeApp()) requestNativePushToken("initial-authenticated-user");
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user?.id ?? null);
      if (session?.user && isNativeApp()) requestNativePushToken("auth-state-change");
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;
    // Nudge the native shell — it may already have a token but waits to be asked.
    requestNativePushToken("app-mounted");

    const handleVisibility = () => {
      if (document.visibilityState === "visible") requestNativePushToken("visibility-visible");
    };
    const handleFocus = () => requestNativePushToken("window-focus");

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  useEffect(() => {
    if (!isNativeApp() || !userId) return;
    requestNativePushToken("user-ready");
  }, [userId]);

  useEffect(() => {
    if (!isNativeApp() || !userId) return;

    const off = onExpoPushToken(async (token, tokenPlatform) => {
      const endpoint = `expo://${token}`;
      const platform = tokenPlatform || detectNativePlatform();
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
          .select("id, subscription") as any)
          .eq("user_id", userId);

        const alreadyRegistered = Array.isArray(existing) && existing.some((row) => {
          const sub = row.subscription as any;
          return (
            sub?.endpoint === endpoint ||
            sub?.token === token ||
            sub?.expo_push_token === token ||
            (typeof sub?.endpoint === "string" && sub.endpoint.replace(/^expo:\/\//, "") === token)
          );
        });

        if (alreadyRegistered) {
          console.log(`[NativePush] ${platform} Expo token already registered`);
          return;
        }

        const { error } = await (supabase.from("push_subscriptions") as any).insert({
          user_id: userId,
          subscription: subJson,
          device_label: deviceLabel,
        });
        if (error && error.code !== "23505") {
          console.warn("[NativePush] insert failed", error.message);
        } else {
          console.log(`[NativePush] ${platform} Expo token registered`);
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
