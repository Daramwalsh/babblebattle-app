import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { isNativeApp } from "@/lib/nativeBridge";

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
  console.log("[Push] syncSubscriptionToDb: endpoint=", subJson.endpoint?.slice(0, 60));

  const { data: existing } = await (supabase
    .from("push_subscriptions")
    .select("id") as any)
    .eq("user_id", userId)
    .eq("subscription->>endpoint", subJson.endpoint);

  if (existing && existing.length > 0) {
    console.log("[Push] Subscription already in DB, id=", existing[0].id);
    return true;
  }

  console.log("[Push] Inserting new subscription to DB...");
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
    console.error("[Push] Failed to store subscription:", error.message, error.code, error.details);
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
 * Get a ready service worker registration, with explicit fallback registration.
 * Handles the case where vite-plugin-pwa hasn't finished registering yet.
 */
async function getServiceWorkerRegistration(timeoutMs = 20000): Promise<ServiceWorkerRegistration> {
  // If there's already a controlling SW, just wait for ready
  if (navigator.serviceWorker.controller) {
    console.log("[Push] SW controller already active, waiting for ready...");
    return navigator.serviceWorker.ready;
  }

  console.log("[Push] No SW controller — attempting explicit registration...");

  // Try explicit registration as fallback
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    console.log("[Push] Explicit SW registration succeeded, scope:", reg.scope);

    // Wait for it to become active
    if (reg.installing || reg.waiting) {
      await new Promise<void>((resolve, reject) => {
        const sw = reg.installing || reg.waiting;
        if (!sw) { resolve(); return; }
        const timeout = setTimeout(() => reject(new Error("SW activation timeout")), timeoutMs);
        sw.addEventListener("statechange", () => {
          console.log("[Push] SW state changed to:", sw.state);
          if (sw.state === "activated") {
            clearTimeout(timeout);
            resolve();
          }
        });
        if (sw.state === "activated") {
          clearTimeout(timeout);
          resolve();
        }
      });
    }
  } catch (regErr) {
    console.warn("[Push] Explicit registration failed:", regErr);
  }

  // Now wait for ready with timeout
  console.log("[Push] Waiting for navigator.serviceWorker.ready...");
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`SW ready timeout after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);

  console.log("[Push] SW ready, scope:", registration.scope);
  return registration;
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
  console.log("[Push] ensureSubscription: checking existing browser subscription...");
  const existingSub = await registration.pushManager.getSubscription();

  if (existingSub) {
    console.log("[Push] Found existing subscription, endpoint:", existingSub.endpoint?.slice(0, 60));
    if (isSubscriptionKeyValid(existingSub)) {
      // Key matches — ensure DB has it
      console.log("[Push] Existing subscription VAPID key valid, syncing to DB");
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
  console.log("[Push] Creating new push subscription with VAPID key:", VAPID_PUBLIC_KEY?.slice(0, 8) + "...");
  try {
    const newSub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
    });
    console.log("[Push] New subscription created, endpoint:", newSub.endpoint?.slice(0, 60));
    const synced = await syncSubscriptionToDb(userId, newSub);
    if (!synced) {
      console.error("[Push] Failed to sync new subscription to DB");
    }
    return synced ? newSub : null;
  } catch (err: any) {
    console.error("[Push] pushManager.subscribe() failed:", err?.name, err?.message, err);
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
    // In the native shell (Expo iOS), notifications are handled by NativePushBridge.
    if (isNativeApp()) {
      setStatus("unsupported");
      return;
    }
    if (!isSupported) {
      setStatus("unsupported");
      return;
    }
    if (!VAPID_PUBLIC_KEY) {
      console.warn("[Push] No VAPID_PUBLIC_KEY configured");
      setStatus("no_vapid_key");
      return;
    }
    if (!userId) {
      setStatus("loading");
      return;
    }

    const currentPerm = Notification.permission;
    setPermission(currentPerm);
    console.log("[Push] Auto-ensure: permission=", currentPerm, "userId=", userId?.slice(0, 8));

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
        const registration = await getServiceWorkerRegistration(20000);
        const sub = await ensureSubscription(registration, userId);
        setStatus(sub ? "subscribed" : "not_subscribed");
        if (!sub) {
          console.error("[Push] ensureSubscription returned null — subscription failed");
        }
      } catch (err: any) {
        console.error("[Push] Auto-ensure failed:", err?.name, err?.message, err);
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

      const registration = await getServiceWorkerRegistration(20000);
      const sub = await ensureSubscription(registration, userId);
      setStatus(sub ? "subscribed" : "not_subscribed");
      if (!sub) {
        toast.error("Push notification setup failed. Try reloading the page.");
      }
      return !!sub;
    } catch (err: any) {
      console.error("[Push] Subscribe error:", err?.name, err?.message, err);
      setStatus("not_subscribed");
      toast.error("Push notification setup failed: " + (err?.message || "Unknown error"));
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
