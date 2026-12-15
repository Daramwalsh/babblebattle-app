import { mobile, native, platform } from "@/mobile/platform";
import { PushNotifications } from "@capacitor/push-notifications";
import { clearGame } from "@/mobile/push";

export function isNativeApp(): boolean {
  return native;
}

export function isNativeIOS(): boolean {
  return native && platform === "ios";
}

export function isNativeAndroid(): boolean {
  return native && platform === "android";
}

export async function clearNativeNotifications(
  gameId?: string
): Promise<boolean> {
  if (!native) return false;

  try {
    if (gameId) {
      await clearGame(gameId);
    } else {
      await PushNotifications.removeAllDeliveredNotifications();
    }
    return true;
  } catch {
    console.warn("[Native] Notification clearing failed");
    return false;
  }
}

export async function setNativeBadgeCount(
  count: number
): Promise<boolean> {
  if (!native) return false;

  try {
    await mobile.badge({ count });
    return true;
  } catch {
    console.warn("[Native] Badge update failed");
    return false;
  }
}

export function onNativeMessage(
  cb: (msg: { type: string; [k: string]: unknown }) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  const handler = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (detail && typeof detail.type === "string") cb(detail);
  };

  window.addEventListener("babble:native-message", handler);
  return () => window.removeEventListener(
    "babble:native-message", handler
  );
}
