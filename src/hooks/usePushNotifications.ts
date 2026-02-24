import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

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

function getDeviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Android/.test(ua)) return "Android";
  if (/Mac/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown";
}

/** Sync subscription to DB, returns true if successful */
async function syncSubscriptionToDb(
  userId: string,
  subscription: PushSubscription
): Promise<boolean> {
  const subJson = subscription.toJSON();

  const { data: existing } = await (supabase
    .from("push_subscriptions")
    .select("id") as any)
    .eq("user_id", userId)
    .eq("subscription->>endpoint", subJson.endpoint);

  if (existing && existing.length > 0) {
    console.log("[Push] Subscription already in DB");
    return true;
  }

  const { error } = await (supabase.from("push_subscriptions") as any).insert({
    user_id: userId,
    subscription: subJson,
    device_label: getDeviceLabel(),
  });

  if (error) {
    // Ignore unique constraint violations (duplicate)
    if (error.code === "23505") {
      console.log("[Push] Subscription already exists (unique constraint)");
      return true;
    }
    console.error("[Push] Failed to store subscription:", error);
    return false;
  }

  console.log("[Push] Subscription stored successfully");
  return true;
}

/** Remove stale subscriptions from DB by endpoint */
async function removeStaleFromDb(userId: string, endpoint: string) {
  await (supabase.from("push_subscriptions").delete() as any)
    .eq("user_id", userId)
    .eq("subscription->>endpoint", endpoint);
  console.log("[Push] Removed stale subscription from DB");
}

/**
 * Core logic: ensure a valid push subscription exists in both browser and DB.
 * Handles: no subscription, VAPID mismatch, missing DB row.
 * Returns the valid PushSubscription or null.
 */
async function ensureSubscription(
  registration: ServiceWorkerRegistration,
  userId: string
): Promise<PushSubscription | null> {
  const existingSub = await registration.pushManager.getSubscription();

  if (existingSub) {
    if (isSubscriptionKeyValid(existingSub)) {
      // Key matches — ensure DB has it
      console.log("[Push] Existing subscription valid, syncing to DB");
      const synced = await syncSubscriptionToDb(userId, existingSub);
      return synced ? existingSub : null;
    }

    // VAPID key mismatch — heal
    console.warn("[Push] VAPID key mismatch — healing subscription");
    const oldEndpoint = existingSub.endpoint;
    await existingSub.unsubscribe();
    await removeStaleFromDb(userId, oldEndpoint);
  } else {
    console.log("[Push] No existing browser subscription found");
  }

  // Create new subscription
  try {
    const newSub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
    });
    console.log("[Push] New subscription created");
    const synced = await syncSubscriptionToDb(userId, newSub);
    return synced ? newSub : null;
  } catch (err) {
    console.error("[Push] Failed to create subscription:", err);
    return null;
  }
}

export type PushStatus =
  | "loading"
  | "unsupported"
  | "no_vapid_key"
  | "permission_default"
  | "permission_denied"
  | "subscribed"
  | "not_subscribed";

export function usePushNotifications(userId: string | null) {
  const [status, setStatus] = useState<PushStatus>("loading");
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== "undefined" ? Notification.permission : "default"
  );
  const isRunning = useRef(false);

  const isSupported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  // Derive simple booleans for backward compat
  const isSubscribed = status === "subscribed";

  // Auto-ensure subscription on mount when permission is already granted
  useEffect(() => {
    if (!isSupported) {
      setStatus("unsupported");
      return;
    }
    if (!VAPID_PUBLIC_KEY) {
      setStatus("no_vapid_key");
      return;
    }
    if (!userId) {
      setStatus("loading");
      return;
    }

    const currentPerm = Notification.permission;
    setPermission(currentPerm);

    if (currentPerm === "denied") {
      setStatus("permission_denied");
      return;
    }

    if (currentPerm === "default") {
      setStatus("permission_default");
      return;
    }

    // Permission is granted — ensure subscription exists
    if (isRunning.current) return;
    isRunning.current = true;

    (async () => {
      try {
        // Add timeout to avoid silent hangs on SW ready
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("SW ready timeout")), 10000)
          ),
        ]);

        const sub = await ensureSubscription(registration, userId);
        setStatus(sub ? "subscribed" : "not_subscribed");
      } catch (err) {
        console.error("[Push] Auto-ensure failed:", err);
        setStatus("not_subscribed");
      } finally {
        isRunning.current = false;
      }
    })();
  }, [isSupported, userId]);

  const subscribe = useCallback(async () => {
    if (!isSupported || !userId || !VAPID_PUBLIC_KEY) {
      console.warn("[Push] Cannot subscribe:", { isSupported, userId, hasKey: !!VAPID_PUBLIC_KEY });
      return false;
    }

    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        setStatus("permission_denied");
        return false;
      }

      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("SW ready timeout")), 10000)
        ),
      ]);

      const sub = await ensureSubscription(registration, userId);
      setStatus(sub ? "subscribed" : "not_subscribed");
      return !!sub;
    } catch (err) {
      console.error("[Push] Subscribe error:", err);
      setStatus("not_subscribed");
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

      setStatus("permission_default");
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
    status,
    subscribe,
    unsubscribe,
  };
}
