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

function arraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Check if existing browser subscription matches the current VAPID key */
function isSubscriptionKeyValid(subscription: PushSubscription): boolean {
  try {
    const existingKey = subscription.options?.applicationServerKey;
    if (!existingKey) return false;
    const existingBytes = new Uint8Array(existingKey as ArrayBuffer);
    const currentBytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    return arraysEqual(existingBytes, currentBytes);
  } catch {
    return false;
  }
}

/** Ensure a valid subscription exists in the DB for this endpoint */
async function syncSubscriptionToDb(
  userId: string,
  subscription: PushSubscription
): Promise<boolean> {
  const subJson = subscription.toJSON();

  // Check if this exact subscription already exists
  const { data: existing } = await (supabase
    .from("push_subscriptions")
    .select("id") as any)
    .eq("user_id", userId)
    .eq("subscription->>endpoint", subJson.endpoint);

  if (existing && existing.length > 0) {
    return true; // already stored
  }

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
  return true;
}

/** Remove stale subscriptions from DB by endpoint */
async function removeStaleFromDb(userId: string, endpoint: string) {
  await (supabase
    .from("push_subscriptions")
    .delete() as any)
    .eq("user_id", userId)
    .eq("subscription->>endpoint", endpoint);
  console.log("[Push] Removed stale subscription from DB");
}

/**
 * Validate and heal an existing browser subscription.
 * Returns a valid PushSubscription or null.
 */
async function validateAndHeal(
  registration: ServiceWorkerRegistration,
  userId: string
): Promise<PushSubscription | null> {
  const existingSub = await registration.pushManager.getSubscription();

  if (!existingSub) return null;

  if (isSubscriptionKeyValid(existingSub)) {
    // Key matches — ensure it's in the DB
    await syncSubscriptionToDb(userId, existingSub);
    return existingSub;
  }

  // Key mismatch: unsubscribe old, clean DB, create fresh
  console.warn("[Push] VAPID key mismatch detected — healing subscription");
  const oldEndpoint = existingSub.endpoint;
  await existingSub.unsubscribe();
  await removeStaleFromDb(userId, oldEndpoint);

  // Create fresh subscription
  try {
    const newSub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
    });
    console.log("[Push] Fresh subscription created after VAPID heal");
    await syncSubscriptionToDb(userId, newSub);
    return newSub;
  } catch (err) {
    console.error("[Push] Failed to create fresh subscription:", err);
    return null;
  }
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

  // Auto-heal on mount when permission is already granted
  useEffect(() => {
    if (!isSupported || !userId || !VAPID_PUBLIC_KEY) return;

    (async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        console.log("[Push] Service worker registered");

        if (Notification.permission === "granted") {
          const sub = await validateAndHeal(registration, userId);
          setIsSubscribed(!!sub);
        } else {
          // Just check if there's an existing subscription
          const existingSub = await registration.pushManager.getSubscription();
          setIsSubscribed(!!existingSub);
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
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        console.log("[Push] Permission denied");
        return false;
      }

      const registration = await navigator.serviceWorker.ready;
      const sub = await validateAndHeal(registration, userId);

      if (sub) {
        setIsSubscribed(true);
        return true;
      }

      // No existing sub — create new
      const newSub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      });
      console.log("[Push] New subscription created");

      const stored = await syncSubscriptionToDb(userId, newSub);
      if (!stored) return false;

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
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await removeStaleFromDb(userId, endpoint);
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
