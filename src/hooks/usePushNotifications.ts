import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

// VAPID public key must be set in .env as VITE_VAPID_PUBLIC_KEY
const VAPID_PUBLIC_KEY = (import.meta as any).env?.VITE_VAPID_PUBLIC_KEY || "";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function usePushNotifications(userId: string | null) {
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== "undefined" ? Notification.permission : "default"
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isSupported, setIsSupported] = useState(false);

  useEffect(() => {
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setIsSupported(supported);
  }, []);

  // Register service worker and check existing subscription
  useEffect(() => {
    if (!isSupported || !userId) return;

    (async () => {
      try {
        // PWA plugin auto-registers the service worker; just wait for it
        const registration = await navigator.serviceWorker.ready;
        console.log("[Push] Service worker registered");

        const existingSub = await (registration as any).pushManager.getSubscription();
        if (existingSub) {
          setIsSubscribed(true);
        }
      } catch (err) {
        console.error("[Push] SW registration failed:", err);
      }
    })();
  }, [isSupported, userId]);

  const subscribe = useCallback(async () => {
    if (!isSupported || !userId || !VAPID_PUBLIC_KEY) {
      console.warn("[Push] Not supported or missing VAPID key", {
        isSupported,
        userId,
        hasVapidKey: !!VAPID_PUBLIC_KEY,
      });
      return false;
    }

    try {
      // Request permission
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        console.log("[Push] Permission denied");
        return false;
      }

      const registration = await navigator.serviceWorker.ready;

      // Check for existing subscription
      let subscription = await (registration as any).pushManager.getSubscription();

      if (!subscription) {
        subscription = await (registration as any).pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
        console.log("[Push] New subscription created");
      }

      // Store in Supabase
      const subJson = subscription.toJSON();

      // Check if this exact subscription already exists
      const { data: existing } = await (supabase
        .from("push_subscriptions")
        .select("id") as any)
        .eq("user_id", userId)
        .eq("subscription->>endpoint", subJson.endpoint);

      if (existing && existing.length > 0) {
        console.log("[Push] Subscription already stored");
        setIsSubscribed(true);
        return true;
      }

      // Detect device label
      const deviceLabel = getDeviceLabel();

      const { error } = await (supabase
        .from("push_subscriptions") as any)
        .insert({
          user_id: userId,
          subscription: subJson,
          device_label: deviceLabel,
        });

      if (error) {
        console.error("[Push] Failed to store subscription:", error);
        return false;
      }

      console.log("[Push] Subscription stored successfully");
      setIsSubscribed(true);
      return true;
    } catch (err) {
      console.error("[Push] Subscribe error:", err);
      return false;
    }
  }, [isSupported, userId]);

  const unsubscribe = useCallback(async () => {
    if (!isSupported || !userId) return false;

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await (registration as any).pushManager.getSubscription();

      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();

        // Remove from Supabase
        await (supabase
          .from("push_subscriptions")
          .delete() as any)
          .eq("user_id", userId)
          .eq("subscription->>endpoint", endpoint);
      }

      setIsSubscribed(false);
      return true;
    } catch (err) {
      console.error("[Push] Unsubscribe error:", err);
      return false;
    }
  }, [isSupported, userId]);

  return {
    isSupported,
    permission,
    isSubscribed,
    subscribe,
    unsubscribe,
  };
}

function getDeviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Android/.test(ua)) return "Android";
  if (/Mac/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown";
}
